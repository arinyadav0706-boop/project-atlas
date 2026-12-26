import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import {
  DEFAULT_PROJECT_ISSUE_SORT,
  PROJECT_ISSUE_SORTS,
  type ProjectIssueSortDto,
} from "@/features/issues/types/issue-sort.types";
import { issueFilterToQuery } from "@/features/issues/lib/issue-filter-query";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";

// The project Issues page keeps its whole state in the URL (04_issues BR-10):
// a filtered list can be shared, and Back restores it. The server reads it to
// render; the client only ever writes it.

/**
 * How the Issues page groups its rows (04_issues BR-10). Assignee answers
 * "due today, by whom" in one click (BR-19); priority is the same read keyed
 * by another column.
 */
export const ISSUE_GROUPINGS = ["status", "assignee", "priority", "none"] as const;
export type IssueGrouping = (typeof ISSUE_GROUPINGS)[number];

export interface IssueListQuery {
  filter: IssueFilter;
  /** One workflow status ("View all", or the Status filter). */
  statusId?: string;
  sort: ProjectIssueSortDto;
  group: IssueGrouping;
  /** The optional Start column (BR-20), kept in the link like the rest. */
  showStart?: boolean;
}

export function readListExtras(q: URLSearchParams): Omit<IssueListQuery, "filter"> {
  const sort = q.get("sort");
  return {
    statusId: q.get("statusId")?.trim() || undefined,
    // Unknown values fall back rather than fail: a stale link still opens.
    sort: (PROJECT_ISSUE_SORTS as readonly string[]).includes(sort ?? "")
      ? (sort as ProjectIssueSortDto)
      : DEFAULT_PROJECT_ISSUE_SORT,
    group: (ISSUE_GROUPINGS as readonly string[]).includes(q.get("group") ?? "")
      ? (q.get("group") as IssueGrouping)
      : "status",
    ...(q.get("cols") === "start" ? { showStart: true } : {}),
  };
}

/**
 * The whole list state from a query string, as the Issues page reads it. A
 * malformed filter means unfiltered, so a stale link still opens, and the issue
 * page's arrows (BR-14) walk what the page showed.
 */
export function readListQuery(q: URLSearchParams): IssueListQuery {
  let filter: IssueFilter;
  try {
    filter = parseIssueFilter(q);
  } catch {
    filter = {};
  }
  return { filter, ...readListExtras(q) };
}

/** The query string for a state; defaults are left out so URLs stay short. */
export function issueListSearch(query: IssueListQuery): string {
  const q = issueFilterToQuery(query.filter);
  // The page is already one project; a `projectIds` or `scope` here would
  // mean nothing.
  q.delete("projectIds");
  q.delete("scope");
  if (query.statusId) q.set("statusId", query.statusId);
  if (query.sort !== DEFAULT_PROJECT_ISSUE_SORT) q.set("sort", query.sort);
  if (query.group !== "status") q.set("group", query.group);
  if (query.showStart) q.set("cols", "start");
  const text = q.toString();
  return text ? `?${text}` : "";
}

/** True when anything narrows the list — what decides 06c over "No issues yet". */
export function isNarrowed(query: IssueListQuery): boolean {
  const q = issueFilterToQuery(query.filter);
  q.delete("projectIds");
  q.delete("scope");
  return [...q.keys()].length > 0 || Boolean(query.statusId);
}
