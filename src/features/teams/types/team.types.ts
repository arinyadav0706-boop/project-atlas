// DTOs returned to the client — never the raw Prisma model.

export interface TeamManagerDto {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface TeamMemberDto {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
}

// A team in the admin Teams list, and in its panel and delete dialog.
export interface TeamListItemDto {
  id: string;
  name: string;
  manager: TeamManagerDto | null;
  parentTeamId: string | null;
  parentTeamName: string | null;
  memberCount: number;
  /** The first TEAM_CHILD_NAMES live sub-teams by name: the delete sentence (BR-6). */
  childTeamNames: string[];
  childTeamCount: number;
}

// GET /admin/teams (20_teams BR-12, FILT-31). The limits live here, not in
// the zod schema, so the client reads them without loading zod (PERF-26).
export const TEAM_PAGE_SIZE = 25;
export const TEAM_PAGE_MAX = 100;
export const TEAM_COLLAPSED_MAX = 200;
export const TEAM_CHILD_NAMES = 10;
export const TEAM_OPTION_PAGE_SIZE = 50;
export const TEAM_OPTION_PAGE_MAX = 100;
export const TEAM_OPTION_IDS_MAX = 20;

export interface TeamTreeRowDto {
  team: TeamListItemDto;
  /** 0 for a top-level team, and for every match of a search. */
  depth: number;
  hasChildren: boolean;
}

export interface TeamPageDto {
  rows: TeamTreeRowDto[];
  /** Rows of the tree as collapsed, or a search's matches. */
  total: number;
  /** The page read: a page past the last reads the last. */
  page: number;
  pageSize: number;
  /** Every live team, for the "8 teams" pill. */
  teamCount: number;
}

// The Parent team picker (BR-12): the team's own subtree is never listed.
export interface TeamOptionDto {
  id: string;
  name: string;
}

export interface TeamOptionPageDto {
  items: TeamOptionDto[];
  hasMore: boolean;
}

// The admin detail (edit) view of one team: its list row and its members.
export interface TeamDetailDto extends TeamListItemDto {
  managerId: string | null;
  members: TeamMemberDto[];
}

// One report in a manager's "My Team" view.
export interface MyTeamReportDto {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  teamName: string;
}

// The caller's "My Team" payload — their reports across the teams they manage
// (direct + descendants, ADR-0032). `manages` gates the nav entry.
export interface MyTeamDto {
  manages: boolean;
  reports: MyTeamReportDto[];
}
