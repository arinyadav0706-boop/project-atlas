import { issueFilterToQuery } from "@/features/issues/lib/issue-filter-query";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type { IssuePriorityDto, IssueStatusDto, IssueTypeDto } from "@/features/issues/types/issue.types";
import type { BreakdownByDto } from "@/features/dashboards/types/dashboard.types";

/**
 * The list one slice counts (audit A-12, DSH-3): the card's filter narrowed by
 * that slice's value, over the card's own scope (`scope=all` included,
 * FILT-21). "Other" is several values the filter language can't name at once,
 * so it has no link. A status slice replaces any open-only on the card: the
 * specific answer wins (IssueFilter.openOnly).
 */
export function sliceHref(filter: IssueFilter, by: BreakdownByDto, key: string): string | null {
  const next = sliceFilter(filter, by, key);
  if (!next) return null;
  const q = issueFilterToQuery(next);
  q.set("group", "none");
  return `/issues?${q.toString()}`;
}

/** The filter of the list one slice opens, or null for "Other". The card counts a bar over this filter's list scope (DSH-24). */
export function sliceFilter(filter: IssueFilter, by: BreakdownByDto, key: string): IssueFilter | null {
  if (key === "__other__") return null;
  const next: IssueFilter = { ...filter };
  if (by === "STATUS") next.status = key as IssueStatusDto;
  else if (by === "PRIORITY") next.priority = key as IssuePriorityDto;
  else if (by === "TYPE") next.type = key as IssueTypeDto;
  else if (key === "__none__") {
    delete next.assigneeId;
    next.unassigned = true;
  } else {
    delete next.unassigned;
    next.assigneeId = key;
  }
  return next;
}
