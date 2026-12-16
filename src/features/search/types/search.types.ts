// DTOs for global search (12_search.md, ADR-0021, ADR-0077). Each item carries
// only what the command palette's row and preview draw, never a full entity.

import type { IssuePriorityDto, IssueTypeDto } from "@/features/issues/types/issue.types";

export type SearchStatusCategory = "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE";

export interface SearchIssueResult {
  id: string;
  key: string;
  title: string;
  projectKey: string;
  projectName: string;
  href: string;
  type: IssueTypeDto;
  statusName: string;
  statusCategory: SearchStatusCategory;
  /** The status's colour token (30_workflow BR-1). */
  statusColor: string;
  priority: IssuePriorityDto;
  storyPoints: number | null;
  /** YYYY-MM-DD. */
  dueDate: string | null;
  sprintName: string | null;
  assignee: { id: string; name: string; avatarUrl: string | null } | null;
  /** The description's first 240 characters as plain text (BR-8). */
  descriptionExcerpt: string | null;
}

export interface SearchProjectResult {
  id: string;
  key: string;
  name: string;
  href: string;
  starred: boolean;
  openIssues: number;
}

export interface SearchPersonResult {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  href: string;
}

export interface SearchResponseDto {
  issues: SearchIssueResult[];
  projects: SearchProjectResult[];
  people: SearchPersonResult[];
  /** All matches per group, capped at SEARCH_COUNT_CAP (BR-7). */
  counts: { issues: number; projects: number; people: number };
}

export type SearchRecentItem =
  | ({ kind: "issue" } & SearchIssueResult)
  | ({ kind: "project" } & SearchProjectResult);

export interface SearchRecentResponseDto {
  items: SearchRecentItem[];
}

// The shape the swappable SearchRepository returns (ADR-0021 §2). Rows are
// pre-ranked by the repository; the service maps them to the DTOs above. A
// future external-engine adapter returns the same rows behind this interface.
export interface SearchIssueRow {
  id: string;
  key: string;
  title: string;
  projectId: string;
  projectKey: string;
  projectName: string;
  type: string;
  statusName: string;
  statusCategory: string;
  statusColor: string;
  priority: string;
  storyPoints: number | null;
  dueDate: Date | null;
  assigneeId: string | null;
  assigneeName: string | null;
  assigneeAvatarUrl: string | null;
  sprintName: string | null;
  description: string | null;
}

export interface SearchProjectRow {
  id: string;
  key: string;
  name: string;
  starred: boolean;
  openIssues: number;
}

export interface SearchPersonRow {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
}
