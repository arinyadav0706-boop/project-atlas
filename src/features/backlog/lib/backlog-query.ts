import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";
import { parseBacklogGroup, type BacklogQuery } from "@/features/backlog/lib/backlog-url";

// The server's reader for the Backlog URL. Apart from `backlog-url.ts` because
// the filter schema brings zod, and the client only writes URLs (PERF-26).

/** A malformed filter means unfiltered (ADR-0043 §2). */
export function readBacklogQuery(q: URLSearchParams): BacklogQuery {
  let filter: IssueFilter;
  try {
    filter = parseIssueFilter(q);
  } catch {
    filter = {};
  }
  // The page is one project, and every section is already a sprint or the
  // backlog: these would only contradict the section they are applied to.
  // (`noEpic` is how an epic group pages, not a page filter.)
  const rest = { ...filter };
  delete rest.projectIds;
  delete rest.sprintId;
  delete rest.noEpic;
  return { filter: rest, group: parseBacklogGroup(q.get("group")) };
}
