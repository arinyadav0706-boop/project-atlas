import { ReportRepository } from "@/features/reports/repositories/report.repository";
import {
  buildBurndown,
  buildScopeBurndown,
  drawnPoints,
  type BurndownSeries,
  type BurndownUnit,
  type ScopeBurndownSeries,
} from "@/features/reports/lib/burndown";
import { SprintScopeRepository } from "@/features/reports/repositories/sprint-scope.repository";
import { velocitySprint } from "@/features/reports/lib/velocity";
import { buildWorkFlow } from "@/features/reports/lib/work-flow";
import { statusCategoryOf } from "@/features/workflow/lib/status-history";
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
  compute(projectId: string, params: Record<string, string>): Promise<ReportResultDto>;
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
  description: "Average time from In Progress to Done for recently completed issues.",
  category: "flow",
  chartType: "kpi",
  async compute(projectId, params) {
    const windowDays = clampInt(params.windowDays, 30, 1, 365);
    const since = new Date(Date.now() - windowDays * 86_400_000);
    const logs = await ReportRepository.cycleTimeTransitions(projectId, since);

    const firstInProgress = new Map<string, Date>();
    const firstDone = new Map<string, Date>();
    for (const log of logs) {
      // logs are createdAt-ascending, so the first seen is the earliest.
      if (log.status === "IN_PROGRESS" && !firstInProgress.has(log.entityId)) {
        firstInProgress.set(log.entityId, log.createdAt);
      }
      if (log.status === "DONE" && !firstDone.has(log.entityId)) {
        firstDone.set(log.entityId, log.createdAt);
      }
    }

    const durationsMs: number[] = [];
    for (const [entityId, done] of firstDone) {
      const started = firstInProgress.get(entityId);
      if (started && done.getTime() > started.getTime()) {
        durationsMs.push(done.getTime() - started.getTime());
      }
    }
    const sampleSize = durationsMs.length;
    const days = (ms: number) => Math.round((ms / 86_400_000) * 10) / 10;
    const averageDays =
      sampleSize === 0 ? null : days(durationsMs.reduce((a, b) => a + b, 0) / sampleSize);
    const sorted = [...durationsMs].sort((a, b) => a - b);
    const mid = Math.floor(sampleSize / 2);
    const medianDays =
      sampleSize === 0
        ? null
        : days(sampleSize % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2);
    // Every issue the repository returned reached Done in the window.
    const doneCount = new Set(logs.map((l) => l.entityId)).size;

    return envelope(cycleTime, { averageDays, medianDays, sampleSize, doneCount, windowDays });
  },
};

const BURNDOWN_UNITS: BurndownUnit[] = ["points", "issues", "hours"];

function isoDate(date: Date | null | undefined): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

interface BurndownSprintRow {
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
// its current contents with the note that says so.
async function sprintSeries(
  projectId: string,
  sprint: BurndownSprintRow & { startDate: Date; endDate: Date },
  unit: BurndownUnit,
): Promise<{
  series: BurndownSeries | ScopeBurndownSeries;
  tracked: ScopeBurndownSeries | null;
  scopeTracking: NonNullable<BurndownData["scopeTracking"]>;
  scopeRecordedOn: string | null;
}> {
  const window = {
    startDate: sprint.startDate,
    endDate: sprint.endDate,
    active: sprint.status === "ACTIVE",
    completedAt: sprint.completedAt ?? null,
  };
  const record = await SprintScopeRepository.scopeRecord(sprint.id);
  if (!record) {
    const cohort = await ReportRepository.sprintCohort(sprint.id);
    const history = await ReportRepository.statusHistory(cohort.map((i) => i.id));
    const series = buildBurndown(cohort, historyOf(history), window, unit, new Date());
    return { series, tracked: null, scopeTracking: "NONE", scopeRecordedOn: null };
  }
  const [changes, current] = await Promise.all([
    SprintScopeRepository.membershipChanges(projectId, sprint.id, record.takenAt),
    SprintScopeRepository.currentMemberIds(sprint.id),
  ]);
  const ids = [...new Set([...record.rows.map((r) => r.issueId), ...current, ...changes.map((c) => c.issueId)])];
  const [issues, history] = await Promise.all([
    SprintScopeRepository.scopeIssues(ids),
    ReportRepository.statusHistory(ids),
  ]);
  const series = buildScopeBurndown(
    sprint.id,
    record,
    issues,
    historyOf(history),
    changes,
    { ...window, completedAt: record.completedAt ?? window.completedAt },
    unit,
    new Date(),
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
  async compute(projectId, params) {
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

    const { series, tracked, scopeTracking, scopeRecordedOn } = await sprintSeries(
      projectId,
      { ...sprint, startDate: sprint.startDate, endDate: sprint.endDate },
      unit,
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
