import type { IssueListItemDto, IssueStatusDto } from "@/features/issues/types/issue.types";

// DTOs returned to the client — never the raw Prisma model.

// A sprint section's first page, and every later one (BR-13). Here, not in the
// service, because the client pages with the same size.
export const SPRINT_SECTION_PAGE = 25;

export type SprintStatusDto = "PLANNED" | "ACTIVE" | "COMPLETED";

export interface SprintDto {
  id: string;
  projectId: string;
  name: string;
  goal: string | null;
  status: SprintStatusDto;
  startDate: string | null;
  endDate: string | null;
}

// Basic progress, derived at read time (GROUP BY status) — never stored
// (ADR-0014, BR-7). Story-point totals feed the future velocity report.
export interface SprintProgressDto {
  totalIssues: number;
  doneIssues: number;
  totalStoryPoints: number;
  doneStoryPoints: number;
  // Per status category: the card's stacked bar and the complete dialog's
  // breakdown (BR-7, ADR-0065).
  byCategory: Record<IssueStatusDto, number>;
  // Open issues nobody is assigned to, for the start dialog (BR-14).
  unassignedOpen: number;
}

export interface SprintWithProgressDto extends SprintDto {
  progress: SprintProgressDto;
  // Whether the viewer may create/start/complete/edit sprints (LEAD, BR-4),
  // resolved server-side so the UI never guesses.
  canManage: boolean;
}

// One page of a sprint's issues by rank under the page's filter (BR-13).
export interface SprintIssuePageDto {
  items: IssueListItemDto[];
  nextCursor: string | null;
  // Issues in this sprint matching the filter, across all pages.
  total: number;
}

// One sprint section in the planning view: the sprint plus its first page.
export interface SprintSectionDto extends SprintIssuePageDto {
  sprint: SprintWithProgressDto;
}

// The Backlog page's planning view (ADR-0015): every non-completed sprint
// (ACTIVE first, then PLANNED by creation) as its own droppable section, plus
// the completed-sprint history and the viewer's permissions.
export interface SprintPanelDto {
  // ACTIVE first, then PLANNED (createdAt asc). Empty when the project has no
  // planned/active sprints.
  sprints: SprintSectionDto[];
  // Past (COMPLETED) sprints for the history section, most-recent first.
  completedSprints: SprintWithProgressDto[];
  // Whether the viewer may drag issues in/out (MEMBER/LEAD).
  canWrite: boolean;
  // Whether the viewer may create/start/complete/edit/delete sprints (LEAD,
  // BR-4). Carried at the panel level so the "Create sprint" control shows even
  // when there are no sprints yet.
  canManage: boolean;
  // The whole backlog's size, unfiltered: the complete dialog's "Backlog,
  // n issues" (BR-15).
  backlogIssues: number;
}
