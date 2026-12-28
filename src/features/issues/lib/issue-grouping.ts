import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type { IssuePriorityDto } from "@/features/issues/types/issue.types";

// Assignee and priority groups (04_issues BR-19), shared by the project Issues
// page and the cross-project Issues workspace (ADR-0099) so the two order,
// cap and narrow their groups the same way.

export type KeyedGrouping = "assignee" | "priority";

/** Most urgent first, as the Priority sort reads (04_issues BR-19). */
export const PRIORITY_ORDER: readonly IssuePriorityDto[] = ["HIGHEST", "HIGH", "MEDIUM", "LOW", "LOWEST"];

/** Assignee or priority groups read on one page; the rest are only counted (FILT-14). */
export const MAX_KEYED_GROUPS = 30;

/** A group's key and its total under the filter; `null` is Unassigned. */
export interface KeyedCount {
  key: string | null;
  total: number;
}

/**
 * The order groups are shown in. Assignee groups come most-loaded first,
 * Unassigned last: "due today, by whom" is read top-down. Priority groups
 * follow PRIORITY_ORDER.
 */
export function orderKeyedGroups(by: KeyedGrouping, keyed: readonly KeyedCount[]): KeyedCount[] {
  return by === "assignee"
    ? [...keyed].sort((a, b) =>
        a.key === null ? 1 : b.key === null ? -1 : b.total - a.total || a.key.localeCompare(b.key),
      )
    : PRIORITY_ORDER.flatMap((p) => keyed.filter((k) => k.key === p));
}

/** The groups read on one page, and how many past the cap were only counted. */
export function capKeyedGroups(ordered: readonly KeyedCount[]): { read: KeyedCount[]; more: number } {
  const read = ordered.slice(0, MAX_KEYED_GROUPS);
  return { read, more: ordered.length - read.length };
}

/** The filter narrowed to one group: what that group's rows and pages read. */
export function narrowToGroup(by: KeyedGrouping, filter: IssueFilter, key: string | null): IssueFilter {
  if (by === "priority") return { ...filter, priority: key as IssuePriorityDto };
  return key === null
    ? { ...filter, assigneeId: undefined, unassigned: true }
    : { ...filter, assigneeId: key, unassigned: undefined };
}

/**
 * Whether a group key lies outside what the filter already says about that
 * field: `assigneeId=A` with key B (or Unassigned), `unassigned` with a
 * person's key, `priority=HIGH` with key LOW. `narrowToGroup` REPLACES the
 * field, so reading such a key would widen the filter — and, for a manager,
 * read past the person their scope was computed from (22_saved_views BR-2a).
 * Such a group is empty under the filter; the caller answers with nothing.
 */
export function groupKeyOutsideFilter(by: KeyedGrouping, filter: IssueFilter, key: string | null): boolean {
  if (by === "priority") return filter.priority !== undefined && filter.priority !== key;
  if (filter.assigneeId) return filter.assigneeId !== key;
  if (filter.unassigned) return key !== null;
  return false;
}
