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
}

export interface TimesheetRowDto {
  id: string | null;
  position: number;
  kind: "ISSUE" | "ACTIVITY";
  issue: { id: string; key: string; title: string; projectName: string } | null;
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
  periodLabel: string;
  /** The whole week, or only the caller's projects' lines for a PROJECT-only approver. */
  visibleMinutes: number;
  submittedAt: string | null;
  // The approvals inbox (ADR-0083 §3).
  /** The billable part of visibleMinutes. */
  visibleBillableMinutes: number;
  expectedMinutes: number | null;
  submittedLate: boolean;
  /** Round > 1: returned, then sent again. */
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
    weeks: { periodStart: string; periodLabel: string; count: number }[];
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
  /** Round > 1: returned, then sent again. */
  resubmitted: boolean;
  overdue: boolean;
  /** Seven values, one per day of the period. */
  dayMinutes: number[];
  loggedMinutes: number;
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
  expectedMinutes: number;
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
  workingWeek: string;
  days: TimesheetDayDto[];
  rows: TimesheetRowDto[];
  totals: TimesheetTotalsDto;
  approvals: TimesheetApprovalDto[];
  returnComment: string | null;
  problems: TimesheetProblemDto[];
  permissions: {
    canEdit: boolean;
    canSubmit: boolean;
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
