import type { HomePanelId, HomeRowId } from "@/features/home/lib/home-layout";
import type { IssueListItemDto, IssueTypeDto } from "@/features/issues/types/issue.types";
import type { TimesheetApprovalQueueDto } from "@/features/timesheets/types/timesheet.types";
import type { HomePeriod } from "@/features/home/lib/home-period";
import type { WorkloadStatus, WorkloadTeamDto } from "@/features/workload/types/workload.types";

// DTOs for the Home landing page (ADR-0067, docs/02_Modules/02_home.md). Home
// has a CLOSED set of twelve panels; future modules feed these, never adding new
// ones. Panels whose data does not exist yet are absent, not faked (BR-12).

// Service-layer mirrors of the Prisma enums, so services/callers never import
// @prisma/client (Feature Architecture §2 — Prisma stays in *.repository.ts).
// Structurally identical to the enums, so they pass straight through to the repo.
export type RecentEntityTypeDto = "ISSUE" | "PROJECT";
export type FavoriteEntityTypeDto = "PROJECT";
export type InteractionTypeDto =
  | "VIEWED"
  | "ASSIGNED"
  | "MENTIONED"
  | "COMMENTED"
  | "TRANSITIONED"
  | "EDITED";

// Uniform shape for the "Needs your attention" stream, regardless of which
// AttentionSource produced the item. New kinds are added as modules ship.
export type AttentionKind =
  | "ASSIGNED" // newly assigned to me
  | "UPDATED" // an issue I own changed since I last looked
  | "MENTION" // I was @mentioned in a comment (BR-21)
  | "BLOCKED" // a new open blocker on my open issue (BR-21)
  | "OVERDUE" // my open issue is past its due date (BR-21)
  | "REVIEW_REQUEST" // reserved: review requests are not stored
  | "APPROVAL"; // reserved: approvals have their own panel (BR-25)

export interface AttentionItemDto {
  // Stable, source-namespaced id (e.g. "updated:<issueId>") for React keys.
  id: string;
  kind: AttentionKind;
  title: string;
  href: string;
  actorId: string | null;
  occurredAt: string; // ISO
  /** The second line Stitch draws under the title (who, why). */
  detail: string | null;
  /** "12m", "3h", "1d" — computed on the server so rendering never reads the clock (HOME-14). */
  occurredAgo: string;
}

/**
 * A capped Home list, with the cap made visible.
 *
 * Every Home section shows the top N of something. The count in each panel
 * header used to be `items.length`, so somebody with forty open issues was
 * told they had ten — a floor presented as a fact, which is the same defect the
 * board had when it counted 137 above a list of 100. `truncated` is what turns
 * "10" into "10+".
 *
 * Not pagination: a launchpad's job is to show the top of a list and hand you
 * to the page that has all of it. The fix is an honest number and a link that
 * actually lands on the same question.
 */
export interface HomeList<T> {
  items: T[];
  /** There is at least one more beyond the cap. */
  truncated: boolean;
}

/**
 * A My work tab (BR-8, BR-13): the top of the list plus its real size, counted
 * rather than read off the capped list, so "151 open" means 151.
 */
export interface HomeWorkList extends HomeList<IssueListItemDto> {
  total: number;
  /** Of `total`, due this Monday to Sunday (12_Metrics "Due this week"). */
  dueThisWeek: number;
}

/** BR-15. `doneCount ÷ issueCount` is the card's progress; zero issues is 0%. */
export interface HomeProjectStatsDto {
  issueCount: number;
  doneCount: number;
  activeSprints: number;
  memberCount: number;
}

// Lean project shape for the Home navigation strip (not the catalog).
export interface HomeProjectDto {
  id: string;
  key: string;
  name: string;
  /** Shown as the tile's second line; null renders a neutral placeholder. */
  description: string | null;
  starred: boolean;
  stats: HomeProjectStatsDto;
}

/** BR-13: which list the My Work panel shows, from the `work` URL parameter. */
export type HomeWorkTab = "assigned" | "reported" | "mentioned";

/** BR-14: which events Recent activity shows, from the `activity` URL parameter. */
export type HomeActivityTab = "all" | "comments" | "status" | "assignments";

export interface ActivityPersonDto {
  id: string;
  name: string;
  avatarUrl: string | null;
}

interface ActivityBase {
  /** Source-namespaced ("comment:<id>", "audit:<id>") for React keys. */
  id: string;
  occurredAt: string; // ISO
  /** "3h ago", decided by the service against one request clock. */
  occurredAgo: string;
  /** Null when no person did it — a rule's comment, or an actor since removed. */
  actor: ActivityPersonDto | null;
  issue: { id: string; key: string; title: string; projectId: string };
  href: string;
}

// One event in Recent activity (BR-14). A union rather than one bag of
// optional fields, so a status row can never render without its status.
export type ActivityItemDto =
  | (ActivityBase & { kind: "COMMENT"; excerpt: string })
  | (ActivityBase & { kind: "STATUS"; status: string })
  | (ActivityBase & { kind: "ASSIGNMENT"; assignee: ActivityPersonDto | null; toMe: boolean });

/** BR-16. `date` is a calendar day the reader acts on, ISO. */
export interface UpcomingItemDto {
  id: string;
  kind: "DUE" | "SPRINT_START" | "SPRINT_END";
  date: string;
  title: string;
  /** Issue key or project name — what the date belongs to. */
  context: string;
  href: string;
  /** DUE items only: the issue, for "Add to My Day" (40_my_day UI). */
  issueId?: string;
}

/**
 * The Summary row (BR-10, BR-18): counts over the caller's assigned issues in
 * their member projects. Due and Completed follow the period. Completed is the
 * only card with history (the audit log), so it is the only one compared.
 */
export interface HomeSummaryDto {
  open: number;
  /** Member projects holding my open issues. */
  projects: number;
  /** Open, due within the period's window. Overdue is its own figure, never inside it. */
  due: number;
  overdue: number;
  inProgress: number;
  inReview: number;
  /** Open, with an open BLOCKS link pointing at it (ADR-0046 §3). */
  blocked: number;
  /** Resolved (`resolvedAt`) on one of the window's days, on the organization's clock (12_Metrics §12). */
  completed: number;
  /** The same count over the window before. */
  completedBefore: number;
  /** The days `completed` covers, both included: the card's list filter (BR-10). */
  completedFrom: string;
  completedTo: string;
  /** Completions per organization day across the window, oldest first. */
  completedByDay: number[];
}

/** My sprint and its burn-up (BR-19). */
export interface HomeSprintDto {
  id: string;
  name: string;
  projectId: string;
  /** Today's 1-based position in `points`; 0 before the start. */
  day: number;
  /** Length of `points`: the planned days, plus the overdue days to today. */
  days: number;
  /** Start to planned end, inclusive: the ideal line's length. */
  plannedDays: number;
  /** Whole days past the planned end; the sprint is still active (12_Metrics §6). 0 while it runs. */
  overdueDays: number;
  unit: "points" | "issues";
  /** Where the ideal ends: the committed scope, as on the Reports burndown (RP-10). */
  committed: number;
  /** Scope today (the last drawn day): committed plus added minus removed. */
  scope: number;
  completed: number;
  unsized: number;
  untrackedDone: number;
  /** Per day: scope and completed at the day's end on the org's clock; null after today. */
  points: { day: string; scope: number | null; completed: number | null }[];
  /**
   * The previous completed sprint, by day number: each drawn day's scope and
   * completed, compared as a share of that day's scope (BR-19).
   */
  previous: { name: string; scope: number; scopes: number[]; completed: number[] } | null;
  completedByType: { type: IssueTypeDto; value: number }[];
}

/** My timesheet's current period (BR-20). */
export interface HomeWeekDto {
  periodStart: string;
  periodEnd: string;
  status: "DRAFT" | "SUBMITTED" | "RETURNED" | "APPROVED";
  dueAt: string;
  version: number;
  canSubmit: boolean;
  /** One expected-time definition (36 BR-8, audit A-6): the week's, and to date. */
  expectedMinutes: number;
  expectedToDateMinutes: number;
  /** Today in the timesheet's time zone, not the server's (audit A-7). */
  today: string;
  /** A full working day: the bars' scale. */
  workingMinutesPerDay: number;
  billableMinutes: number;
  nonBillableMinutes: number;
  days: { date: string; minutes: number }[];
}

export interface HomeStatusMixDto {
  todo: number;
  inProgress: number;
  inReview: number;
  blocked: number;
}

/** Team managers and MANAGE_TEAMS admins only (BR-22, BR-23). */
export interface HomeCompletedByAssigneeDto {
  unit: "points" | "issues";
  /** The whole sprint's completed work. */
  total: number;
  people: { userId: string; name: string; avatarUrl: string | null; value: number; isMe: boolean }[];
}

/** Team managers only (BR-22, BR-24). */
export interface HomeTeamTimesheetsDto {
  loggedMinutes: number;
  expectedMinutes: number;
  /** People beyond those listed. */
  more: number;
  people: { userId: string; name: string; avatarUrl: string | null; loggedMinutes: number; expectedMinutes: number }[];
}

/** One named person in a Team load band: a row of the Workload page, cut down. */
export interface HomeTeamLoadPersonDto {
  userId: string;
  name: string;
  status: WorkloadStatus;
  weeksOfWork: number;
  openIssues: number;
}

/** How many people are in a band, and the first few of them in the Workload page's order. */
export interface HomeTeamLoadBandDto {
  count: number;
  people: HomeTeamLoadPersonDto[];
}

/**
 * Team load (BR-28, ADR-0100): Workload's default team, mapped from
 * `WorkloadService.getWorkload` with no arithmetic of its own. Built only for
 * the people who may see a team on Workload (BR-22).
 */
export interface HomeTeamLoadDto {
  /** Null when no team is in scope (an org admin in an organization without teams). */
  team: WorkloadTeamDto | null;
  /** Teams the viewer may open on Workload. */
  teamCount: number;
  /** Rows on the Workload page for this team. */
  people: number;
  overloaded: HomeTeamLoadBandDto;
  balanced: HomeTeamLoadBandDto;
  /** Idle people first, then light ones (21_workload BR-21). */
  hasRoom: HomeTeamLoadBandDto;
  /** Of `hasRoom.count`, those with no open work. */
  idle: number;
  openIssues: number;
  /** Open issues with no estimate: in no band's effort (21_workload BR-4). */
  unestimated: number;
  /** "8h × 5 days = 40h week": the basis of the bands. */
  workingWeek: string;
}

// One composed payload for the whole page (v4.0, ADR-0067). Team fields are
// absent, not empty, for anyone the service did not build them for (BR-22).
export interface HomeDto {
  period: HomePeriod;
  summary: HomeSummaryDto;
  sprint: HomeSprintDto | null;
  myWeek: HomeWeekDto | null;
  myWork: HomeWorkList;
  attention: HomeList<AttentionItemDto>;
  statusMix: HomeStatusMixDto;
  completedByAssignee?: HomeCompletedByAssigneeDto;
  teamTimesheets?: HomeTeamTimesheetsDto;
  teamLoad?: HomeTeamLoadDto;
  approvals: TimesheetApprovalQueueDto | null;
  activity: HomeList<ActivityItemDto>;
  upcoming: UpcomingItemDto[];
  starredProjects: HomeProjectDto[];
  recentProjects: HomeProjectDto[];
}

/** My Home layout (ADR-0068, BR-26); the default when `customized` is false. */
export interface HomeLayoutDto {
  rows: HomeRowId[];
  hidden: HomePanelId[];
  customized: boolean;
}
