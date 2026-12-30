import { searchParams } from "@/shared/lib/paged-search";
import { SAVED_VIEW_PAGE_SIZE } from "@/features/saved-views/types/saved-view.types";

/** `/api/saved-views?…` for the View all dialog and the view pickers (BR-16a, FILT-32). */
export function savedViewsUrl(
  params: { q?: string; take?: number; ids?: readonly (string | null | undefined)[] } = {},
): string {
  return `/api/saved-views${searchParams(params, SAVED_VIEW_PAGE_SIZE)}`;
}
