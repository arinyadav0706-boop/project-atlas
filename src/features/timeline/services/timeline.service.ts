import { AuditLogService } from "@/features/admin/services/audit-log.service";
import type { Actor } from "@/shared/types/actor";
import { ConflictError, ForbiddenError, NotFoundError } from "@/shared/lib/errors";
import { canWriteContent, elevate } from "@/features/authorization/permission";
import { ProjectService } from "@/features/projects/services/project.service";
import { IssueRepository } from "@/features/issues/repositories/issue.repository";
import { CustomFieldService } from "@/features/custom-fields/services/custom-field.service";
import { TimelineRepository } from "@/features/timeline/repositories/timeline.repository";
import {
  MAX_TIMELINE_ROWS,
  MAX_UNSCHEDULED_ROWS,
  TIMELINE_COUNT_CAP,
} from "@/features/timeline/validation/timeline.schemas";
import type { ScheduleIssueInput } from "@/features/timeline/validation/timeline.schemas";
import { isConflict, spanOf, startOfDay, toDayString } from "@/features/timeline/lib/scale";
import type { Span } from "@/features/timeline/lib/scale";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { withOrgToday } from "@/shared/lib/org-day.server";
import type {
  TimelineDto,
  TimelineLinkDto,
  TimelineRowDto,
} from "@/features/timeline/types/timeline.types";

// Business rules: docs/02_Modules/28_timeline.md (ADR-0047).
//
// The chart is one request: bars, tray, sprint bands, arrows and conflicts.
// Splitting it would mean the arrows could arrive before the bars they point
// at, and a Gantt that renders in two stages flickers its way to correctness.

type Row = Awaited<ReturnType<typeof TimelineRepository.datedIssues>>[number];

function toRow(row: Row, override?: Span | null): TimelineRowDto {
  return {
    id: row.id,
    key: row.key,
    title: row.title,
    type: row.type,
    status: row.status,
    priority: row.priority,
    assignee: row.assignee,
    // Days on the wire, never instants — see timeline.types.ts.
    startDate: override ? toDayString(override.start) : row.startDate ? toDayString(row.startDate) : null,
    dueDate: override ? toDayString(override.end) : row.dueDate ? toDayString(row.dueDate) : null,
    version: row.version,
    rolledUp: Boolean(override),
    blockedBy: row._count.linksIn,
    epicId: row.epicId,
  };
}

export const TimelineService = {
  /** Everything the chart draws, in one response. */
  async get(actor: Actor, projectId: string, applied: IssueFilter): Promise<TimelineDto> {
    // "Overdue" and "this week" on the organization's clock (ADR-0095).
    const filter = await withOrgToday(actor.organizationId, applied);
    const { role } = await this.resolve(projectId, actor);
    const predicates = await CustomFieldService.resolvePredicates(actor, filter.customFields);

    // An explicit `type` filter for something other than EPIC means the reader
    // asked not to see epics; rolling them up anyway would put back exactly
    // what they filtered out. "Subtasks only" says the same thing.
    const wantsEpics = filter.type ? filter.type === "EPIC" : filter.subtask !== "only";

    const [
      datedPlusOne,
      unscheduled,
      sprints,
      rollUps,
      rolledCount,
      scheduledCount,
      unscheduledCount,
    ] = await Promise.all([
      TimelineRepository.datedIssues(projectId, filter, predicates, MAX_TIMELINE_ROWS),
      TimelineRepository.unscheduledIssues(projectId, filter, predicates, MAX_UNSCHEDULED_ROWS),
      TimelineRepository.sprintsWithDates(projectId),
      // One more than the chart draws, as `datedIssues` reads: the cut below
      // needs the 200 soonest roll-ups, and "more than 200 in all" needs one
      // past them.
      wantsEpics
        ? TimelineRepository.epicRollUps(projectId, filter, predicates, MAX_TIMELINE_ROWS + 1)
        : Promise.resolve([]),
      wantsEpics
        ? TimelineRepository.countRolledUpEpics(projectId, filter, predicates, TIMELINE_COUNT_CAP)
        : Promise.resolve(0),
      TimelineRepository.countByScheduled(projectId, filter, predicates, true, TIMELINE_COUNT_CAP),
      TimelineRepository.countByScheduled(projectId, filter, predicates, false, TIMELINE_COUNT_CAP),
    ]);

    // BR-6 — an Epic with no dates of its own spans its children. Epics that DO
    // carry dates are left alone: somebody made a decision there, and a
    // computed span must not overwrite it. The roll-up and the soonest-due cut
    // run in the database (PERF-31); only the epics that can still make the
    // chart come back, and only they are read whole.
    const spanById = new Map<string, Span>();
    for (const g of rollUps) {
      const span = rollUpSpan(g._min, g._max);
      if (g.epicId && span) spanById.set(g.epicId, span);
    }
    const [epicRows, trayRolled] = await Promise.all([
      TimelineRepository.rowsByIds([...spanById.keys()]),
      // A rolled-up epic is drawn (from its children), so it is not also
      // offered in the tray as if it were missing from the chart — whether or
      // not it made the 200.
      wantsEpics
        ? TimelineRepository.epicsWithDatedChildren(
            unscheduled.filter((r) => r.type === "EPIC").map((r) => r.id),
          )
        : Promise.resolve(new Set<string>()),
    ]);
    const rolledRows = epicRows.map((row) => toRow(row, spanById.get(row.id)));

    const datedRows = datedPlusOne.map((r) => toRow(r));

    // Combined, cut, then sorted for display — in that order. The cut is by
    // due date, which is what the banner promises ("the 200 due soonest"); a
    // rolled-up epic is due when its last child is. Cutting after the display
    // sort by start dropped the latest-STARTING rows instead, so an issue due
    // tomorrow that starts late could fall off while one due in a year stayed
    // (audit P-17). Capping the dated query alone would let a rolled-up epic
    // push a real bar off, or leave the epic off while its children are drawn.
    const byDue = [...datedRows, ...rolledRows].sort((a, b) => {
      const aDue = a.dueDate ?? "";
      const bDue = b.dueDate ?? "";
      return aDue === bDue ? a.key.localeCompare(b.key) : aDue.localeCompare(bDue);
    });
    const truncated = byDue.length > MAX_TIMELINE_ROWS;
    const rows = (truncated ? byDue.slice(0, MAX_TIMELINE_ROWS) : byDue).sort((a, b) => {
      const aStart = a.startDate ?? a.dueDate ?? "";
      const bStart = b.startDate ?? b.dueDate ?? "";
      return aStart === bStart ? a.key.localeCompare(b.key) : aStart.localeCompare(bStart);
    });

    // Arrows only between bars that are actually drawn (BR-7).
    const drawn = new Map<string, Span | null>(
      rows.map((r) => [r.id, spanOf({ startDate: r.startDate, dueDate: r.dueDate })]),
    );
    const rawLinks = await TimelineRepository.linksAmong([...drawn.keys()]);
    const links: TimelineLinkDto[] = rawLinks.map((l) => ({
      id: l.id,
      blockerId: l.sourceId,
      dependentId: l.targetId,
      // BR-8, decided here rather than in the browser: one clock, one answer,
      // and the header's count cannot disagree with the arrows' colour.
      conflict: isConflict(drawn.get(l.sourceId) ?? null, drawn.get(l.targetId) ?? null),
    }));

    return {
      rows,
      unscheduled: unscheduled.filter((r) => !trayRolled.has(r.id)).map((r) => toRow(r)),
      sprints: sprints.map((s) => ({
        id: s.id,
        name: s.name,
        status: s.status,
        startDate: toDayString(s.startDate!),
        endDate: toDayString(s.endDate!),
      })),
      links,
      conflictCount: links.filter((l) => l.conflict).length,
      truncated,
      // Rolled-up epics are drawn but carry no due date of their own, so the
      // dated count misses them; adding them keeps "200 of N" counting the
      // same things the chart draws.
      scheduledTotal: Math.min(scheduledCount + rolledCount, TIMELINE_COUNT_CAP),
      unscheduledTotal: Math.min(
        Math.max(unscheduledCount - rolledCount, 0),
        TIMELINE_COUNT_CAP,
      ),
      canEdit: canWriteContent(role),
    };
  },

  /**
   * Reschedule one issue (BR-11).
   *
   * Deliberately its own endpoint rather than a corner of the issue PATCH: a
   * drag sends two dates and a version and nothing else, and keeping it narrow
   * means a dragged bar can never accidentally carry a stale title or assignee
   * from a form somebody had open.
   *
   * Nothing else moves. Dependents keep their dates even when the move creates
   * a conflict — the chart will say so in red, which is information rather than
   * fifteen silent rewrites (ADR-0047 §7).
   */
  async schedule(
    actor: Actor,
    issueId: string,
    input: ScheduleIssueInput,
  ): Promise<TimelineRowDto> {
    const existing = await IssueRepository.findDetail(issueId);
    if (!existing) throw new NotFoundError("Issue not found.");
    const { context, role } = await this.resolve(existing.projectId, actor);
    if (!canWriteContent(role)) {
      throw new ForbiddenError("You need to be a project member to reschedule issues.");
    }
    if (context.status === "ARCHIVED") {
      throw new ConflictError("Archived projects are read-only.");
    }

    // BR-4 against the EFFECTIVE pair, not just the submitted one: sending only
    // a start that lands after an already-stored due date is the same illegal
    // state as sending both, and the schema alone cannot see the stored half.
    const nextStart =
      input.startDate === undefined ? existing.startDate : parseDay(input.startDate);
    const nextDue = input.dueDate === undefined ? existing.dueDate : parseDay(input.dueDate);
    if (nextStart && nextDue && nextStart.getTime() > nextDue.getTime()) {
      throw new ConflictError("A start date can't be after the due date.");
    }

    const row = await TimelineRepository.setScheduleWithVersion(
      issueId,
      input.expectedVersion,
      {
        ...(input.startDate !== undefined ? { startDate: parseDay(input.startDate) } : {}),
        ...(input.dueDate !== undefined ? { dueDate: parseDay(input.dueDate) } : {}),
      },
      actor.userId,
    );
    if (!row) {
      throw new ConflictError(
        "This issue was changed by someone else — refresh the timeline and try the move again.",
      );
    }
    // Dates moved here belong in the issue's history like any other edit
    // (04_issues BR-13). Same action and shape as the issue PATCH.
    const before: Record<string, string | null> = {};
    const after: Record<string, string | null> = {};
    const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
    if (input.startDate !== undefined && day(existing.startDate) !== day(nextStart)) {
      before.startDate = day(existing.startDate);
      after.startDate = day(nextStart);
    }
    if (input.dueDate !== undefined && day(existing.dueDate) !== day(nextDue)) {
      before.dueDate = day(existing.dueDate);
      after.dueDate = day(nextDue);
    }
    if (Object.keys(after).length > 0) {
      await AuditLogService.record({
        organizationId: context.organizationId,
        actorId: actor.userId,
        action: "ISSUE_FIELDS_CHANGED",
        entityType: "Issue",
        entityId: issueId,
        beforeData: before,
        afterData: after,
      });
    }
    return toRow(row);
  },

  async resolve(projectId: string, actor: Actor) {
    const context = await ProjectService.getContext(projectId);
    // Tenant scope (F-1): a project outside the caller's org is absent.
    if (!context || context.organizationId !== actor.organizationId) {
      throw new NotFoundError("Project not found.");
    }
    const role = elevate(actor, await ProjectService.getMemberRole(projectId, actor.userId));
    return { context, role };
  },
};

/**
 * An epic's span from its children's aggregates (BR-6): the same answer as the
 * union of each child's `spanOf`, without reading the children.
 *
 * A child's span starts at its start, or at its due date when it has no start
 * or its start is after its due date (the one fact `spanOf` can defend). The
 * earliest of those is the earliest of every start and every due date: a
 * start after its own due date is never the earliest, since that due date is
 * earlier. Days are taken after the min/max, which picks the same day.
 */
export function rollUpSpan(
  min: { startDate: Date | null; dueDate: Date | null },
  max: { dueDate: Date | null },
): Span | null {
  if (!min.dueDate || !max.dueDate) return null;
  const earliest =
    min.startDate && min.startDate.getTime() < min.dueDate.getTime() ? min.startDate : min.dueDate;
  return { start: startOfDay(earliest), end: startOfDay(max.dueDate) };
}

/** `YYYY-MM-DD` → midnight UTC. Null passes through as "clear it". */
function parseDay(value: string | null | undefined): Date | null {
  if (!value) return null;
  return new Date(`${value}T00:00:00.000Z`);
}
