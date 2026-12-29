import type { IssueListItemDto } from "@/features/issues/types/issue.types";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";

// The Backlog is a view over issues (ADR-0013): the project's unscheduled
// issues (`sprintId = null`), ordered by the single shared `rank` (ADR-0009),
// independent of status. Reuses the shared issue card DTO — no bespoke shape.
export interface BacklogDto {
  // One keyset-paginated page, already ordered by `rank`.
  items: IssueListItemDto[];
  // Cursor for the next page (null = last page). Backlogs grow large, so the
  // list is always bounded (Performance doc, standard #1).
  nextCursor: string | null;
  // Whether the viewer may drag to reorder (MEMBER/LEAD). VIEWER is read-only.
  canWrite: boolean;
  // Total matching the active filter, across all pages. The list is keyset-
  // paginated, so the page length alone cannot answer "how many matched?".
  total: number;
  // The filter the server actually applied, echoed back (same contract as the
  // Board's `appliedFilter`).
  appliedFilter: IssueFilter;
  // Present only when grouped by epic (BR-11); `items` is then empty.
  groups: BacklogEpicGroupDto[] | null;
  // Grouped only (PERF-31): epic groups come a page at a time. The cursor for
  // the next page (null = no more), and how many epic groups follow this page.
  epicCursor: string | null;
  moreEpics: number;
}

export const BACKLOG_GROUPS = ["NONE", "EPIC"] as const;

// Epic groups per page (PERF-31): more than most projects have, so for them
// the grouped backlog is every epic at once, as it always was.
export const BACKLOG_EPIC_GROUPS_PAGE = 50;
export type BacklogGroupDto = (typeof BACKLOG_GROUPS)[number];

// One epic group of the backlog (BR-11, ADR-0065): a true count under the
// filter, and its first page when it opens with the page.
export interface BacklogEpicGroupDto {
  // null = No epic.
  epicId: string | null;
  epicKey: string | null;
  title: string;
  count: number;
  // null when the group starts closed; read on open.
  items: IssueListItemDto[] | null;
  nextCursor: string | null;
}
