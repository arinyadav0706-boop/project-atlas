import { cache } from "react";
import { DayPlanRepository, type PlanIssueRow, type PlanItemRow } from "@/features/my-day/repositories/day-plan.repository";
import { HomeService } from "@/features/home/services/home.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { WorkflowService } from "@/features/workflow/services/workflow.service";
import { canWriteContent, elevate } from "@/features/authorization/permission";
import { MY_DAY_LIMIT, type MyDayDateParam } from "@/features/my-day/validation/my-day.schemas";
import {
  dateToDay,
  dayBounds,
  dayToDate,
  orgDay,
  safeTimeZone,
  shiftDay,
  type IsoDay,
} from "@/shared/lib/org-day";
import { ConflictError, NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import type {
  MyDayCarryOverDto,
  MyDayDoneOfferDto,
  MyDayDto,
  MyDayIssueDto,
  MyDayIssueStateDto,
  MyDayItemDto,
  MyDaySuggestionsDto,
  MyDayTickResultDto,
} from "@/features/my-day/types/my-day.types";

// My Day (40_my_day, ADR-0093). Every method acts on the signed-in person's
// own plan: there is no parameter that names another person (BR-12), and no
// write reaches the audit log (a personal plan, like Home's layout).

const SUGGESTION_LIMIT = 8;
// BR-11: carry-over looks back this far for the most recent earlier plan.
const CARRY_LOOKBACK_DAYS = 7;

interface Clock {
  today: IsoDay;
  timeZone: string;
}

// BR-2: the organization's today, from the timesheet policy's zone, or UTC.
// One zone read per organization per request.
const zoneOf = cache(async (organizationId: string): Promise<string> => {
  const utcToday = dayToDate(orgDay("UTC"));
  return safeTimeZone(await DayPlanRepository.policyTimeZone(organizationId, utcToday));
});

async function clockFor(actor: Actor): Promise<Clock> {
  const timeZone = await zoneOf(actor.organizationId);
  return { today: orgDay(timeZone), timeZone };
}

function dayOf(param: MyDayDateParam, clock: Clock): IsoDay {
  return param === "today" ? clock.today : param;
}

/** BR-3: only today's plan changes; a page left open overnight is told so. */
async function todayFor(actor: Actor, param: MyDayDateParam): Promise<Clock> {
  const clock = await clockFor(actor);
  if (dayOf(param, clock) !== clock.today) {
    throw new ConflictError(`It's a new day. Reload My Day to plan today, ${clock.today}.`, {
      today: clock.today,
    });
  }
  return clock;
}

function toIssue(row: PlanIssueRow, today: IsoDay): MyDayIssueDto {
  const due = row.dueDate ? dateToDay(row.dueDate) : null;
  return {
    id: row.id,
    key: row.key,
    title: row.title,
    projectId: row.projectId,
    projectName: row.project.name,
    type: row.type,
    priority: row.priority,
    statusName: row.workflowStatus.name,
    statusCategory: row.status,
    dueDate: due,
    overdue: due !== null && row.status !== "DONE" && due < today,
    href: `/projects/${row.projectId}/issues/${row.id}`,
  };
}

function toItem(row: PlanItemRow, today: IsoDay): MyDayItemDto {
  const doneInProject = row.issue.status === "DONE";
  return {
    id: row.id,
    position: row.position,
    doneAt: row.doneAt?.toISOString() ?? null,
    done: row.doneAt !== null || doneInProject,
    doneElsewhere: doneInProject && row.doneAt === null,
    issue: toIssue(row.issue, today),
  };
}

/** Unfinished items of my most recent earlier plan, not already planned today (BR-11). */
async function carryOverFor(actor: Actor, clock: Clock, planned: Set<string>): Promise<MyDayCarryOverDto | null> {
  const from = await DayPlanRepository.latestPlanDay(
    actor.userId,
    dayToDate(shiftDay(clock.today, -CARRY_LOOKBACK_DAYS)),
    dayToDate(clock.today),
  );
  if (!from) return null;
  const rows = await DayPlanRepository.items(actor.userId, actor.organizationId, from);
  const issues = rows
    .filter((r) => r.doneAt === null && r.issue.status !== "DONE" && !planned.has(r.issueId))
    .map((r) => toIssue(r.issue, clock.today));
  return issues.length > 0 ? { fromDate: dateToDay(from), issues } : null;
}

async function suggestionsFor(actor: Actor, clock: Clock, planned: Set<string>): Promise<MyDaySuggestionsDto> {
  const yesterday = dayBounds(shiftDay(clock.today, -1), clock.timeZone);
  const projectIds = await HomeService.memberProjectIds(actor);
  const [dueRows, startedIds, carryOver] = await Promise.all([
    DayPlanRepository.dueOrOverdue(projectIds, actor.userId, dayToDate(clock.today), [...planned], SUGGESTION_LIMIT),
    DayPlanRepository.startedBetween(actor.organizationId, actor.userId, yesterday.start, yesterday.end),
    carryOverFor(actor, clock, planned),
  ]);
  const due = dueRows.map((r) => toIssue(r, clock.today));
  const taken = new Set([...planned, ...due.map((i) => i.id)]);
  const candidates = startedIds.filter((id) => !taken.has(id));
  const open = new Map(
    (await DayPlanRepository.openVisibleIssues(actor.organizationId, candidates)).map((r) => [r.id, r]),
  );
  const started = candidates
    .flatMap((id) => {
      const row = open.get(id);
      return row ? [toIssue(row, clock.today)] : [];
    })
    .slice(0, SUGGESTION_LIMIT);
  return { due, started, carryOver };
}

async function build(actor: Actor, clock: Clock, day: IsoDay): Promise<MyDayDto> {
  const rows = await DayPlanRepository.items(actor.userId, actor.organizationId, dayToDate(day));
  const items = rows.map((r) => toItem(r, clock.today));
  const editable = day === clock.today;
  const planned = new Set(rows.map((r) => r.issueId));
  return {
    date: day,
    today: clock.today,
    timeZone: clock.timeZone,
    editable,
    items,
    done: items.filter((i) => i.done).length,
    total: items.length,
    suggestions: editable ? await suggestionsFor(actor, clock, planned) : null,
  };
}

/**
 * BR-7: the move to Done a tick may offer. Only when I could make it myself
 * through the normal transition: I can edit the project, it is active, and
 * its workflow reaches a DONE-category status from where the issue is.
 */
async function doneOfferFor(actor: Actor, issueId: string): Promise<MyDayDoneOfferDto | null> {
  const issue = await DayPlanRepository.visibleIssue(actor.organizationId, issueId);
  if (!issue || issue.status === "DONE" || issue.project.status !== "ACTIVE") return null;
  const role = elevate(actor, await ProjectService.getMemberRole(issue.projectId, actor.userId));
  if (!canWriteContent(role)) return null;
  const reachable = await WorkflowService.reachableStatuses(issue.projectId, issue.statusId);
  const target = reachable
    .filter((s) => s.category === "DONE")
    .sort((a, b) => a.position - b.position)[0];
  if (!target) return null;
  return {
    issueId: issue.id,
    issueKey: issue.key,
    statusId: target.id,
    statusName: target.name,
    version: issue.version,
  };
}

// My work and Upcoming both ask on one Home render: one read.
const todayIssueIdsOf = cache(async (userId: string, organizationId: string): Promise<string[]> => {
  const timeZone = await zoneOf(organizationId);
  const rows = await DayPlanRepository.items(userId, organizationId, dayToDate(orgDay(timeZone)));
  return rows.map((r) => r.issueId);
});

export const MyDayService = {
  /** BR-2: the organization's today and zone. */
  clock(actor: Actor): Promise<Clock> {
    return clockFor(actor);
  },

  async day(actor: Actor, param: MyDayDateParam): Promise<MyDayDto> {
    const clock = await clockFor(actor);
    return build(actor, clock, dayOf(param, clock));
  },

  async issueState(actor: Actor, param: MyDayDateParam, issueId: string): Promise<MyDayIssueStateDto> {
    const clock = await clockFor(actor);
    const day = dayOf(param, clock);
    const rows = await DayPlanRepository.items(actor.userId, actor.organizationId, dayToDate(day));
    const row = rows.find((r) => r.issueId === issueId);
    return { date: day, item: row ? toItem(row, clock.today) : null };
  },

  /** The issue ids in today's plan, for Home rows' add buttons. */
  todayIssueIds(actor: Actor): Promise<string[]> {
    return todayIssueIdsOf(actor.userId, actor.organizationId);
  },

  /** BR-4. `created` is false when the issue was already in today's plan. */
  async add(actor: Actor, param: MyDayDateParam, issueId: string): Promise<{ created: boolean; day: MyDayDto }> {
    const clock = await todayFor(actor, param);
    const date = dayToDate(clock.today);
    const issue = await DayPlanRepository.visibleIssue(actor.organizationId, issueId);
    if (!issue) throw new NotFoundError("Issue not found.");
    const existing = await DayPlanRepository.findByIssue(actor.userId, date, issueId);
    if (existing && existing.deletedAt === null) {
      return { created: false, day: await build(actor, clock, clock.today) };
    }
    if ((await DayPlanRepository.countLive(actor.userId, date)) >= MY_DAY_LIMIT) {
      throw new ConflictError(`My Day holds up to ${MY_DAY_LIMIT} issues. Finish or remove some first.`);
    }
    await DayPlanRepository.add({
      organizationId: actor.organizationId,
      userId: actor.userId,
      date,
      issueId,
      position: await DayPlanRepository.nextPosition(actor.userId, date),
    });
    return { created: true, day: await build(actor, clock, clock.today) };
  },

  /** BR-5: the visible items, each once; hidden ones keep their rows, after them. */
  async reorder(actor: Actor, param: MyDayDateParam, itemIds: string[]): Promise<MyDayDto> {
    const clock = await todayFor(actor, param);
    const date = dayToDate(clock.today);
    const visible = await DayPlanRepository.items(actor.userId, actor.organizationId, date);
    const visibleIds = new Set(visible.map((r) => r.id));
    if (itemIds.length !== visibleIds.size || itemIds.some((id) => !visibleIds.has(id))) {
      throw new ConflictError("Your plan changed in another tab. Reload My Day and try again.");
    }
    const hidden = (await DayPlanRepository.liveIds(actor.userId, date))
      .map((r) => r.id)
      .filter((id) => !visibleIds.has(id));
    await DayPlanRepository.reorder(actor.userId, [...itemIds, ...hidden]);
    return build(actor, clock, clock.today);
  },

  /** BR-6 and BR-7. Never changes the issue. */
  async tick(actor: Actor, param: MyDayDateParam, itemId: string, done: boolean): Promise<MyDayTickResultDto> {
    const clock = await todayFor(actor, param);
    const item = await DayPlanRepository.findItem(actor.userId, actor.organizationId, dayToDate(clock.today), itemId);
    if (!item) throw new NotFoundError("That item is not in your plan.");
    if (!done && item.issue.status === "DONE") {
      throw new ConflictError(`${item.issue.key} is done in its project, so it stays done here. Reopen the issue to untick it.`);
    }
    await DayPlanRepository.setDone(actor.userId, itemId, done ? (item.doneAt ?? new Date()) : null);
    const offer = done ? await doneOfferFor(actor, item.issueId) : null;
    return { day: await build(actor, clock, clock.today), offer };
  },

  /** BR-8. */
  async remove(actor: Actor, param: MyDayDateParam, itemId: string): Promise<MyDayDto> {
    const clock = await todayFor(actor, param);
    const item = await DayPlanRepository.findItem(actor.userId, actor.organizationId, dayToDate(clock.today), itemId);
    if (!item) throw new NotFoundError("That item is not in your plan.");
    await DayPlanRepository.remove(actor.userId, itemId);
    return build(actor, clock, clock.today);
  },

  /**
   * BR-11: copy the carry-over suggestions, or the named ones among them, to
   * the end of today's plan in their old order. A named issue that is no
   * longer a suggestion (finished, deleted, already planned) is skipped.
   */
  async carryOver(actor: Actor, param: MyDayDateParam, issueIds?: string[]): Promise<MyDayDto> {
    const clock = await todayFor(actor, param);
    const date = dayToDate(clock.today);
    const planned = new Set(
      (await DayPlanRepository.items(actor.userId, actor.organizationId, date)).map((r) => r.issueId),
    );
    const carry = await carryOverFor(actor, clock, planned);
    const wanted = issueIds ? new Set(issueIds) : null;
    const chosen = (carry?.issues ?? []).map((i) => i.id).filter((id) => !wanted || wanted.has(id));
    if (chosen.length > 0) {
      if ((await DayPlanRepository.countLive(actor.userId, date)) + chosen.length > MY_DAY_LIMIT) {
        throw new ConflictError(`My Day holds up to ${MY_DAY_LIMIT} issues. Finish or remove some first.`);
      }
      await DayPlanRepository.addMany({
        organizationId: actor.organizationId,
        userId: actor.userId,
        date,
        issueIds: chosen,
        firstPosition: await DayPlanRepository.nextPosition(actor.userId, date),
      });
    }
    return build(actor, clock, clock.today);
  },
};
