import type { IssueFilter } from "@/features/issues/types/issue-filter.types";

// A view's icon in the panel (22_saved_views BR-17). There is no icon field:
// the filter already says what the view is about, so the icon is read from it,
// first match wins. Picking one by hand is future scope (ADR-0069 §3).

export type ViewIcon =
  | "bug_report:opsz=24"
  | "calendar_today"
  | "block"
  | "hourglass_empty"
  | "person"
  | "filter_list";

export function viewIcon(filter: IssueFilter, currentUserId: string): ViewIcon {
  if (filter.type === "BUG") return "bug_report:opsz=24";
  if (filter.due || filter.dueFrom || filter.dueTo) return "calendar_today";
  if (filter.blocked === true) return "block";
  if (filter.hasEstimate === false) return "hourglass_empty";
  if (filter.assigneeId === currentUserId) return "person";
  return "filter_list";
}
