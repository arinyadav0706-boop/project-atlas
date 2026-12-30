import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";
import type { IssueSortDto } from "@/features/issues/types/issue-sort.types";

// DTOs for saved views and the cross-project issue list (ADR-0040,
// docs/02_Modules/22_saved_views.md). Never the raw Prisma model.

export type SavedViewVisibilityDto = "PRIVATE" | "SHARED";

export type SavedViewSortDto = IssueSortDto;

export const DEFAULT_SORT: SavedViewSortDto = "UPDATED_DESC";

/**
 * How the workspace groups its rows (ADR-0099), the project Issues page's
 * assignee and priority groups. Null is the flat list.
 */
export const SAVED_VIEW_GROUPS = ["assignee", "priority"] as const;

export const MAX_VIEW_NAME_LENGTH = 80;
export type SavedViewGroupDto = (typeof SAVED_VIEW_GROUPS)[number];

/** The group-page key for Unassigned: a user id is a cuid, so it can't clash. */
export const UNASSIGNED_GROUP_KEY = "none";

/**
 * What a filter's ids are called, for its chips (audit I-19). An id missing
 * here is one the viewer can't see or that no longer exists.
 */
export interface FilterNamesDto {
  sprints: Record<string, string>;
  teams: Record<string, string>;
  /** Epics and parents: "KEY Title". */
  issues: Record<string, string>;
  labels: Record<string, string>;
  components: Record<string, string>;
  /**
   * Assignee, reporter and mentioned people: any active member, as the
   * directory names them to everyone (ADR-0101 §1), so a report link's
   * person outside the picker's own list is still named (FILT-20).
   */
  people: Record<string, string>;
}

// GET /saved-views (FILT-29, BR-16a). Here, not in the zod schema, so the
// workspace reads them without loading zod (PERF-26).
export const SAVED_VIEW_PAGE_SIZE = 50;
export const SAVED_VIEW_PAGE_MAX = 100;
/** Ids GET /saved-views names past its page (FILT-32). */
export const SAVED_VIEW_IDS_MAX = 20;

export interface SavedViewDto {
  id: string;
  name: string;
  filter: IssueFilter;
  sort: SavedViewSortDto;
  /** Its grouping, or null for the flat list (ADR-0099). */
  group: SavedViewGroupDto | null;
  visibility: SavedViewVisibilityDto;
  /** Whose it is — shown on shared views so a reader knows who to ask. */
  owner: { id: string; name: string; avatarUrl: string | null };
  /** The caller's own, or they are an org admin (BR-5). Drives the UI. */
  canEdit: boolean;
  /**
   * The stored filter failed to parse and was replaced with an empty one
   * (BR-8). The view still opens; it says so instead of 500ing.
   */
  filterCorrupt: boolean;
}

/** A cross-project row: the project is the one thing a scoped list never needs. */
export interface CrossProjectIssueDto extends IssueListItemDto {
  projectKey: string;
  projectName: string;
  /** For an issue's age — a dashboard list card shows it (ADR-0072 §2). */
  createdAt: string;
  /**
   * The caller may read this row but not edit it: not a LEAD or MEMBER of its
   * project (ADR-0098 §4). Set by the workspace's list; the server refuses the
   * write either way.
   */
  readOnly?: true;
}

/**
 * Page size, here rather than in the repository because the pagination control
 * is a client component and importing a `*.repository.ts` into one would drag
 * Prisma into the browser bundle (Feature Architecture §4). The repository and
 * the service both read these from here, so there is still one definition.
 */
export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;

/**
 * The ceiling on the result count (BR-9a).
 *
 * A count is bounded work or it is a liability: `COUNT(*)` over an unbounded
 * filtered set is fine at 7,300 issues and is a sequential scan at 5,000,000.
 * Past this many matches the exact number stops being information anybody acts
 * on — nobody pages to 200,001 — so the query stops counting and the UI says
 * "10,000+". Jira and GitHub both cap for the same reason.
 */
export const COUNT_CAP = 10_000;

export interface IssueQueryResultDto {
  items: CrossProjectIssueDto[];
  /** Keyset cursor for the next page, or null at the end (BR-9). */
  nextCursor: string | null;
  /**
   * How many issues match the filter — the denominator in "1–50 of 7,300".
   *
   * Capped at `COUNT_CAP`: when `totalCountCapped` is true this is the cap and
   * the real number is higher, so the UI must render "10,000+" and must not
   * compute a page count from it. Retrieval is still keyset — this is a
   * denominator, not a new way to fetch rows.
   */
  totalCount: number;
  /** True when the match count reached `COUNT_CAP` and counting stopped. */
  totalCountCapped: boolean;
  /**
   * How many projects the query actually read, after the membership
   * intersection. Surfaced so "0 results" can distinguish "nothing matches"
   * from "you are not in any of this view's projects" (BR-3).
   */
  projectsInScope: number;
  /**
   * How many of those projects hold at least one match ("· 5 projects").
   * `null` when more than `COUNT_CAP` issues match: the per-project count is
   * not read then, and the UI says "up to `projectsInScope` projects" (PERF-28).
   */
  projectsMatched: number | null;
}

/** One assignee or priority group across projects (ADR-0099): its total and first page. */
export interface CrossProjectGroupDto {
  /** The assignee's user id (`null` is Unassigned), or the priority. */
  key: string | null;
  total: number;
  items: CrossProjectIssueDto[];
  nextCursor: string | null;
}

/**
 * The workspace grouped (ADR-0099). The totals are the flat list's (BR-9a),
 * so the count line reads the same grouped or not; each group's own total is
 * exact however many match (FILT-23).
 */
export interface IssueGroupedQueryResultDto {
  by: SavedViewGroupDto;
  groups: CrossProjectGroupDto[];
  /** Groups after these that were counted but not read: "Show more groups" reads them (FILT-14). */
  more: number;
  totalCount: number;
  totalCountCapped: boolean;
  projectsInScope: number;
  /** As on the flat list: `null` past `COUNT_CAP` matches (PERF-28). */
  projectsMatched: number | null;
}

/** A further page of one group, read over the same scope as its count. */
export interface IssueGroupPageDto {
  items: CrossProjectIssueDto[];
  nextCursor: string | null;
}

/** A page of the views the caller may open, by name (BR-16a). */
export interface SavedViewPageDto {
  views: SavedViewDto[];
  /** More match than were read: the dialog searches the server. */
  hasMore: boolean;
  /** How many views match the words, read or not. */
  total: number;
}

/** GET /saved-views: a page and the names its filters need (BR-14c). */
export interface SavedViewListDto extends SavedViewPageDto {
  names: FilterNamesDto;
}
