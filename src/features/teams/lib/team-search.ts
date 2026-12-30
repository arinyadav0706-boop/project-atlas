import { searchParams } from "@/shared/lib/paged-search";
import { TEAM_OPTION_PAGE_SIZE, TEAM_PAGE_SIZE } from "@/features/teams/types/team.types";

// Admin Teams' URLs (20_teams BR-12, FILT-31).

export interface TeamPageParams {
  q?: string;
  page?: number;
  pageSize?: number;
  collapsed?: readonly string[];
}

/** `/api/admin/teams?…`; defaults and empty values are left out. */
export function teamsUrl(params: TeamPageParams = {}): string {
  const sp = new URLSearchParams();
  const q = params.q?.trim();
  if (q) sp.set("q", q);
  if (params.page && params.page > 1) sp.set("page", String(params.page));
  if (params.pageSize && params.pageSize !== TEAM_PAGE_SIZE) sp.set("pageSize", String(params.pageSize));
  // A search is flat, so what is collapsed doesn't change its answer.
  if (!q && params.collapsed && params.collapsed.length > 0) sp.set("collapsed", [...params.collapsed].sort().join(","));
  const qs = sp.toString();
  return qs ? `/api/admin/teams?${qs}` : "/api/admin/teams";
}

/** `/api/admin/teams/parent-options?…` for the team being edited (null: a new team). */
export function parentOptionsUrl(
  teamId: string | null,
  params: { q?: string; ids?: readonly (string | null | undefined)[]; take?: number } = {},
): string {
  const qs = searchParams(params, TEAM_OPTION_PAGE_SIZE);
  if (!teamId) return `/api/admin/teams/parent-options${qs}`;
  return `/api/admin/teams/parent-options${qs ? `${qs}&` : "?"}teamId=${encodeURIComponent(teamId)}`;
}
