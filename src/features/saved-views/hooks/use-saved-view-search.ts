"use client";

import { useCallback } from "react";
import { apiRequest } from "@/shared/lib/api-client";
import { matchByName, type SearchPage } from "@/shared/lib/paged-search";
import { usePagedSearch, type PagedSearch } from "@/shared/hooks/use-paged-search";
import { savedViewsUrl } from "@/features/saved-views/lib/saved-view-search";
import type { SavedViewDto, SavedViewListDto } from "@/features/saved-views/types/saved-view.types";

/**
 * The views the caller may open, for the words typed (22_saved_views BR-16a,
 * FILT-32): a first page by name naming `selectedIds` after it, searched on
 * the server once it was cut.
 */
export function useSavedViewSearch(
  query: string,
  options: { enabled: boolean; selectedIds?: readonly (string | null | undefined)[] },
): PagedSearch<SavedViewDto> {
  const load = useCallback(async (params: { q?: string; ids?: string[] }): Promise<SearchPage<SavedViewDto>> => {
    const page = await apiRequest<SavedViewListDto>(savedViewsUrl(params));
    return { items: page.views, hasMore: page.hasMore };
  }, []);
  return usePagedSearch<SavedViewDto>("saved-view-picker", query, { ...options, load, match: matchByName });
}
