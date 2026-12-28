import type { IssueStatusDto, IssueTypeDto } from "@/features/issues/types/issue.types";

// DTOs for the Reports module (ADR-0020). A report is described by metadata
// (so the UI can list it) and returns a typed result whose `chartType` picks
// the renderer. New reports add a variant here + a definition in the registry.

export type ReportChartType = "bar" | "donut" | "kpi" | "line" | "sankey";
export type ReportCategory = "delivery" | "flow" | "workload";

export interface ReportMetaDto {
  id: string;
  name: string;
  description: string;
  category: ReportCategory;
  chartType: ReportChartType;
}

// --- Per-report data shapes (extend the union as reports are added) ---

/**
 * How a sprint's scope is known (ADR-0091): recorded at its start; recorded
 * late, by the 2026-12-27 backfill, while it was running; or not at all — it
 * started before scope tracking, so only its current contents are known.
 */
export type ScopeTracking = "AT_START" | "LATE" | "NONE";

export interface VelocitySprint {
  id: string;
  name: string;
  /** When it was completed (ISO); null for sprints completed before 2026-12-27. */
  completedAt: string | null;
  /** Completed: story points / count of its Done issues. */
  points: number;
  issues: number;
  /** What it set out to do, and what went back unfinished. Null when `scopeTracking` is NONE. */
  committedPoints: number | null;
  committedIssues: number | null;
  carriedOverPoints: number | null;
  carriedOverIssues: number | null;
  /** Scope that joined after the start and was still in at the close; and committed scope taken out. */
  addedPoints: number | null;
  removedPoints: number | null;
  scopeTracking: ScopeTracking;
}

export interface VelocityData {
  // Oldest → newest completed sprint, by completion (chart reads left→right).
  // `id` so a bar can open that sprint's done issues (audit A-9).
  sprints: VelocitySprint[];
}

export interface StatusBreakdownData {
  total: number;
  segments: { status: string; label: string; count: number }[];
}

export interface CycleTimeData {
  /** Mean days, first In Progress → last move into Done; null for an empty sample (12_Metrics §5). */
  averageDays: number | null;
  /** Beside the mean, which a few long-lived issues drag up (audit A-10). */
  medianDays: number | null;
  /** Nearest rank: 85% of the sample finished within this many days. */
  p85Days: number | null;
  sampleSize: number;
  /**
   * Issues Done now whose Resolved at is in the window, measured or not.
   * `doneCount − sampleSize` have no recorded move into In Progress, so an
   * empty sample can say which of those it is.
   */
  doneCount: number;
  windowDays: number;
  /** The window as the organization's days, both included: the `completedFrom/To` of the card's list. */
  completedFrom: string;
  completedTo: string;
}

// Sprint burndown (ADR-0037). `series` is null when the chart cannot honestly
// be drawn — no runnable sprint, or one without dates — and `reason` says which.
export type BurndownReasonCode = "NO_SPRINT" | "NO_DATES" | "NOT_STARTED";

export interface BurndownData {
  unit: "points" | "issues" | "hours";
  sprints: { id: string; name: string; status: string }[];
  selectedSprintId: string | null;
  sprintName: string | null;
  sprintStatus: string | null;
  /** The selected sprint's dates, YYYY-MM-DD (UTC), for the header chip (ADR-0066). */
  startDate: string | null;
  endDate: string | null;
  series: {
    /** Where the line and the ideal start: committed scope, or (NONE) the contents now. */
    scope: number;
    /**
     * A start point (`start: true`), then the end of each day to the planned
     * end; `remaining` is null after today. With scope tracking each point
     * also carries the scope then and what joined or left that day.
     */
    points: {
      day: string;
      remaining: number | null;
      ideal: number;
      start?: true;
      scope?: number | null;
      added?: number;
      removed?: number;
    }[];
    /** Scope tracking only (null for NONE): totals across the sprint. */
    committed: number | null;
    added: number | null;
    removed: number | null;
    /** Completed with tracking: what went back unfinished — where the line ends. */
    carriedOver: number | null;
  } | null;
  /** How this sprint's scope is known (ADR-0091); null without a selected sprint. */
  scopeTracking: ScopeTracking | null;
  /** LATE: when the scope was recorded (YYYY-MM-DD). */
  scopeRecordedOn: string | null;
  reason: string | null;
  reasonCode: BurndownReasonCode | null;
  // Honesty counters that travel with every result (ADR-0037 §4).
  issueCount: number;
  unsized: number;
  untrackedDone: number;
  // Why the line never moved, when it didn't. A flat burndown otherwise reads
  // as a broken chart rather than as an accurate picture of a sprint in which
  // nothing was completed.
  flatReason: "NOTHING_COMPLETED" | "ALL_DONE_BEFORE" | "NO_SIZE" | null;
}

export const WORK_FLOW_PATHS = ["NOT_STARTED", "STRAIGHT", "SENT_BACK"] as const;
export type WorkFlowPath = (typeof WORK_FLOW_PATHS)[number];

// Work flow (11_reports BR-6, ADR-0066): issues → type → path → stage now.
// One row per non-empty (type, path, stage); every column total is a sum.
export interface WorkFlowData {
  total: number;
  /** Outside To do with no recorded status change: counted as STRAIGHT. */
  untracked: number;
  /** The sprint in scope; null for every live issue in the project. */
  sprint: { id: string; name: string } | null;
  /** The project's active sprint, the card's second scope. */
  activeSprint: { id: string; name: string } | null;
  flows: { type: IssueTypeDto; path: WorkFlowPath; stage: IssueStatusDto; count: number }[];
}

/**
 * A sprint replayed by the burndown's rules, for Home's burn-up (02_home
 * BR-19, BR-23). Not a report: no envelope, no chart type.
 */
export interface SprintReplay {
  sprint: { id: string; name: string; projectId: string; startDate: string; endDate: string };
  /** Points, or issues when nothing in the sprint is sized. */
  unit: "points" | "issues";
  /**
   * Where the ideal ends: the scope committed at the start (ADR-0091), or the
   * current contents for a sprint started before scope tracking.
   */
  committed: number;
  /** The scope on the last drawn day; `committed` before the start. */
  scope: number;
  /**
   * Per day (planned, then overdue to today): what was in the sprint and how
   * much of it was Done at the end of the day on the org's clock; both null
   * after today. Scope is flat for a sprint without tracking.
   */
  points: { day: string; scope: number | null; completed: number | null }[];
  unsized: number;
  untrackedDone: number;
  /** The issues in the sprint on the last drawn day: size in `unit` and whether Done then. */
  issues: { id: string; type: IssueTypeDto; assigneeId: string | null; size: number; done: boolean }[];
}

export type ReportData =
  | VelocityData
  | StatusBreakdownData
  | CycleTimeData
  | BurndownData
  | WorkFlowData;

export interface ReportResultDto {
  id: string;
  name: string;
  chartType: ReportChartType;
  generatedAt: string;
  data: ReportData;
}
