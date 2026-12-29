"use client";

import { useCallback } from "react";
import { apiRequest } from "@/shared/lib/api-client";
import { matchByName, type SearchPage } from "@/shared/lib/paged-search";
import { usePagedSearch, type PagedSearch } from "@/shared/hooks/use-paged-search";
import { labelsUrl } from "@/features/labels/lib/label-search";
import type { LabelListDto } from "@/features/labels/types/label.types";

/** What a picker lists: the filters know a label's name only, the menus its colour too. */
export interface LabelOption {
  id: string;
  name: string;
  color?: string;
}

/** The organization's labels for the words typed (17_labels BR-9, FILT-29). */
export function useLabelSearch(
  query: string,
  options: {
    enabled: boolean;
    /** A page the server already rendered; otherwise it is read once enabled. */
    initial?: SearchPage<LabelOption>;
    selectedIds?: readonly (string | null | undefined)[];
  },
): PagedSearch<LabelOption> {
  const load = useCallback(async (params: { q?: string; ids?: string[] }): Promise<SearchPage<LabelOption>> => {
    const page = await apiRequest<LabelListDto>(labelsUrl(params));
    return { items: page.items, hasMore: page.hasMore };
  }, []);
  return usePagedSearch<LabelOption>("labels", query, { ...options, load, match: matchByName });
}
