import type {
  IssueListItemDto,
  IssueStatusCounts,
  } from "@/features/issues/types/issue.types";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type { ProjectIssueSortDto } from "@/features/issues/types/issue-sort.types";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";

// The Board is a project-level view; scope is a composable, extensible filter
// layered on top — never a separate board (ADR-0008).
//
// The shape itself now lives in `features/issues` as `IssueFilter`, because the
// Board was its first consumer but is not its owner: Backlog reads the same
// type and the same `where` builder. `BoardFilter` stays as the Board's name
// for it so existing call sites and docs keep reading naturally.
export type BoardFilter = IssueFilter;

// One status column, its cards already ordered by `rank` (ADR-0009).
//
// A column IS a project status now (30_workflow BR-1), not one of four fixed
// values: a team can have "Triage", "Blocked" and "In QA" and the board has to
// draw them. `category` rides along because the card colouring, the
// done-confirmation and the reports all reason about the category, not the name.
export interface BoardColumnDto {
  status: WorkflowStatusDto;
  items: IssueListItemDto[];
  /** Live total in this column under the active filter. */
  count: number;
  /**
   * Keyset cursor for the next page of THIS column, or null when the loaded
   * cards are all of them.
   *
   * Per column, not per board: columns fill at wildly different rates — a Done
   * column holding a year of work sits beside a Blocked column holding two —
   * and one board-wide cursor would make the short columns wait for the long
   * one (UX-5).
   */
  nextCursor: string | null;
}

/**
 * The orders a board column can be read in (05_board BR-10, ADR-0064): the
 * Issues page's sorts that make sense on a board, under the same names.
 * Under anything but RANK a card can change column but not its place in one.
 */
export const BOARD_SORTS = [
  "RANK",
  "PRIORITY_DESC",
  "DUE_DATE_ASC",
  "CREATED_DESC",
  "UPDATED_DESC",
] as const satisfies readonly ProjectIssueSortDto[];
export type BoardSortDto = (typeof BOARD_SORTS)[number];

/** Swimlanes (05_board BR-11). NONE is the plain board. */
export const BOARD_GROUPS = ["NONE", "ASSIGNEE", "EPIC", "PRIORITY"] as const;
export type BoardGroupDto = (typeof BOARD_GROUPS)[number];

/** The lane key for "Unassigned" and "No epic". */
export const NO_VALUE_LANE = "none";

export interface BoardViewDto {
  sort: BoardSortDto;
  group: BoardGroupDto;
}

/** One swimlane: a value of the grouped field, with the project's columns. */
export interface BoardLaneDto {
  /** A user id, an epic id, a priority, or `none`. */
  key: string;
  /** A person's name, an epic's title, "Highest", "Unassigned", "No epic". */
  label: string;
  avatarUrl: string | null;
  /** The epic's key, for an epic lane. */
  issueKey: string | null;
  count: number;
  /** Cards per status id in this lane. */
  counts: Record<string, number>;
  /** The first lanes arrive with their cards; null means read the lane when opened. */
  columns: BoardColumnDto[] | null;
}

export interface BoardDto {
  // The project's statuses, in the order the team put them in.
  columns: BoardColumnDto[];
  // Per-status totals under the active filter (ALL = sum), so counts stay
  // accurate even though each column is capped.
  counts: IssueStatusCounts;
  // The filter the server actually applied, echoed for the client to render.
  appliedFilter: BoardFilter;
  // Whether the viewer may drag (MEMBER/LEAD). VIEWER sees a read-only board.
  canWrite: boolean;
  sort: BoardSortDto;
  group: BoardGroupDto;
  /**
   * From a status id to the status ids a card there may move to (BR-12), or
   * null when the project doesn't enforce its transitions and every move is
   * allowed. Drives the "Can't move" hint; the server still checks each move.
   */
  allowedMoves: Record<string, string[]> | null;
  /** Swimlanes when grouped; the columns' items are then empty. */
  lanes: BoardLaneDto[] | null;
  /** How many lanes there are before the cap (BOARD-1). */
  lanesTotal: number;
}
