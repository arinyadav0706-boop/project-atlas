import { ReportRepository } from "@/features/reports/repositories/report.repository";
import {
  buildBurndown,
  buildScopeBurndown,
  drawnPoints,
  type BurndownSeries,
  type BurndownUnit,
  type MembershipChange,
  type ScopeBurndownSeries,
  type StatusTransition,
} from "@/features/reports/lib/burndown";
import { SprintScopeRepository } from "@/features/reports/repositories/sprint-scope.repository";
import { velocitySprint } from "@/features/reports/lib/velocity";
import { buildWorkFlow } from "@/features/reports/lib/work-flow";
import { statusCategoryOf } from "@/features/workflow/lib/status-history";
import { DeliveryRepository } from "@/features/reports/repositories/delivery.repository";
import { cycleTimeOf } from "@/features/reports/lib/delivery";
import { addDays, toDayString } from "@/shared/lib/day";
import { zonedDayStart } from "@/shared/lib/org-day";
import type {
  BurndownData,
  BurndownReasonCode,
  ReportCategory,
  ReportChartType,
  ReportMetaDto,
  ReportResultDto,
} from "@/features/reports/types/report.types";

// The report registry (ADR-0020). Each report is a self-contained definition;
// the API dispatches by `id`, the UI renders by `chartType`. Add a report =
// add a definition here (+ a renderer only if it needs a new chart type).

export interface ReportDefinition {
  id: string;
  name: string;
  description: string;
  category: ReportCategory;
  chartType: ReportChartType;
  // `projectId` is already authorized by the service; params come from the query.
  // `today` is the organization's (ADR-0095), resolved by the service.
  compute(projectId: string, params: Record<string, string>, clock: { today: Date; timeZone: string }): Promise<ReportResultDto>;
}

const STATUS_LABELS: Record<string, string> = {
  TODO: "To Do",
  IN_PROGRESS: "In Progress",
  IN_REVIEW: "In Review",
  DONE: "Done",
};
const STATUS_ORDER = ["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"];

function envelope(def: ReportDefinition, data: ReportResultDto["data"]): ReportResultDto {
  return {
    id: def.id,
    name: def.name,
    chartType: def.chartType,
    generatedAt: new Date().toISOString(),
    data,
  };
}

function clampInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

const velocity: ReportDefinition = {
  id: "velocity",
  name: "Velocity",
  description: "Committed and completed story points per completed sprint, and what carried over.",
  category: "delivery",
  chartType: "bar",
  async compute(projectId) {
    const rows = await ReportRepository.completedSprintVelocity(projectId, 8);
    const groups = await SprintScopeRepository.outcomesBySprint(
      rows.filter((r) => r.scopeSnapshotAt).map((r) => r.id),
    );
    const outcomes = groups.map((g) => ({
      sprintId: g.sprintId,
      committed: g.committed,
      outcome: g.outcome,
      points: g._sum.storyPoints ?? 0,
      issues: g._count._all,
    }));
    return envelope(velocity, { sprints: rows.map((r) => velocitySprint(r, outcomes)) });
  },
};

const statusBreakdown: ReportDefinition = {
  id: "status-breakdown",
  name: "Status breakdown",
  // Counts every live issue, Done included — see docs/12_Metrics §Status
  // breakdown. Saying "open work" here would misdescribe the donut.
  description: "How the project's issues are distributed across statuses.",
  category: "flow",
  chartType: "donut",
  async compute(projectId) {
    const rows = await ReportRepository.statusBreakdown(projectId);
    const byStatus = new Map<string, number>(rows.map((r) => [r.status, r.count]));
    const segments = STATUS_ORDER.map((status) => ({
      status,
      label: STATUS_LABELS[status] ?? status,
      count: byStatus.get(status) ?? 0,
    }));
    const total = segments.reduce((sum, s) => sum + s.count, 0);
    return envelope(statusBreakdown, { total, segments });
  },
};

const cycleTime: ReportDefinition = {
  id: "cycle-time",
  name: "Cycle time",
  description: "Time from first In Progress to the last move into Done, for issues finished recently.",
  category: "flow",
  chartType: "kpi",
  // 12_Metrics §5 (ADR-0092): the sample is the issues Done now whose Resolved
  // at falls on one of the last `windowDays` days, today included, on the
  // organization's clock (ADR-0095) — the same days as the list the card's ⋯
  // opens, whose `completedFrom/To` are read in that zone too.
  async compute(projectId, params, clock) {
    const windowDays = clampInt(params.windowDays, 30, 1, 365);
    const today = clock.today;
    const from = addDays(today, -(windowDays - 1));
    const finished = await DeliveryRepository.finishedIssues(
      { kind: "project", projectId },
      zonedDayStart(from, clock.timeZone),
      zonedDayStart(addDays(today, 1), clock.timeZone),
    );
    const stats = cycleTimeOf(finished);
    return envelope(cycleTime, {
      averageDays: stats.meanDays,
      medianDays: stats.medianDays,
      p85Days: stats.p85Days,
      sampleSize: stats.sampleSize,
      doneCount: stats.doneCount,
      windowDays,
      completedFrom: toDayString(from),
      completedTo: toDayString(today),
    });
  },
};

const BURNDOWN_UNITS: BurndownUnit[] = ["points", "issues", "hours"];

function isoDate(date: Date | null | undefined): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

export interface BurndownSprintRow {
  id: string;
  name: string;
  status: string;
  startDate: Date | null;
  endDate: Date | null;
  completedAt?: Date | null;
}

const historyOf = (rows: Awaited<ReturnType<typeof ReportRepository.statusHistory>>) =>
  rows.map((h) => ({
    issueId: h.entityId,
    from: statusCategoryOf(h.beforeData),
    to: statusCategoryOf(h.afterData),
    at: h.createdAt,
  }));

// v2 when the sprint's committed scope was recorded (ADR-0091), else v1 over
// its current contents with the note that says so. Loaded and built apart so
// Home's burn-up (02_home BR-19) can choose its unit from what was loaded and
// then replay exactly what the burndown replays (RP-10).
export type SprintHistory =
  | { kind: "v1"; issues: Awaited<ReturnType<typeof ReportRepository.sprintCohort>>; transitions: StatusTransition[] }
  | {
      kind: "v2";
      record: NonNullable<Awaited<ReturnType<typeof SprintScopeRepository.scopeRecord>>>;
      issues: Awaited<ReturnType<typeof SprintScopeRepository.scopeIssues>>;
      transitions: StatusTransition[];
      changes: MembershipChange[];
    };

export async function loadSprintHistory(projectId: string, sprintId: string): Promise<SprintHistory> {
  const record = await SprintScopeRepository.scopeRecord(sprintId);
  if (!record) {
    const issues = await ReportRepository.sprintCohort(sprintId);
    const history = await ReportRepository.statusHistory(issues.map((i) => i.id));
    return { kind: "v1", issues, transitions: historyOf(history) };
  }
  const [changes, current] = await Promise.all([
    SprintScopeRepository.membershipChanges(projectId, sprintId, record.takenAt),
    SprintScopeRepository.currentMemberIds(sprintId),
  ]);
  const ids = [...new Set([...record.rows.map((r) => r.issueId), ...current, ...changes.map((c) => c.issueId)])];
  const [issues, history] = await Promise.all([
    SprintScopeRepository.scopeIssues(ids),
    ReportRepository.statusHistory(ids),
  ]);
  return { kind: "v2", record, issues, transitions: historyOf(history), changes };
}

export function buildSprintSeries(
  history: SprintHistory,
  sprint: BurndownSprintRow & { startDate: Date; endDate: Date },
  unit: BurndownUnit,
  /** The organization's clock (ADR-0095): where the drawn line stops, and whose days it samples (TZ-3). */
  clock: { today: Date; timeZone: string },
): {
  series: BurndownSeries | ScopeBurndownSeries;
  tracked: ScopeBurndownSeries | null;
  scopeTracking: NonNullable<BurndownData["scopeTracking"]>;
  scopeRecordedOn: string | null;
} {
  const window = {
    startDate: sprint.startDate,
    endDate: sprint.endDate,
    active: sprint.status === "ACTIVE",
    completedAt: sprint.completedAt ?? null,
  };
  if (history.kind === "v1") {
    const series = buildBurndown(history.issues, history.transitions, window, unit, clock.today, clock.timeZone);
    return { series, tracked: null, scopeTracking: "NONE", scopeRecordedOn: null };
  }
  const { record } = history;
  const series = buildScopeBurndown(
    sprint.id,
    record,
    history.issues,
    history.transitions,
    history.changes,
    { ...window, completedAt: record.completedAt ?? window.completedAt },
    unit,
    clock.today,
    clock.timeZone,
  );
  return {
    series,
    tracked: series,
    scopeTracking: record.late ? "LATE" : "AT_START",
    scopeRecordedOn: record.late ? isoDate(record.takenAt) : null,
  };
}

const burndown: ReportDefinition = {
  id: "burndown",
  name: "Sprint burndown",
  // Says what it is, not what a reader might wish it were: how the sprint's
  // scope is known is stated on the chart itself (ADR-0037 §1, ADR-0091).
  description: "Remaining work per day across a sprint, from the scope committed at its start, against an ideal line.",
  category: "delivery",
  chartType: "line",
  async compute(projectId, params, clock) {
    const unit: BurndownUnit = BURNDOWN_UNITS.includes(params.unit as BurndownUnit)
      ? (params.unit as BurndownUnit)
      : "points";

    const sprints: BurndownSprintRow[] = await ReportRepository.burndownSprints(projectId);
    const optionsOf = (rows: BurndownSprintRow[]) =>
      rows.map((s) => ({ id: s.id, name: s.name, status: s.status }));

    const empty = (
      reason: string,
      reasonCode: BurndownReasonCode,
      selected: BurndownSprintRow | null = null,
      issueCount = 0,
      options = optionsOf(sprints),
    ) =>
      envelope(burndown, {
        unit,
        sprints: options,
        selectedSprintId: selected?.id ?? null,
        sprintName: selected?.name ?? null,
        sprintStatus: selected?.status ?? null,
        startDate: isoDate(selected?.startDate),
        endDate: isoDate(selected?.endDate),
        series: null,
        scopeTracking: null,
        scopeRecordedOn: null,
        reason,
        reasonCode,
        issueCount,
        unsized: 0,
        untrackedDone: 0,
        flatReason: null,
      });

    if (sprints.length === 0) {
      // Nothing has run: name the sprint that is about to (Stitch 16b).
      const next = await ReportRepository.nextPlannedSprint(projectId);
      if (!next) {
        return empty("No sprint has run yet — a burndown needs a started sprint with dates.", "NO_SPRINT");
      }
      const count = await ReportRepository.sprintIssueCount(next.id);
      if (!next.startDate || !next.endDate) {
        return empty(
          `${next.name} has no dates yet — the burndown begins once it has a start date.`,
          "NO_DATES",
          next,
          count,
          optionsOf([next]),
        );
      }
      return empty(
        `${next.name} hasn't started — the burndown begins on its start date.`,
        "NOT_STARTED",
        next,
        count,
        optionsOf([next]),
      );
    }

    // An unknown or out-of-project id falls back rather than 404s: this is a
    // chart parameter, not a resource lookup.
    const sprint = sprints.find((s) => s.id === params.sprintId) ?? sprints[0]!;
    if (!sprint.startDate || !sprint.endDate) {
      return empty("This sprint has no start and end date, so there is nothing to plot.", "NO_DATES", sprint);
    }

    const { series, tracked, scopeTracking, scopeRecordedOn } = buildSprintSeries(
      await loadSprintHistory(projectId, sprint.id),
      { ...sprint, startDate: sprint.startDate, endDate: sprint.endDate },
      unit,
      clock,
    );

    if (drawnPoints(series.points).length === 0) {
      return empty("This sprint hasn't started yet.", "NOT_STARTED", sprint, series.issueCount);
    }

    return envelope(burndown, {
      unit,
      sprints: optionsOf(sprints),
      selectedSprintId: sprint.id,
      sprintName: sprint.name,
      sprintStatus: sprint.status,
      startDate: isoDate(sprint.startDate),
      endDate: isoDate(sprint.endDate),
      series: {
        scope: series.scope,
        points: series.points,
        committed: tracked?.committed ?? null,
        added: tracked?.added ?? null,
        removed: tracked?.removed ?? null,
        carriedOver: tracked?.carriedOver ?? null,
      },
      scopeTracking,
      scopeRecordedOn,
      reason: null,
      reasonCode: null,
      issueCount: series.issueCount,
      unsized: series.unsized,
      untrackedDone: series.untrackedDone,
      flatReason: series.flatReason,
    });
  },
};

const workFlow: ReportDefinition = {
  id: "work-flow",
  name: "Work flow",
  description: "What kind of work comes in, whether it gets sent back, and where it is now.",
  category: "flow",
  chartType: "sankey",
  async compute(projectId, params) {
    // Like the burndown's, `sprintId` is a chart parameter: one outside the
    // project falls back to every live issue rather than 404ing.
    const [activeSprint, sprint] = await Promise.all([
      ReportRepository.activeSprint(projectId),
      params.sprintId ? ReportRepository.sprintInProject(projectId, params.sprintId) : null,
    ]);
    const rows = await ReportRepository.workFlowRows(projectId, sprint?.id ?? null);
    return envelope(workFlow, { ...buildWorkFlow(rows), sprint, activeSprint });
  },
};

// The registry. Order here is the display order in the UI.
export const REPORTS: ReportDefinition[] = [
  velocity,
  burndown,
  statusBreakdown,
  cycleTime,
  workFlow,
];

export const REPORTS_BY_ID: Record<string, ReportDefinition> = Object.fromEntries(
  REPORTS.map((r) => [r.id, r]),
);

export function reportMeta(def: ReportDefinition): ReportMetaDto {
  return {
    id: def.id,
    name: def.name,
    description: def.description,
    category: def.category,
    chartType: def.chartType,
  };
}
