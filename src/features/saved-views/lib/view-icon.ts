import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type { MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";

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

// Names each icon so the bundle carries only these six (PERF-18).
export const VIEW_ICON: Record<ViewIcon, MaterialSymbolName> = {
  "bug_report:opsz=24": ms.bug_report_opsz24,
  calendar_today: ms.calendar_today,
  block: ms.block,
  hourglass_empty: ms.hourglass_empty,
  person: ms.person,
  filter_list: ms.filter_list,
};
