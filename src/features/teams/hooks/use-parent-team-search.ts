"use client";

import { useCallback } from "react";
import { apiRequest } from "@/shared/lib/api-client";
import { matchByName, type SearchPage } from "@/shared/lib/paged-search";
import { usePagedSearch, type PagedSearch } from "@/shared/hooks/use-paged-search";
import { parentOptionsUrl } from "@/features/teams/lib/team-search";
import type { TeamOptionDto, TeamOptionPageDto } from "@/features/teams/types/team.types";

/**
 * The teams a team may move under, for the words typed (20_teams BR-4,
 * BR-12): the server leaves out `teamId` and everything under it, and names
 * `selectedIds` (the current parent) past its first page.
 */
export function useParentTeamSearch(
  teamId: string | null,
  query: string,
  options: { enabled: boolean; selectedIds?: readonly (string | null | undefined)[] },
): PagedSearch<TeamOptionDto> {
  const load = useCallback(
    async (params: { q?: string; ids?: string[] }): Promise<SearchPage<TeamOptionDto>> => {
      const page = await apiRequest<TeamOptionPageDto>(parentOptionsUrl(teamId, params));
      return { items: page.items, hasMore: page.hasMore };
    },
    [teamId],
  );
  return usePagedSearch<TeamOptionDto>(`parent-of:${teamId ?? "new"}`, query, { ...options, load, match: matchByName });
}
