import type { IssuePriorityDto, IssueStatusDto } from "@/features/issues/types/issue.types";

// DTOs returned to the client — never the raw Prisma model.
// Model and rules: docs/02_Modules/21_workload.md (ADR-0034).

export type WorkloadStatus = "IDLE" | "LIGHT" | "BALANCED" | "OVERLOADED";

// A team the caller may inspect (BR-8). `memberCount` counts active
// accounts only, as the page does (BR-12).
export interface WorkloadTeamDto {
  id: string;
  name: string;
  memberCount: number;
}

// A project the caller leads, a scope of its own (BR-17). `memberCount` is
// its active LEAD/MEMBER members.
export interface WorkloadLedProjectDto {
  id: string;
  key: string;
  name: string;
  memberCount: number;
}

// The Active sprints filter (BR-18). One value today; a string so the query
// key reads as what it means.
export type WorkloadSprintFilter = "active";

// Which scope and filter a request asks for. `teamId` and `projectId` are
// mutually exclusive (the route schema refuses both).
export interface WorkloadSelection {
  teamId?: string;
  projectId?: string;
  sprint?: WorkloadSprintFilter;
}

// One person's load across every project (BR-1..BR-6).
export interface WorkloadRowDto {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  openIssues: number;
  // Open issues carrying no estimate: counted, never guessed (BR-4).
  unestimated: number;
  // Story points on their open issues; null counts 0 (BR-20).
  points: number;
  // Both over open ESTIMATED issues only, so they compare like for like
  // (BR-20). Not `remaining + logged`: an overrun adds 0 to remaining.
  estimatedMinutes: number;
  loggedMinutes: number;
  remainingMinutes: number;
  weeksOfWork: number;
  status: WorkloadStatus;
}

// ── Project balance (BR-16) ─────────────────────────────────────────────────
// The same open issues as `rows`, regrouped by project. A regrouping, not a
// second query, so the two views cannot disagree about how much work exists.

// Whose load a project's remaining effort is. `status` is the person's
// team-wide band, not a per-project one: a project bar made of red segments
// means its work sits on people who are already over across everything they
// own, which is the thing worth spotting.
export interface WorkloadProjectSegmentDto {
  userId: string;
  name: string;
  minutes: number;
  status: WorkloadStatus;
}

export interface WorkloadProjectDto {
  projectId: string;
  key: string;
  name: string;
  // Under the Active sprints filter, the sprint this project's counted work
  // sits in, so its link opens what it counts (BR-16a). Otherwise null.
  sprintId: string | null;
  openIssues: number;
  unestimated: number;
  remainingMinutes: number;
  // Distinct team members holding open work here — the divisor below.
  people: number;
  // A spread, not a forecast: how the queue would sit if this project's work
  // were split evenly among the people already on it (BR-16).
  weeksPerPerson: number;
  segments: WorkloadProjectSegmentDto[];
}

export interface WorkloadTotalsDto {
  people: number;
  openIssues: number;
  unestimated: number;
  points: number;
  remainingMinutes: number;
  overloaded: number;
  idle: number;
}

// The organization's working week, so the UI can state the basis of every
// number instead of implying a universal 40-hour week.
export interface WorkingWeekDto {
  minutesPerDay: number;
  daysPerWeek: number;
  weeklyMinutes: number;
  label: string; // e.g. "8h × 5 days = 40h week"
}

// ── The time-phased grid (ADR-0035) ─────────────────────────────────────────
// The same effort as `rows`, redistributed across calendar weeks. Nothing is
// invented or dropped: every row's cells sum to its `totalMinutes`, which is
// the `remainingMinutes` the list view shows for that person.

export interface WorkloadWeekDto {
  // ISO date of the week's Monday (UTC).
  start: string;
  // "Aug 3–7" — a real week the reader can find in their own calendar, never
  // "+2 wk" (ADR-0035 §3).
  label: string;
  isCurrent: boolean;
  /**
   * What this column's percentages are of: a whole working week, or for the
   * current week the working days left from today (21_workload BR-13a).
   */
  capacityMinutes: number;
}

export interface WorkloadGridCellDto {
  minutes: number;
  // Share of that person's weekly capacity. The cell prints hours and colours
  // by this, so magnitude and pressure are both readable (ADR-0035 §4). Null
  // when the column has no capacity at all — no working day left (BR-13a).
  percentOfCapacity: number | null;
  // `minutes > capacity`, decided here rather than from a rounded percentage,
  // so 8 h against a weekend's 0 h is flagged (BR-13a).
  overCapacity: boolean;
  // Some of this effort was placed from SPRINT dates, not the issue's own —
  // rendered as Jira's "S" so an inferred number is visibly inferred (§5).
  inferred: boolean;
}

export interface WorkloadGridRowDto {
  userId: string;
  name: string;
  avatarUrl: string | null;
  overdue: WorkloadGridCellDto;
  weeks: WorkloadGridCellDto[];
  // Effort spreading past the last week column. Our horizon is fixed where
  // ClickUp's and Asana's scroll, so this is what keeps the totals honest.
  later: WorkloadGridCellDto;
  // No dates anywhere, so no week to sit in. Deliberately not a percentage:
  // there is no time period to compare it against.
  unscheduledMinutes: number;
  totalMinutes: number;
}

export interface WorkloadGridDto {
  weeks: WorkloadWeekDto[];
  rows: WorkloadGridRowDto[];
  // Both columns are shown only when they carry something (ADR-0035 §3).
  hasOverdue: boolean;
  hasLater: boolean;
  hasInferred: boolean;
  weeklyCapacityMinutes: number;
}

// Open work nobody is assigned (BR-19): in no row, so stated on its own.
// `projectIds` are the projects it was counted in — what the link must carry.
export interface WorkloadUnassignedDto {
  openIssues: number;
  projectIds: string[];
  // The one sprint it sits in under the Active sprints filter, else null.
  sprintId: string | null;
}

export interface WorkloadDto {
  teams: WorkloadTeamDto[];
  ledProjects: WorkloadLedProjectDto[];
  // At most one of these is set: the scope the figures are for.
  selectedTeamId: string | null;
  selectedProjectId: string | null;
  sprint: WorkloadSprintFilter | null;
  // Under the filter, the one sprint the counted unestimated work sits in, if
  // exactly one — so "View unestimated" opens what the banner counts (BR-18).
  unestimatedSprintId: string | null;
  unassigned: WorkloadUnassignedDto;
  rows: WorkloadRowDto[];
  grid: WorkloadGridDto;
  // Most remaining effort first (BR-16).
  projects: WorkloadProjectDto[];
  totals: WorkloadTotalsDto;
  workingWeek: WorkingWeekDto;
}

// One row of the person drill-in (BR-11).
export interface WorkloadIssueDto {
  id: string;
  key: string;
  title: string;
  type: string;
  status: IssueStatusDto;
  priority: IssuePriorityDto;
  projectId: string;
  projectKey: string;
  projectName: string;
  estimateMinutes: number | null;
  loggedMinutes: number;
  remainingMinutes: number;
  dueDate: string | null;
}

// One grid cell's issues (BR-22). `minutes` on a row is that cell's share of
// the issue's remaining effort, from the grid's own allocation, so the rows
// of every page together sum to the cell.
export interface WorkloadCellIssueDto {
  id: string;
  key: string;
  title: string;
  status: IssueStatusDto;
  projectId: string;
  projectKey: string;
  projectName: string;
  minutes: number;
  // Placed from sprint dates, not the issue's own (BR-15).
  inferred: boolean;
  dueDate: string | null;
}

// A Total-row figure spans the grid's people (BR-23), so each row says whose.
export interface WorkloadColumnIssueDto extends WorkloadCellIssueDto {
  assigneeId: string;
  assigneeName: string;
}

/** A week column's Monday as YYYY-MM-DD, one of the named columns, or the Total column. */
export type WorkloadCellWeek = "overdue" | "later" | "unscheduled" | "total" | (string & {});

export interface WorkloadColumnIssuesDto {
  week: WorkloadCellWeek;
  // The column's header: "Dec 28–Jan 1", "Overdue", "Later", "Unscheduled", "Total".
  label: string;
  // The whole cell's minutes, equal to the grid's, on every page.
  minutes: number;
  // Issues with effort in the cell, on every page; `issues` is one page (WL-13).
  issueCount: number;
  issues: WorkloadColumnIssueDto[];
  // The next page's cursor; null on the last page.
  nextCursor: string | null;
}

export interface WorkloadCellIssuesDto extends Omit<WorkloadColumnIssuesDto, "issues"> {
  userId: string;
  issues: WorkloadCellIssueDto[];
}

// One person's own queue (Home's Workload panel, 02_home.md BR-17). Same
// definitions as a row of the team view; no colleague is ever in it.
export interface PersonalWorkloadDto {
  openIssues: number;
  unestimated: number;
  remainingMinutes: number;
  weeksOfWork: number;
  status: WorkloadStatus;
  workingWeek: WorkingWeekDto;
  /** More open issues than the read covers; the totals are a floor. */
  truncated: boolean;
  /** The caller may open the Workload page (manages a team, leads a project, or admin). */
  canViewTeam: boolean;
}
