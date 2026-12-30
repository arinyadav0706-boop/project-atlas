import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";
import type { IssueLinkDto } from "@/features/dependencies/types/dependency.types";

// DTOs returned to the client — never the raw Prisma model.

/** BR-9 — beyond this a "breakdown" is a project, and the parent page stops
 *  being readable. */
export const MAX_SUBTASKS_PER_PARENT = 50;

/** How many of an epic's children its page and drawer list (04_issues BR-15);
 *  the rest are counted and reached through "View all" (PERF-17). */
export const EPIC_CHILDREN_SHOWN = 5;

export type IssueTypeDto = "EPIC" | "STORY" | "TASK" | "BUG" | "SUBTASK";

/**
 * The types an issue can be created as directly.
 *
 * `SUBTASK` is absent on purpose (ADR-0045): a subtask cannot exist without a
 * parent, so it is created from one, never from a blank form.
 */
export const STANDALONE_ISSUE_TYPES = ["EPIC", "STORY", "TASK", "BUG"] as const;

/** Types that may parent a subtask (ADR-0045 §3). Never EPIC, never SUBTASK. */
export const SUBTASK_PARENT_TYPES = ["STORY", "TASK", "BUG"] as const;

export const isSubtask = (type: IssueTypeDto): boolean => type === "SUBTASK";
export type IssueStatusDto = "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE";
export type IssuePriorityDto =
  | "LOWEST"
  | "LOW"
  | "MEDIUM"
  | "HIGH"
  | "HIGHEST";

export interface IssueAssigneeDto {
  id: string;
  name: string;
  avatarUrl: string | null;
}

// Lean shape for the list view.
export interface IssueListItemDto {
  id: string;
  // The owning project — needed to link an issue from cross-project surfaces
  // (Home). Within-project views already know it but carrying it is harmless.
  projectId: string;
  key: string;
  type: IssueTypeDto;
  title: string;
  /** The CATEGORY (30_workflow BR-2) — what card colouring and filters use. */
  status: IssueStatusDto;
  /**
   * The project-defined status, for anything that shows its name.
   *
   * Optional for the same reason the classification chips are: Home and the
   * cross-project widgets use a deliberately lean select and would pay two
   * joins per row for a name they never render. Surfaces that have it show the
   * team's own word; the rest fall back to the category label.
   */
  workflowStatus?: WorkflowStatusDto;
  priority: IssuePriorityDto;
  assignee: IssueAssigneeDto | null;
  storyPoints: number | null;
  updatedAt: string;
  /** On every issue card (04_issues BR-9) and on Home's lists. */
  dueDate?: string | null;
  /**
   * Whether `dueDate` is in the past, decided by the service against a single
   * request-time clock. The UI must not work this out itself: reading the clock
   * during render is impure, and two rows rendered a tick apart could disagree
   * about the same instant.
   */
  dueOverdue?: boolean;
  /** `YYYY-MM-DD`; the list's optional Start column (04_issues BR-20). */
  startDate?: string | null;
  /**
   * When the issue last entered Done (BR-17), an instant; null while open.
   * The day it shows as is the organization's (`resolvedDay`).
   */
  resolvedAt?: string | null;
  /**
   * The owning project's name — Home's My work Project column. Optional like
   * the date: only the cross-project surfaces need it, and inside a project
   * every row would repeat the page title.
   */
  projectName?: string;
  // Optimistic-concurrency token (ADR-0011). The client sends this back on a
  // reorder; a stale value is rejected instead of silently overwriting.
  version: number;
  // Classification chips (ADR-0018). Optional so list mappers that don't need
  // them (Home, list, backlog) stay untouched; the Board populates them.
  labels?: { id: string; name: string; color: string }[];
  components?: { id: string; name: string }[];
  // Parent epic for card badges + backlog grouping (ADR-0026). Optional —
  // populated by the Board/Backlog/Sprint mappers; others leave it undefined.
  epicKey?: string;
  epicTitle?: string;
  epicId?: string | null;
  /**
   * The parent's key, on a subtask only (ADR-0045 §6).
   *
   * Populated by the surfaces that show subtasks alongside standalone issues —
   * the board and the cross-project list. Without it a board of subtasks is a
   * list of orphan sentences ("Write the tests" — for what?).
   */
  parentKey?: string;
  parentId?: string | null;
  /** Present when the issue has subtasks. */
  subtaskProgress?: { done: number; total: number };
  /** Present when the issue has checklist items (41_checklists BR-12). */
  checklistProgress?: { done: number; total: number };
  /**
   * How many unfinished issues are blocking this one (ADR-0046 §7).
   *
   * A count rather than a boolean because "waiting on 3 things" and "waiting on
   * 1" are different situations to a person triaging a board. Zero on surfaces
   * that don't ask for it.
   */
  blockedBy?: number;
}

// Parent-epic summary shown on a child's detail (ADR-0026).
export interface EpicSummaryDto {
  id: string;
  key: string;
  title: string;
}

// GET /projects/{id}/epics (PERF-30). The limits live here, not in the zod
// schema, so the pickers read them without loading zod (PERF-26).
export const EPIC_PAGE_SIZE = 50;
export const EPIC_PAGE_MAX = 100;
export const EPIC_QUERY_MAX = 100;
/** Ids a caller can ask to have named: a filter or a field holds one. */
export const EPIC_SELECTED_MAX = 20;

/**
 * One page of a project's epics, newest first. `hasMore` says the page was
 * cut at its size, so a picker searches the server instead of its list.
 * The asked-for `ids` that are epics of the project and not on the page
 * follow it, so a chosen epic is always named.
 */
export interface EpicListDto {
  epics: EpicSummaryDto[];
  hasMore: boolean;
}

// A child issue shown on an epic's detail (ADR-0026).
export interface IssueChildDto {
  id: string;
  key: string;
  title: string;
  type: IssueTypeDto;
  status: IssueStatusDto;
  /** The project's own status, for the pill (audit I-10); the category counts done. */
  workflowStatus: { name: string; color: string };
}

/** The parent breadcrumb on a subtask's detail (ADR-0045 §3). */
export interface IssueParentDto {
  id: string;
  key: string;
  title: string;
  type: IssueTypeDto;
  status: IssueStatusDto;
}

/** One subtask row under its parent. Richer than `IssueChildDto` — a subtask
 *  is worked from the parent's page, so it needs its assignee and version. */
export interface SubtaskDto {
  id: string;
  key: string;
  title: string;
  /** The CATEGORY, for the roll-up and the done checks. */
  status: IssueStatusDto;
  /** The project-defined status a human reads and picks from. */
  workflowStatus: WorkflowStatusDto;
  priority: IssuePriorityDto;
  assignee: IssueAssigneeDto | null;
  estimateMinutes: number | null;
  version: number;
}

/**
 * What a parent's subtasks add up to (BR-11).
 *
 * Counts and minutes only — never story points. Splitting a 5-point story into
 * a 3 and a 2 would make velocity say 10, so a subtask cannot carry points at
 * all (ADR-0045 §7).
 */
export interface SubtaskProgressDto {
  total: number;
  done: number;
  /** Parent + subtasks, in minutes. Null when nothing in the tree is estimated. */
  estimateMinutes: number | null;
  /** Σ live work logs on the parent + subtasks. Null when there are no subtasks. */
  loggedMinutes: number | null;
  /**
   * `estimateMinutes − loggedMinutes`; negative is an overrun (19_time_tracking
   * BR-6). Null when either side is null.
   */
  remainingMinutes: number | null;
}

export interface SubtaskListDto {
  items: SubtaskDto[];
  progress: SubtaskProgressDto;
}

// Per-status totals for the filter chips (ALL = sum). Always present so the
// UI never guesses counts from a partial, paginated list.
export type IssueStatusCounts = Record<IssueStatusDto, number> & { ALL: number };

// One page of issues plus the cursor for the next page (null = last page).
export interface IssueListPageDto {
  items: IssueListItemDto[];
  nextCursor: string | null;
  counts: IssueStatusCounts;
  /** Per workflow status id, under the filter without `statusId` but with `status`/`openOnly` (04_issues BR-10). */
  statusCounts: Record<string, number>;
}

/** One status group on the project Issues page: its total and first page. */
export interface IssueGroupDto {
  statusId: string;
  total: number;
  items: IssueListItemDto[];
  nextCursor: string | null;
}

export interface IssueGroupsDto {
  /** The project's workflow, in order — every group, shown or not. */
  statuses: WorkflowStatusDto[];
  groups: IssueGroupDto[];
  counts: IssueStatusCounts;
}

/**
 * One assignee or priority group on the project Issues page (04_issues BR-19):
 * its total under the filter and its first page.
 */
export interface IssueKeyedGroupDto {
  /** The assignee's user id (`null` is Unassigned), or the priority. */
  key: string | null;
  total: number;
  items: IssueListItemDto[];
  nextCursor: string | null;
}

export interface IssueKeyedGroupsDto {
  by: "assignee" | "priority";
  statuses: WorkflowStatusDto[];
  groups: IssueKeyedGroupDto[];
  counts: IssueStatusCounts;
  /** Groups after these that were counted but not read: "Show more groups" reads them (FILT-14). */
  more: number;
  /** Every group's issues, read or not: the list's count. */
  total: number;
}

// Full shape for the detail view.
export interface IssueSprintDto {
  id: string;
  name: string;
  status: "PLANNED" | "ACTIVE" | "COMPLETED";
}

export interface IssueDetailDto extends IssueListItemDto {
  description: string | null;
  reporter: IssueAssigneeDto | null;
  epicId: string | null;
  // Hierarchy (ADR-0026): the parent epic (for a child) and the child issues
  // (for an epic). `epic` is null when the issue has no parent; `children` is
  // empty for non-epics (and populated only on the detail GET). It holds the
  // first EPIC_CHILDREN_SHOWN by rank; the counts cover them all (PERF-17).
  epic: EpicSummaryDto | null;
  children: IssueChildDto[];
  childCount: number;
  childDoneCount: number;
  // Subtasks (ADR-0045). `parent` is set only on a subtask; `subtasks` is
  // populated only for a type that may parent one, and both come back on the
  // detail GET so the page needs no second round-trip.
  parentId: string | null;
  parent: IssueParentDto | null;
  subtasks: SubtaskDto[];
  subtaskProgress: SubtaskProgressDto;
  /** This type may parent a subtask — drives whether the panel is offered. */
  canHaveSubtasks: boolean;
  // Dependencies (ADR-0046), on the detail GET so the panel needs no second
  // round-trip. `openBlockerKeys` is what the "mark done anyway?" confirm
  // names and what the blocked badge counts.
  links: IssueLinkDto[];
  openBlockerKeys: string[];
  dueDate: string | null;
  /** Day only (`YYYY-MM-DD`), as the timeline writes it (BR-15). */
  startDate: string | null;
  /** Null for the Backlog (BR-15). */
  sprint: IssueSprintDto | null;
  createdAt: string;
  // The viewer's permissions on this issue, resolved server-side so the UI
  // never guesses.
  canEdit: boolean;
  canDelete: boolean;
  /** LEAD of the project, or an org admin (04_issues BR-16). */
  canChangeReporter: boolean;
  /** The project-defined status this issue is on (30_workflow BR-1). */
  workflowStatus: WorkflowStatusDto;
  /**
   * Where it may go from here, current status included.
   *
   * The project's own statuses, narrowed by its transition rules when it has
   * opted into them (BR-10). Unrestricted by default, so this is usually every
   * status the project has — which is what ClickUp, Asana and Jira's default
   * workflow all offer.
   */
  allowedStatuses: WorkflowStatusDto[];
}

/** Where an issue sits in the list it was opened from (04_issues BR-14). */
export interface IssueNeighboursDto {
  /** 1-based; null when the issue isn't in that list. */
  position: number | null;
  total: number;
  previousId: string | null;
  nextId: string | null;
}

/** GET /issues/{issueId}/watchers (ADR-0063). */
export interface IssueWatchersDto {
  /** Whether the caller watches the issue. */
  watching: boolean;
  count: number;
  /** Active watchers, the caller first, then by name. */
  watchers: { userId: string; name: string; avatarUrl: string | null }[];
}
