import type { Actor } from "@/shared/types/actor";
import { SearchRepository } from "@/features/search/repositories/search.repository";
import { RecentItemRepository } from "@/features/home/repositories/recent-item.repository";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import { MIN_QUERY_LEN } from "@/features/search/validation/search.schemas";
import type {
  SearchIssueResult,
  SearchIssueRow,
  SearchProjectResult,
  SearchProjectRow,
  SearchRecentItem,
  SearchRecentResponseDto,
  SearchResponseDto,
  SearchStatusCategory,
} from "@/features/search/types/search.types";
import type { IssuePriorityDto, IssueTypeDto } from "@/features/issues/types/issue.types";

// Per-group caps (BR-6) — the palette shows a handful per group, not a page.
// A full, paginated results page is Future Scope.
const GROUP_LIMIT = 5;
/** BR-7: counts stop here; the palette shows "99+". */
export const SEARCH_COUNT_CAP = 100;
const EXCERPT_CHARS = 240;
// Recent over-fetches a little: some entries point at deleted rows (BR-10).
const RECENT_LIMIT = 5;
const RECENT_FETCH = 12;

const EMPTY: SearchResponseDto = {
  issues: [],
  projects: [],
  people: [],
  counts: { issues: 0, projects: 0, people: 0 },
};

/**
 * Descriptions are Markdown. The preview shows two plain lines, so the marks
 * go: links keep their words, images and code fences go, and runs of space
 * collapse. Crude on purpose — it only has to read well, not round-trip.
 */
export function plainExcerpt(text: string | null, max = EXCERPT_CHARS): string | null {
  if (!text) return null;
  const plain = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/[*_`~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!plain) return null;
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain;
}

function toIssue(row: SearchIssueRow): SearchIssueResult {
  return {
    id: row.id,
    key: row.key,
    title: row.title,
    projectKey: row.projectKey,
    projectName: row.projectName,
    href: `/projects/${row.projectId}/issues/${row.id}`,
    type: row.type as IssueTypeDto,
    statusName: row.statusName,
    statusCategory: row.statusCategory as SearchStatusCategory,
    statusColor: row.statusColor,
    priority: row.priority as IssuePriorityDto,
    storyPoints: row.storyPoints,
    dueDate: row.dueDate ? row.dueDate.toISOString().slice(0, 10) : null,
    sprintName: row.sprintName,
    assignee:
      row.assigneeId && row.assigneeName
        ? { id: row.assigneeId, name: row.assigneeName, avatarUrl: row.assigneeAvatarUrl }
        : null,
    descriptionExcerpt: plainExcerpt(row.description),
  };
}

function toProject(row: SearchProjectRow): SearchProjectResult {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    href: `/projects/${row.id}/issues`,
    starred: Boolean(row.starred),
    openIssues: Number(row.openIssues),
  };
}

export const SearchService = {
  // RBAC is org-scope for issues and projects (ADR-0021 §3, BR-4): any member
  // may search, the repository filters to the actor's organization (F-1) and
  // non-deleted rows. People are narrower (BR-9): only those the caller may
  // see, decided here. A too-short query short-circuits to empty (BR-5).
  async search(actor: Actor, rawQuery: string): Promise<SearchResponseDto> {
    const q = rawQuery.trim();
    if (q.length < MIN_QUERY_LEN) return EMPTY;

    const org = actor.organizationId;
    const scope = actor.orgRole === "ADMIN" ? "ALL" : await SavedViewService.projectScope(actor);
    const peopleVisible = scope === "ALL" || scope.length > 0;

    const [issueRows, projectRows, personRows, issueCount, projectCount, peopleCount] =
      await Promise.all([
        SearchRepository.searchIssues(org, q, GROUP_LIMIT),
        SearchRepository.searchProjects(org, actor.userId, q, GROUP_LIMIT),
        peopleVisible ? SearchRepository.searchPeople(org, q, scope, GROUP_LIMIT) : Promise.resolve([]),
        SearchRepository.countIssues(org, q, SEARCH_COUNT_CAP),
        SearchRepository.countProjects(org, q, SEARCH_COUNT_CAP),
        peopleVisible ? SearchRepository.countPeople(org, q, scope, SEARCH_COUNT_CAP) : Promise.resolve(0),
      ]);

    return {
      issues: issueRows.map(toIssue),
      projects: projectRows.map(toProject),
      people: personRows.map((p) => ({
        id: p.id,
        name: p.name,
        email: p.email,
        avatarUrl: p.avatarUrl,
        href: `/issues?assigneeId=${encodeURIComponent(p.id)}`,
      })),
      counts: { issues: issueCount, projects: projectCount, people: peopleCount },
    };
  },

  /**
   * The palette's empty query (BR-10): the caller's latest issues and projects
   * from `recent_items`, newest first, skipping deleted ones and anything
   * outside their organization. Reading it records nothing.
   */
  async recent(actor: Actor): Promise<SearchRecentResponseDto> {
    const entries = await RecentItemRepository.listLatest(actor.userId, RECENT_FETCH);
    const issueIds = entries.filter((e) => e.entityType === "ISSUE").map((e) => e.entityId);
    const projectIds = entries.filter((e) => e.entityType === "PROJECT").map((e) => e.entityId);
    const [issues, projects] = await Promise.all([
      SearchRepository.issuesByIds(actor.organizationId, issueIds),
      SearchRepository.projectsByIds(actor.organizationId, actor.userId, projectIds),
    ]);
    const issueById = new Map(issues.map((row) => [row.id, row]));
    const projectById = new Map(projects.map((row) => [row.id, row]));

    const items: SearchRecentItem[] = [];
    for (const entry of entries) {
      if (items.length === RECENT_LIMIT) break;
      if (entry.entityType === "ISSUE") {
        const row = issueById.get(entry.entityId);
        if (row) items.push({ kind: "issue", ...toIssue(row) });
      } else {
        const row = projectById.get(entry.entityId);
        if (row) items.push({ kind: "project", ...toProject(row) });
      }
    }
    return { items };
  },
};
