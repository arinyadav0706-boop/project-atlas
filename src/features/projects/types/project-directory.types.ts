import type { ProjectRoleDto, ProjectStatusDto } from "@/features/projects/types/project.types";

// What the Projects page shows (03_projects.md BR-9). What each number means:
// docs/12_Metrics/01_Metric_Definitions.md §8.

export const PROJECT_PAGE_SIZE = 25;
/** How many starred projects get a card above the list. */
export const STARRED_CARDS = 4;

export interface ProjectDirectoryPersonDto {
  userId: string;
  name: string;
  avatarUrl: string | null;
}

export interface ProjectDirectoryItemDto {
  id: string;
  key: string;
  name: string;
  description: string | null;
  status: ProjectStatusDto;
  starred: boolean;
  /** The reader's own membership. An admin who isn't a member has none. */
  memberRole: ProjectRoleDto | null;
  /** A lead, or an organization admin (ADR-0024). */
  canManage: boolean;
  lead: ProjectDirectoryPersonDto | null;
  leadCount: number;
  /** The first few, leads first. `memberCount` is everyone. */
  members: ProjectDirectoryPersonDto[];
  memberCount: number;
  issues: { todo: number; inProgress: number; inReview: number; done: number };
  activeSprint: {
    id: string;
    name: string;
    totalIssues: number;
    doneIssues: number;
    percentDone: number;
  } | null;
}

export interface ProjectDirectoryPageDto {
  items: ProjectDirectoryItemDto[];
  nextCursor: string | null;
  /** Projects matching the whole query, not just this page. */
  total: number;
  /** Matches with the other status, so a search can point to them. */
  otherStatusTotal: number;
  /** For the whole organization, whatever is being searched for. */
  counts: { active: number; archived: number; starred: number };
}
