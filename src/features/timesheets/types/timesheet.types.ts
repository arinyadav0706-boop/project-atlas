// DTOs for module 37 — mirrors docs/04_API/openapi.yaml (tag `timesheets`).

import type { DayKind, ProblemCode } from "@/features/timesheets/lib/rules";
import type { Relation } from "@/features/timesheets/lib/approvers";

export type TimesheetStatusDto = "DRAFT" | "SUBMITTED" | "RETURNED" | "APPROVED";
export type ApprovalStatusDto = "PENDING" | "APPROVED" | "RETURNED" | "SKIPPED";

export interface NamedRef {
  id: string;
  name: string;
}

export interface TimesheetCellDto {
  date: string;
  minutes: number;
  logCount: number;
  logId: string | null;
  version: number | null;
  note: string | null;
  noteRequired: boolean;
  /** Several logs in one cell (BR-8): each one's minutes and note, so the cell can list them (audit T-5). */
  entries?: { minutes: number; note: string | null }[];
}

export interface TimesheetRowDto {
  id: string | null;
  position: number;
  kind: "ISSUE" | "ACTIVITY";
  /** `projectId` so the row can link to the issue (audit T-7). */
  issue: { id: string; key: string; title: string; projectId: string; projectName: string } | null;
  activity: {
    id: string;
    name: string;
    categoryName: string;
    requiresProject: boolean;
    requiresClient: boolean;
  } | null;
  project: NamedRef | null;
  client: NamedRef | null;
  billable: boolean;
  billableOverridden: boolean;
  pinned: boolean;
  returnedReason: string | null;
  editable: boolean;
  cells: TimesheetCellDto[];
  totalMinutes: number;
  version: number;
}

export interface TimesheetDayDto {
  date: string;
  kind: DayKind;
  label: string | null;
  expectedMinutes: number;
  totalMinutes: number;
  overtime: boolean;
  /** How far over the overtime threshold, for the "+1h" chip (audit T-6). */
  overtimeMinutes: number;
  editable: boolean;
}

export interface TimesheetProblemDto {
  code: ProblemCode;
  message: string;
  rowId: string | null;
  date: string | null;
}

export interface TimesheetApprovalDto {
  round: number;
  relation: Relation;
  project: NamedRef | null;
  approver: { id: string; name: string; avatarUrl: string | null };
  status: ApprovalStatusDto;
  fallbackFrom: Relation | null;
  decidedAt: string | null;
  comment: string | null;
}

/** The approver's queue (ADR-0067 §5, 02_home BR-25). */
export interface TimesheetApprovalQueueItemDto {
  timesheetId: string;
  /** Send it back with a bulk approve, so a resubmitted week is never approved unseen. */
  round: number;
  owner: { id: string; name: string; avatarUrl: string | null };
  periodStart: string;
  /** Periods need not be seven days (37 BR-3): labels use the real end (audit T-12). */
  periodEnd: string;
  periodLabel: string;
  /** The whole week, or only the caller's projects' lines for a PROJECT-only approver. */
  visibleMinutes: number;
  submittedAt: string | null;
  // The approvals inbox (ADR-0083 §3).
  /** The billable part of visibleMinutes. */
  visibleBillableMinutes: number;
  expectedMinutes: number | null;
  submittedLate: boolean;
  /** Round > 1: sent again after a return or a recall (37 BR-25a). */
  resubmitted: boolean;
  team: string | null;
  status: TimesheetStatusDto;
  locked: boolean;
  /** The caller's slots in this week: the ones to decide now, or the ones decided. */
  slots: { relation: Relation; project: string | null; standIn: boolean }[];
  /** view=decided only. */
  decision?: "APPROVED" | "RETURNED";
  decidedAt?: string;
}

export interface TimesheetApprovalQueueDto {
  /** Waiting: every actionable week (up to the bound); decided: every week decided. */
  total: number;
  items: TimesheetApprovalQueueItemDto[];
  nextCursor: string | null;
  /** Waiting: more than 500 candidate weeks exist, so `total` reads "500+" (PERF-22). */
  totalCapped: boolean;
  /**
   * view=waiting only: the KPI strip, the week groups and the filters'
   * options, over everything waiting — the Week and Person filters don't
   * narrow it.
   */
  summary?: {
    waiting: number;
    late: number;
    resubmitted: number;
    weeks: { periodStart: string; periodEnd: string; periodLabel: string; count: number }[];
    people: { id: string; name: string }[];
  };
}

/** One person's row on Team timesheets (38_timesheet_approvals BR-14–BR-19). */
export interface TimesheetTeamPersonDto {
  user: { id: string; name: string; avatarUrl: string | null };
  team: string | null;
  timesheetId: string | null;
  status: "NOT_STARTED" | TimesheetStatusDto;
  autoApproved: boolean;
  locked: boolean;
  submittedLate: boolean;
  /** Round > 1: sent again after a return or a recall (37 BR-25a). */
  resubmitted: boolean;
  overdue: boolean;
  /** Seven values, one per day of the period. */
  dayMinutes: number[];
  loggedMinutes: number;
  /** Frozen at submit once submitted, like the week's own (audit T-16). */
  expectedMinutes: number;
}

export interface TimesheetTeamWeekDto {
  period: {
    start: string;
    end: string;
    deadline: string;
    days: string[];
    workingDays: number;
    workingMinutesPerDay: number;
    /** Per day: outside the working week, by weekday from the policy's week start (audit T-17). */
    weekend: boolean[];
    /** A day over this reads coral: the policy's overtime threshold, else the working day (audit T-15). */
    overtimeMinutes: number;
    /** The neighbouring periods' starts, for ‹ › (a period can be shorter than a week). */
    previousStart: string;
    nextStart: string;
  };
  teams: { id: string; name: string; parentId: string | null }[];
  /** A VIEW_TIME_REPORTS holder: the picker offers Everyone and No team. */
  everyone: boolean;
  summary: {
    people: number;
    notSubmitted: number;
    overdue: number;
    waiting: number;
    returned: number;
    approved: number;
  };
  /** People matching the status filter and search, across all pages. */
  total: number;
  items: TimesheetTeamPersonDto[];
  nextCursor: string | null;
}

export type ApprovalOutcome = "APPROVED" | "SLOT_APPROVED" | "CONFLICT" | "NOT_FOUND";

export interface TimesheetTotalsDto {
  loggedMinutes: number;
  /** The week's expected time, frozen at submit (37 BR-16). */
  expectedMinutes: number;
  /** The part of it due by today: the fair comparison mid-week (36 BR-8, audit T-1). */
  expectedToDateMinutes: number;
  billableMinutes: number;
  nonBillableMinutes: number;
}

export interface TimesheetWeekDto {
  id: string | null;
  periodStart: string;
  periodEnd: string;
  status: TimesheetStatusDto;
  locked: boolean;
  lockedAt: string | null;
  autoApproved: boolean;
  unlockedBy: { name: string; at: string; reason: string } | null;
  submittedAt: string | null;
  submittedLate: boolean;
  dueAt: string;
  version: number;
  hrConnected: boolean;
  /** A project-only approver's view (BR-31): rows, days and totals hold their projects' lines only (audit T-10). */
  projectLinesOnly: boolean;
  workingWeek: string;
  /** Today in the policy's time zone: the day the grid, Home's My week and to-date count from. */
  today: string;
  workingMinutesPerDay: number;
  days: TimesheetDayDto[];
  rows: TimesheetRowDto[];
  totals: TimesheetTotalsDto;
  approvals: TimesheetApprovalDto[];
  returnComment: string | null;
  problems: TimesheetProblemDto[];
  permissions: {
    canEdit: boolean;
    canSubmit: boolean;
    /** The owner may withdraw a submitted week until it is approved (37 BR-25a). */
    canRecall: boolean;
    canOverrideBillable: boolean;
    canUnlock: boolean;
    // The viewer is an approver whose turn it is in the current round.
    canDecide: boolean;
  };
}

export interface TimesheetCellSaveResultDto {
  cell: TimesheetCellDto;
  rowTotalMinutes: number;
  day: TimesheetDayDto;
  totals: TimesheetTotalsDto;
  timesheetId: string;
  timesheetVersion: number;
}

export interface PinnedTimesheetRowDto {
  id: string;
  position: number;
  kind: "ISSUE" | "ACTIVITY";
  label: string;
  projectName: string | null;
  clientName: string | null;
  /** Its activity was archived: it is no longer added to new weeks (39 BR-7). */
  archived: boolean;
}

export interface TimesheetIssueOptionDto {
  id: string;
  key: string;
  title: string;
  projectName: string;
  reason: "ASSIGNED" | "WORKED_THIS_PERIOD" | "SEARCH";
}

export interface ActivityOptionDto {
  id: string;
  name: string;
  categoryId: string;
  requiresProject: boolean;
  requiresClient: boolean;
  notesRequired: boolean;
  favourite: boolean;
}

export interface ActivityPickerDto {
  favourites: ActivityOptionDto[];
  recents: ActivityOptionDto[];
  categories: { id: string; name: string; activities: ActivityOptionDto[] }[];
}
