import { HomeRepository } from "@/features/home/repositories/home.repository";
import { cache } from "react";
import { RecentItemRepository } from "@/features/home/repositories/recent-item.repository";
import { FavoriteRepository } from "@/features/home/repositories/favorite.repository";
import { AttentionComposer } from "@/features/home/services/attention";
import { ReportService } from "@/features/reports/services/report.service";
import { TeamService } from "@/features/teams/services/team.service";
import { TimesheetService } from "@/features/timesheets/services/timesheet.service";
import { TimesheetApprovalService } from "@/features/timesheets/services/timesheet-approval.service";
import { hasCapability } from "@/features/admin/authz/capabilities";
import { OrgWide, PeopleVisibility } from "@/features/authorization/services/people-visibility.service";
import { WorkloadService } from "@/features/workload/services/workload.service";
import { toTeamLoad } from "@/features/home/lib/team-load";
import { HOME_PANELS, type HomePanelId } from "@/features/home/lib/home-layout";
import { periodWindows, type HomePeriod } from "@/features/home/lib/home-period";
import { addDays, daysBetween, toDayString } from "@/shared/lib/day";
import { plainPreview } from "@/features/comments/lib/mentions";
import { relativeTime } from "@/shared/lib/relative-time";
import { isOverdue } from "@/shared/lib/day";
import { zonedDayString } from "@/shared/lib/org-day";
import { orgClock } from "@/shared/lib/org-day.server";
import type { Actor } from "@/shared/types/actor";
import type {
  ActivityItemDto,
  ActivityPersonDto,
  AttentionItemDto,
  HomeActivityTab,
  HomeCompletedByAssigneeDto,
  HomeDto,
  HomeList,
  HomeProjectDto,
  HomeProjectStatsDto,
  HomeSprintDto,
  HomeStatusMixDto,
  HomeSummaryDto,
  HomeTeamLoadDto,
  HomeTeamTimesheetsDto,
  HomeWeekDto,
  HomeWorkList,
  HomeWorkTab,
  UpcomingItemDto,
} from "@/features/home/types/home.types";
import type { TimesheetApprovalQueueDto } from "@/features/timesheets/types/timesheet.types";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";

// Home orchestration (ADR-0067, 02_home.md v4.0). Each section is an independent,
// bounded, org+membership-scoped method (BR-7) so the page can stream them in
// separate <Suspense> boundaries; getHome() composes them for the API/tests.
// Project membership is resolved once per request via React cache().

// Sized so My work and Needs your attention end at about the same height side
// by side: six one-line rows beside four two-line items. Everything beyond the
// cap is one "View all" away (BR-8, BR-9).
// Home panels have a fixed height and scroll inside (02_home.md UI), so these
// are how much a panel holds, not how much fits on screen.
const MY_WORK_LIMIT = 7;
// BR-5: the strip shows at most four projects, all opened within 30 days.
const PROJECT_STRIP_LIMIT = 4;
const PROJECT_STALE_MS = 30 * 24 * 60 * 60 * 1000;
// Over-fetch: archived or out-of-org projects are dropped after the read.
const PROJECT_RECENT_FETCH = 20;
// BR-2: every item up to the cap is drawn; the panel scrolls inside.
const ATTENTION_LIMIT = 20;
const DAY_MS = 24 * 60 * 60 * 1000;
// BR-23 / BR-24: how many people the team panels list.
const ASSIGNEE_BARS = 6;
const TEAM_ROWS = 8;
// BR-25: Home loads this many waiting timesheets (bulk approve's cap) and shows a handful.
const APPROVALS_LOADED = 50;
// Five, to sit level with the Workload panel beside it.
const ACTIVITY_LIMIT = 5;
const ACTIVITY_WINDOW_DAYS = 14;
// BR-14: how many of my issues the event reads look at.
const ACTIVITY_CANDIDATES = 500;
const UPCOMING_LIMIT = 6;
const UPCOMING_WINDOW_DAYS = 14;
const EXCERPT_CHARS = 140;

const WORK_TABS: readonly HomeWorkTab[] = ["assigned", "reported", "mentioned"];
const ACTIVITY_TABS: readonly HomeActivityTab[] = [
  "all",
  "comments",
  "status",
  "assignments",
];

/** A tab from the URL, falling back to the default for anything unrecognised. */
export function parseWorkTab(value: unknown): HomeWorkTab {
  return WORK_TABS.find((t) => t === value) ?? "assigned";
}
export function parseActivityTab(value: unknown): HomeActivityTab {
  return ACTIVITY_TABS.find((t) => t === value) ?? "all";
}

const NO_STATS: HomeProjectStatsDto = {
  issueCount: 0,
  doneCount: 0,
  activeSprints: 0,
  memberCount: 0,
};

const NO_SUMMARY: Omit<HomeSummaryDto, "completedFrom" | "completedTo"> = {
  open: 0,
  projects: 0,
  due: 0,
  overdue: 0,
  inProgress: 0,
  inReview: 0,
  blocked: 0,
  completed: 0,
  completedBefore: 0,
  completedByDay: [],
};

/** My sprint (BR-19), resolved once per page and passed to the panels that need it. */
export interface HomeSprintRef {
  id: string;
  name: string;
  projectId: string;
  startDate: Date;
  endDate: Date;
}

// The burn-up and Completed by assignee stream separately but read the same
// replay; cache() makes that one read per request.
const replayOf = cache((actor: Actor, sprintId: string) => ReportService.sprintReplay(actor, sprintId));

/**
 * BR-22: who may see the team panels, decided here and nowhere else. Whose
 * bars and rows they hold is the people-visibility rule's (ADR-0096), with
 * Workload's org-wide capability.
 */
const teamAccess = cache(async (actor: Actor) => {
  const [manages, admin] = await Promise.all([
    TeamService.managesAnyTeam(actor),
    Promise.resolve(hasCapability(actor, OrgWide.WORK)),
  ]);
  return { manages, admin };
});

/**
 * BR-28 (Team load): exactly the people who may open a team on Workload — the
 * people-visibility rule with Workload's org-wide capability (21_workload BR-8,
 * ADR-0096). The team path only: leading a project is not enough (ADR-0100 §2).
 */
const seesTeamLoad = cache(async (actor: Actor) => {
  const scope = await PeopleVisibility.scope(actor, OrgWide.WORK);
  return scope.orgWide || scope.teamIds.size > 0;
});

type IssueCardRow = Awaited<ReturnType<typeof HomeRepository.myWork>>[number];

/** `today`: the organization's (ADR-0095). */
function toCard(row: IssueCardRow, today: Date): IssueListItemDto {
  return {
    id: row.id,
    projectId: row.projectId,
    key: row.key,
    type: row.type,
    title: row.title,
    status: row.status,
    priority: row.priority,
    storyPoints: row.storyPoints,
    dueDate: row.dueDate ? row.dueDate.toISOString() : null,
    dueOverdue: isOverdue(row.dueDate, row.status === "DONE", today),
    updatedAt: row.updatedAt.toISOString(),
    version: row.version,
    assignee: row.assignee,
    projectName: row.project.name,
  };
}

/** Shared empty result, so "no projects" and "no matches" read identically. */
function empty<T>(): HomeList<T> {
  return { items: [], truncated: false };
}

/** Split a `limit + 1` read into the visible page and whether it was cut. */
function capped<T>(rows: T[], limit: number): HomeList<T> {
  return { items: rows.slice(0, limit), truncated: rows.length > limit };
}

// Audit payloads are JSON written by our own services; read them defensively
// anyway, since a malformed row must drop out of the feed, not crash Home.
function statusOf(data: unknown): string | null {
  const status = (data as { status?: unknown } | null)?.status;
  return typeof status === "string" ? status : null;
}
function assigneeOf(data: unknown): string | null {
  const id = (data as { assigneeId?: unknown } | null)?.assigneeId;
  return typeof id === "string" ? id : null;
}

// BR-15: three grouped reads turned into one stats object per project.
async function projectStatsFor(
  projectIds: string[],
): Promise<Map<string, HomeProjectStatsDto>> {
  const out = new Map<string, HomeProjectStatsDto>();
  if (projectIds.length === 0) return out;
  const { byStatus, activeSprints, members } =
    await HomeRepository.projectStats(projectIds);
  const get = (id: string) => {
    let s = out.get(id);
    if (!s) {
      s = { ...NO_STATS };
      out.set(id, s);
    }
    return s;
  };
  for (const row of byStatus) {
    const s = get(row.projectId);
    s.issueCount += row._count._all;
    if (row.status === "DONE") s.doneCount += row._count._all;
  }
  for (const row of activeSprints) get(row.projectId).activeSprints = row._count._all;
  for (const row of members) get(row.projectId).memberCount = row._count._all;
  return out;
}

export const HomeService = {
  // Active projects the caller belongs to — resolved ONCE per page and passed to
  // each section (BR-7 scope), so there's a single membership query per request.
  async memberProjectIds(actor: Actor): Promise<string[]> {
    const rows = await HomeRepository.memberProjectIds(
      actor.organizationId,
      actor.userId,
    );
    return rows.map((r) => r.projectId);
  },

  async myWork(actor: Actor, projectIds: string[]): Promise<HomeWorkList> {
    return this.workTab(actor, projectIds, "assigned");
  },

  // BR-13: the My Work panel for one tab, with its real size (BR-8).
  async workTab(actor: Actor, projectIds: string[], tab: HomeWorkTab): Promise<HomeWorkList> {
    if (projectIds.length === 0) return { ...empty<IssueListItemDto>(), total: 0, dueThisWeek: 0 };
    // The organization's week (ADR-0095).
    const monday = (await orgClock(actor.organizationId)).weekStart;
    const [list, counts] = await Promise.all([
      this.workTabList(actor, projectIds, tab),
      HomeRepository.workTabCounts(projectIds, actor.userId, tab, monday, addDays(monday, 7)),
    ]);
    return { ...list, ...counts };
  },

  /** All three tabs at once, so switching between them never waits (BR-13). */
  async workTabs(actor: Actor, projectIds: string[]): Promise<Record<HomeWorkTab, HomeWorkList>> {
    const [assigned, reported, mentioned] = await Promise.all(
      WORK_TABS.map((tab) => this.workTab(actor, projectIds, tab)),
    );
    return { assigned: assigned!, reported: reported!, mentioned: mentioned! };
  },

  async workTabList(actor: Actor, projectIds: string[], tab: HomeWorkTab): Promise<HomeList<IssueListItemDto>> {
    // limit + 1: the extra row never reaches the reader, it only answers "is
    // the list cut". Costs nothing.
    const { today } = await orgClock(actor.organizationId);
    if (tab === "assigned") {
      const rows = await HomeRepository.myWork(projectIds, actor.userId, MY_WORK_LIMIT + 1);
      return capped(rows.map((r) => toCard(r, today)), MY_WORK_LIMIT);
    }
    if (tab === "reported") {
      const rows = await HomeRepository.myReported(projectIds, actor.userId, MY_WORK_LIMIT + 1);
      return capped(rows.map((r) => toCard(r, today)), MY_WORK_LIMIT);
    }
    // Mentioned: issue ids by latest mention, then those issues in that order.
    const ordered = await HomeRepository.mentionedIssueIds(projectIds, actor.userId, MY_WORK_LIMIT + 1);
    if (ordered.length === 0) return empty();
    const rows = await HomeRepository.issuesByIds(ordered, projectIds);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const cards = ordered
      .map((id) => byId.get(id))
      .filter((r): r is IssueCardRow => r !== undefined)
      .map((r) => toCard(r, today));
    return capped(cards, MY_WORK_LIMIT);
  },

  // BR-14: what other people did to my work, for one tab.
  async activity(
    actor: Actor,
    projectIds: string[],
    tab: HomeActivityTab = "all",
  ): Promise<HomeList<ActivityItemDto>> {
    return (await this.activityTabs(actor, projectIds))[tab];
  },

  /**
   * BR-14: every tab at once, so switching never waits. Each kind reads at
   * most limit + 1 rows; "All" is the newest of those, which is exactly the
   * newest of everything, since the top N of a union lies within the union of
   * each part's top N.
   */
  async activityTabs(actor: Actor, projectIds: string[]): Promise<Record<HomeActivityTab, HomeList<ActivityItemDto>>> {
    const none = { all: empty<ActivityItemDto>(), comments: empty<ActivityItemDto>(), status: empty<ActivityItemDto>(), assignments: empty<ActivityItemDto>() };
    if (projectIds.length === 0) return none;
    const issues = await HomeRepository.activityCandidates(projectIds, actor.userId, ACTIVITY_CANDIDATES);
    if (issues.length === 0) return none;
    const issueById = new Map(issues.map((i) => [i.id, i]));
    const ids = issues.map((i) => i.id);
    const now = Date.now();
    const since = new Date(now - ACTIVITY_WINDOW_DAYS * DAY_MS);
    const take = ACTIVITY_LIMIT + 1;

    const [comments, statusEvents, assignmentEvents] = await Promise.all([
      HomeRepository.recentComments(ids, actor.userId, since, take),
      HomeRepository.recentIssueEvents(ids, actor.userId, since, ["ISSUE_STATUS_CHANGED"], take),
      HomeRepository.recentIssueEvents(ids, actor.userId, since, ["ISSUE_ASSIGNEE_CHANGED"], take),
    ]);

    // Audit rows carry ids, not names: one lookup for every person mentioned.
    const personIds = new Set<string>();
    for (const e of [...statusEvents, ...assignmentEvents]) {
      if (e.actorId) personIds.add(e.actorId);
      const to = assigneeOf(e.afterData);
      if (to) personIds.add(to);
    }
    const people = personIds.size ? await HomeRepository.usersByIds([...personIds], actor.organizationId) : [];
    const personById = new Map<string, ActivityPersonDto>(people.map((u) => [u.id, u]));

    const commentItems: ActivityItemDto[] = comments.flatMap((c) => {
      const issue = issueById.get(c.issueId);
      if (!issue) return [];
      return [
        {
          kind: "COMMENT" as const,
          id: `comment:${c.id}`,
          occurredAt: c.createdAt.toISOString(),
          occurredAgo: relativeTime(c.createdAt.toISOString(), now),
          actor: c.author,
          issue,
          href: `/projects/${issue.projectId}/issues/${issue.id}/comments/${c.id}`,
          excerpt: plainPreview(c.body, EXCERPT_CHARS),
        },
      ];
    });
    const eventItems = (events: typeof statusEvents): ActivityItemDto[] =>
      events.flatMap((e): ActivityItemDto[] => {
        const issue = issueById.get(e.entityId);
        if (!issue) return [];
        const base = {
          id: `audit:${e.id}`,
          occurredAt: e.createdAt.toISOString(),
          occurredAgo: relativeTime(e.createdAt.toISOString(), now),
          actor: e.actorId ? (personById.get(e.actorId) ?? null) : null,
          issue,
          href: `/projects/${issue.projectId}/issues/${issue.id}`,
        };
        if (e.action === "ISSUE_STATUS_CHANGED") {
          const status = statusOf(e.afterData);
          return status ? [{ ...base, kind: "STATUS" as const, status }] : [];
        }
        const to = assigneeOf(e.afterData);
        return [
          { ...base, kind: "ASSIGNMENT" as const, assignee: to ? (personById.get(to) ?? null) : null, toMe: to === actor.userId },
        ];
      });
    const statusItems = eventItems(statusEvents);
    const assignmentItems = eventItems(assignmentEvents);
    const newest = (items: ActivityItemDto[]) =>
      capped([...items].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)), ACTIVITY_LIMIT);
    return {
      all: newest([...commentItems, ...statusItems, ...assignmentItems]),
      comments: newest(commentItems),
      status: newest(statusItems),
      assignments: newest(assignmentItems),
    };
  },

  // BR-16: dated things in the next two weeks — my due dates and sprint
  // boundaries in my projects — merged into one calendar order.
  async upcoming(actor: Actor, projectIds: string[]): Promise<UpcomingItemDto[]> {
    if (projectIds.length === 0) return [];
    // From the start of today: work due today is the most upcoming of all (H-10).
    // The organization's today (ADR-0095).
    const from = (await orgClock(actor.organizationId)).today;
    const to = addDays(from, UPCOMING_WINDOW_DAYS + 1);
    const [due, sprints] = await Promise.all([
      HomeRepository.upcomingDue(projectIds, actor.userId, from, to, UPCOMING_LIMIT),
      HomeRepository.upcomingSprints(projectIds, from, to, UPCOMING_LIMIT),
    ]);
    const items: UpcomingItemDto[] = [
      ...due.flatMap((i) =>
        i.dueDate
          ? [
              {
                id: `due:${i.id}`,
                kind: "DUE" as const,
                date: i.dueDate.toISOString(),
                title: i.title,
                context: i.key,
                href: `/projects/${i.projectId}/issues/${i.id}`,
                issueId: i.id,
              },
            ]
          : [],
      ),
      ...sprints.flatMap((sp) => {
        const date = sp.status === "PLANNED" ? sp.startDate : sp.endDate;
        if (!date) return [];
        return [
          {
            id: `sprint:${sp.id}`,
            kind:
              sp.status === "PLANNED"
                ? ("SPRINT_START" as const)
                : ("SPRINT_END" as const),
            date: date.toISOString(),
            title: sp.name,
            context: sp.project.name,
            // A sprint is planned on the Backlog and run on the Board (H-11).
            href: `/projects/${sp.project.id}/${sp.status === "PLANNED" ? "backlog" : "board"}`,
          },
        ];
      }),
    ];
    return items.sort((a, b) => a.date.localeCompare(b.date)).slice(0, UPCOMING_LIMIT);
  },

  /**
   * BR-22 / BR-26: the panels this person can have, for the Customize dialog.
   * Team panels follow the same check that builds them; Timesheet approvals is
   * offered to everyone, since it appears whenever something waits.
   */
  async availablePanels(actor: Actor): Promise<HomePanelId[]> {
    const [access, load] = await Promise.all([teamAccess(actor), seesTeamLoad(actor)]);
    return HOME_PANELS.filter(
      (p) =>
        (p !== "completedByAssignee" || access.manages || access.admin) &&
        (p !== "teamTimesheets" || access.manages) &&
        (p !== "teamLoad" || load),
    );
  },

  /**
   * BR-28 (ADR-0100): Workload's default team (the largest in scope, 21 BR-12)
   * as Workload computes it — the same call `GET /api/workload` makes, mapped
   * without arithmetic, asking for the rows and totals only (HOME-32): the
   * week grid, Project balance and unassigned count aren't on Home. Undefined for anyone who may not open a team there.
   * Not audited: it is a roll-up, like the Workload team list (ADR-0096 §4);
   * the person drill-in each name opens is.
   */
  async teamLoad(actor: Actor): Promise<HomeTeamLoadDto | undefined> {
    if (!(await seesTeamLoad(actor))) return undefined;
    return toTeamLoad(await WorkloadService.getWorkload(actor, {}, new Date(), "rows"));
  },

  // BR-17: the caller's own queue, from the Workload module's own definitions.
  // BR-19: the ACTIVE, dated sprint holding most of my issues (open first),
  // ties to the latest start. A sprint where I have nothing is never mine.
  async mySprint(actor: Actor, projectIds: string[]): Promise<HomeSprintRef | null> {
    if (projectIds.length === 0) return null;
    const candidates = await HomeRepository.mySprintCandidates(projectIds, actor.userId);
    const best = candidates
      .filter((c) => c.startDate && c.endDate && c.all > 0)
      .sort(
        (a, b) =>
          b.open - a.open || b.all - a.all || b.startDate!.getTime() - a.startDate!.getTime() || a.id.localeCompare(b.id),
      )[0];
    if (!best) return null;
    return { id: best.id, name: best.name, projectId: best.projectId, startDate: best.startDate!, endDate: best.endDate! };
  },

  // BR-10 / BR-18: the Summary row for the period, in one request.
  async summary(
    actor: Actor,
    projectIds: string[],
    period: HomePeriod = "week",
    sprint: HomeSprintRef | null = null,
  ): Promise<HomeSummaryDto> {
    const clock = await orgClock(actor.organizationId);
    const { now, timeZone } = clock;
    const w = periodWindows(period, now, sprint, timeZone);
    // The org days Completed covers (ADR-0095), returned so the card links to
    // exactly them.
    const days = { from: w.days[0] ?? toDayString(w.dueFrom), to: clock.todayIso };
    if (projectIds.length === 0) return { ...NO_SUMMARY, completedFrom: days.from, completedTo: days.to };
    const [counts, completed] = await Promise.all([
      HomeRepository.summaryCounts(projectIds, actor.userId, w.dueFrom, w.dueBefore, clock.today),
      HomeRepository.completed(projectIds, actor.userId, days, { from: w.previousFrom, to: w.previousTo }, timeZone),
    ]);
    // One resolution date per issue, so a reopened-and-redone issue counts
    // once, on its latest finish (12_Metrics §12).
    return {
      ...counts,
      completed: completed.count,
      completedBefore: completed.before,
      completedFrom: days.from,
      completedTo: days.to,
      completedByDay: w.days.map((day) => completed.at.filter((at) => zonedDayString(timeZone, at) === day).length),
    };
  },

  // BR-19: my sprint's burn-up, by the Reports burndown's own replay.
  async burnUp(actor: Actor, sprint: HomeSprintRef | null): Promise<HomeSprintDto | null> {
    if (!sprint) return null;
    const replay = await replayOf(actor, sprint.id);
    if (!replay) return null;
    const today = (await orgClock(actor.organizationId)).todayIso;
    // Past the planned end the replay runs on to today (12_Metrics §6), so
    // today is always in the points once the sprint has started.
    const days = replay.points.length;
    const index = replay.points.findIndex((p) => p.day === today);
    const last = replay.points.at(-1)?.day ?? today;
    const day = index >= 0 ? index + 1 : today > last ? days : 0;
    const plannedEnd = replay.sprint.endDate;
    const drawn = replay.points.filter((p) => p.completed !== null);

    let previous: HomeSprintDto["previous"] = null;
    const previousId = await ReportService.previousSprintId(actor, sprint.id);
    if (previousId) {
      const before = await ReportService.sprintReplay(actor, previousId);
      // Only comparable in the same unit.
      if (before && before.unit === replay.unit) {
        const drawn = before.points.filter((p) => p.completed !== null);
        previous = {
          name: before.sprint.name,
          scope: before.scope,
          // Per day, so its share completed is of that day's scope (RP-10).
          scopes: drawn.map((p) => p.scope ?? before.scope),
          completed: drawn.map((p) => p.completed ?? 0),
        };
      }
    }

    const byType = new Map<string, number>();
    for (const issue of replay.issues) {
      if (issue.done) byType.set(issue.type, (byType.get(issue.type) ?? 0) + issue.size);
    }
    return {
      id: sprint.id,
      name: sprint.name,
      projectId: sprint.projectId,
      day,
      days,
      plannedDays: daysBetween(replay.sprint.startDate, plannedEnd) + 1,
      overdueDays: today > plannedEnd ? daysBetween(plannedEnd, today) : 0,
      unit: replay.unit,
      committed: replay.committed,
      scope: replay.scope,
      completed: drawn.at(-1)?.completed ?? 0,
      unsized: replay.unsized,
      untrackedDone: replay.untrackedDone,
      points: replay.points,
      previous,
      completedByType: replay.issues
        .map((i) => i.type)
        .filter((t, i, all) => all.indexOf(t) === i)
        .map((type) => ({ type, value: byType.get(type) ?? 0 })),
    };
  },

  // BR-17: my open work by status; on "Sprint", only my sprint's.
  statusMix(
    actor: Actor,
    projectIds: string[],
    period: HomePeriod = "week",
    sprint: HomeSprintRef | null = null,
  ): Promise<HomeStatusMixDto> {
    if (projectIds.length === 0) return Promise.resolve({ todo: 0, inProgress: 0, inReview: 0, blocked: 0 });
    return HomeRepository.statusMix(projectIds, actor.userId, period === "sprint" && sprint ? sprint.id : null);
  },

  /**
   * BR-22 / BR-23: undefined for anyone who may not see it — the caller then
   * renders nothing and the API carries no field. Bars only for people the
   * viewer may see (Workload BR-8); the total is the whole sprint's.
   */
  async completedByAssignee(
    actor: Actor,
    sprint: HomeSprintRef | null,
  ): Promise<HomeCompletedByAssigneeDto | undefined> {
    const access = await teamAccess(actor);
    if (!access.manages && !access.admin) return undefined;
    const replay = sprint ? await replayOf(actor, sprint.id) : null;
    if (!replay) return { unit: "points", total: 0, people: [] };
    const scope = await PeopleVisibility.scope(actor, OrgWide.WORK);
    const visible = scope.orgWide ? null : new Set([...scope.reports, actor.userId]);
    const byPerson = new Map<string, number>();
    let total = 0;
    for (const issue of replay.issues) {
      if (!issue.done) continue;
      total += issue.size;
      if (issue.assigneeId && (!visible || visible.has(issue.assigneeId))) {
        byPerson.set(issue.assigneeId, (byPerson.get(issue.assigneeId) ?? 0) + issue.size);
      }
    }
    const top = [...byPerson.entries()]
      .filter(([, value]) => value > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, ASSIGNEE_BARS);
    const users = new Map(
      (await HomeRepository.usersByIds(top.map(([id]) => id), actor.organizationId)).map((u) => [u.id, u]),
    );
    return {
      unit: replay.unit,
      total,
      people: top.flatMap(([userId, value]) => {
        const user = users.get(userId);
        return user ? [{ userId, name: user.name, avatarUrl: user.avatarUrl, value, isMe: userId === actor.userId }] : [];
      }),
    };
  },

  // BR-22 / BR-24: team managers only; undefined for everyone else.
  async teamTimesheets(actor: Actor): Promise<HomeTeamTimesheetsDto | undefined> {
    if (!(await teamAccess(actor)).manages) return undefined;
    const managed = [...(await PeopleVisibility.reports(actor))];
    const team = await TimesheetService.teamPeriod(actor, managed);
    const sorted = [...team.people].sort(
      (a, b) =>
        b.expectedMinutes - b.loggedMinutes - (a.expectedMinutes - a.loggedMinutes) || a.userId.localeCompare(b.userId),
    );
    const shown = sorted.slice(0, TEAM_ROWS);
    const users = new Map(
      (await HomeRepository.usersByIds(shown.map((p) => p.userId), actor.organizationId)).map((u) => [u.id, u]),
    );
    return {
      loggedMinutes: team.people.reduce((n, p) => n + p.loggedMinutes, 0),
      expectedMinutes: team.people.reduce((n, p) => n + p.expectedMinutes, 0),
      more: Math.max(sorted.length - shown.length, 0),
      people: shown.flatMap((p) => {
        const user = users.get(p.userId);
        return user ? [{ ...p, name: user.name, avatarUrl: user.avatarUrl }] : [];
      }),
    };
  },

  // BR-20: my timesheet's current period. Reads never create a timesheet.
  async myWeek(actor: Actor): Promise<HomeWeekDto | null> {
    const periodStart = await TimesheetService.currentPeriodStart(actor).catch(() => null);
    if (!periodStart) return null;
    const week = await TimesheetService.getWeek(actor, periodStart);
    return {
      periodStart: week.periodStart,
      periodEnd: week.periodEnd,
      status: week.status,
      dueAt: week.dueAt,
      version: week.version,
      canSubmit: week.permissions.canSubmit,
      expectedMinutes: week.totals.expectedMinutes,
      expectedToDateMinutes: week.totals.expectedToDateMinutes,
      today: week.today,
      workingMinutesPerDay: week.workingMinutesPerDay,
      billableMinutes: week.totals.billableMinutes,
      nonBillableMinutes: week.totals.nonBillableMinutes,
      days: week.days.map((d) => ({ date: d.date, minutes: d.totalMinutes })),
    };
  },

  // BR-25: what waits for my decision; null when nothing does.
  async approvals(actor: Actor): Promise<TimesheetApprovalQueueDto | null> {
    const queue = await TimesheetApprovalService.queue(actor, APPROVALS_LOADED);
    return queue.total > 0 ? queue : null;
  },

  async attention(
    actor: Actor,
    projectIds: string[],
  ): Promise<HomeList<AttentionItemDto>> {
    if (projectIds.length === 0) return empty();
    const items = await AttentionComposer.compose({
      actor,
      memberProjectIds: projectIds,
      limit: ATTENTION_LIMIT + 1,
    });
    return capped(items, ATTENTION_LIMIT);
  },

  // BR-5: up to four projects opened in the last 30 days, starred first, then
  // by most recent visit. A project not opened for 30 days is stale and left
  // out even when starred: the strip is "where I am working now", and the
  // Projects page is one click away for everything else.
  async projectStrip(
    actor: Actor,
  ): Promise<{ starredProjects: HomeProjectDto[]; recentProjects: HomeProjectDto[] }> {
    const since = new Date(Date.now() - PROJECT_STALE_MS);
    const [starredIdRows, recentItems] = await Promise.all([
      FavoriteRepository.listEntityIds(actor.userId, "PROJECT"),
      RecentItemRepository.listByType(actor.userId, "PROJECT", PROJECT_RECENT_FETCH, since),
    ]);
    const starredSet = new Set(starredIdRows.map((r) => r.entityId));
    const recentIds = [...new Set(recentItems.map((r) => r.entityId))];
    if (recentIds.length === 0) return { starredProjects: [], recentProjects: [] };

    // projectsByIds drops archived and out-of-org projects, and may reorder.
    const rows = await HomeRepository.projectsByIds(recentIds, actor.organizationId);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const live = recentIds.flatMap((id) => {
      const row = byId.get(id);
      return row ? [row] : [];
    });
    const shown = [
      ...live.filter((r) => starredSet.has(r.id)),
      ...live.filter((r) => !starredSet.has(r.id)),
    ].slice(0, PROJECT_STRIP_LIMIT);

    const stats = await projectStatsFor(shown.map((r) => r.id));
    const toProject = (row: (typeof shown)[number]): HomeProjectDto => ({
      id: row.id,
      key: row.key,
      name: row.name,
      description: row.description,
      starred: starredSet.has(row.id),
      stats: stats.get(row.id) ?? NO_STATS,
    });

    return {
      starredProjects: shown.filter((r) => starredSet.has(r.id)).map(toProject),
      recentProjects: shown.filter((r) => !starredSet.has(r.id)).map(toProject),
    };
  },

  // One composed payload (API / tests / non-streaming consumers). Resolves
  // membership and my sprint once, then runs the panels in parallel.
  async getHome(actor: Actor, period: HomePeriod = "week"): Promise<HomeDto> {
    const projectIds = await this.memberProjectIds(actor);
    const sprint = await this.mySprint(actor, projectIds);
    const [summary, burnUp, myWeek, myWork, attention, statusMix, byAssignee, team, load, approvals, strip, activity, upcoming] =
      await Promise.all([
        this.summary(actor, projectIds, period, sprint),
        this.burnUp(actor, sprint),
        this.myWeek(actor),
        this.myWork(actor, projectIds),
        this.attention(actor, projectIds),
        this.statusMix(actor, projectIds, period, sprint),
        this.completedByAssignee(actor, sprint),
        this.teamTimesheets(actor),
        this.teamLoad(actor),
        this.approvals(actor),
        this.projectStrip(actor),
        this.activity(actor, projectIds),
        this.upcoming(actor, projectIds),
      ]);
    return {
      period: sprint || period !== "sprint" ? period : "week",
      summary,
      sprint: burnUp,
      myWeek,
      myWork,
      attention,
      statusMix,
      // BR-22: absent, not empty, for anyone the service did not build them for.
      ...(byAssignee ? { completedByAssignee: byAssignee } : {}),
      ...(team ? { teamTimesheets: team } : {}),
      ...(load ? { teamLoad: load } : {}),
      approvals,
      activity,
      upcoming,
      starredProjects: strip.starredProjects,
      recentProjects: strip.recentProjects,
    };
  },
};
