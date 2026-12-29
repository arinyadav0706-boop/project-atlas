import { searchParams } from "@/shared/lib/paged-search";
import { LABEL_PAGE_SIZE } from "@/features/labels/types/label.types";

// The label pickers' URL (17_labels BR-9, FILT-29).

/** `/api/labels?…`. Empty values are left out. */
export function labelsUrl(params: { q?: string; ids?: readonly (string | null | undefined)[]; take?: number } = {}): string {
  return `/api/labels${searchParams(params, LABEL_PAGE_SIZE)}`;
}
