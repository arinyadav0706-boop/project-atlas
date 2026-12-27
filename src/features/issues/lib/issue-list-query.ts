import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";
import { readListExtras, type IssueListQuery } from "@/features/issues/lib/issue-list-url";

// The server's reader for the Issues page URL. Apart from `issue-list-url.ts`
// because the filter schema brings zod, and the client only writes URLs
// (PERF-26).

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
