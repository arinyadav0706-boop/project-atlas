import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";

vi.mock("@/features/search/repositories/search.repository", () => ({
  SearchRepository: {
    searchIssues: vi.fn(),
    countIssues: vi.fn(),
    issuesByIds: vi.fn(),
    searchProjects: vi.fn(),
    countProjects: vi.fn(),
    projectsByIds: vi.fn(),
    searchPeople: vi.fn(),
    countPeople: vi.fn(),
  },
}));
vi.mock("@/features/home/repositories/recent-item.repository", () => ({
  RecentItemRepository: { listLatest: vi.fn(), record: vi.fn() },
}));
vi.mock("@/features/saved-views/services/saved-view.service", () => ({
  SavedViewService: { projectScope: vi.fn() },
}));

import { SearchRepository } from "@/features/search/repositories/search.repository";
import { RecentItemRepository } from "@/features/home/repositories/recent-item.repository";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import { SearchService, SEARCH_COUNT_CAP, plainExcerpt } from "./search.service";
import type { SearchIssueRow } from "@/features/search/types/search.types";

const repo = vi.mocked(SearchRepository);
const recent = vi.mocked(RecentItemRepository);
const views = vi.mocked(SavedViewService);
const actor: Actor = { userId: "u-1", orgRole: "MEMBER", organizationId: "org-1" };
const admin: Actor = { ...actor, orgRole: "ADMIN" };

const issueRow = (over: Partial<SearchIssueRow> = {}): SearchIssueRow => ({
  id: "i-1",
  key: "ENG-12",
  title: "Fix login",
  projectId: "p-9",
  projectKey: "ENG",
  projectName: "Engineering",
  type: "BUG",
  statusName: "In Progress",
  statusCategory: "IN_PROGRESS",
  statusColor: "sky",
  priority: "HIGH",
  storyPoints: 5,
  dueDate: new Date("2026-11-17T00:00:00Z"),
  assigneeId: "u-7",
  assigneeName: "Arin Yadav",
  assigneeAvatarUrl: null,
  sprintName: "Sprint 24",
  description: "After **SSO** the user lands on [home](/home).",
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  repo.searchIssues.mockResolvedValue([]);
  repo.searchProjects.mockResolvedValue([]);
  repo.searchPeople.mockResolvedValue([]);
  repo.countIssues.mockResolvedValue(0);
  repo.countProjects.mockResolvedValue(0);
  repo.countPeople.mockResolvedValue(0);
  repo.issuesByIds.mockResolvedValue([]);
  repo.projectsByIds.mockResolvedValue([]);
  views.projectScope.mockResolvedValue(["p-9"]);
});

describe("search", () => {
  it("short-circuits a query shorter than 2 chars without hitting the repository (BR-5)", async () => {
    const result = await SearchService.search(actor, "a");
    expect(result).toEqual({ issues: [], projects: [], people: [], counts: { issues: 0, projects: 0, people: 0 } });
    expect(repo.searchIssues).not.toHaveBeenCalled();
    expect(repo.searchProjects).not.toHaveBeenCalled();
    expect(repo.searchPeople).not.toHaveBeenCalled();
  });

  it("treats a whitespace-only query as empty", async () => {
    await SearchService.search(actor, "   ");
    expect(repo.searchIssues).not.toHaveBeenCalled();
  });

  it("scopes the query to the caller's organization (F-1) and trims it", async () => {
    await SearchService.search(actor, "  login  ");
    expect(repo.searchIssues).toHaveBeenCalledWith("org-1", "login", 5);
    expect(repo.searchProjects).toHaveBeenCalledWith("org-1", "u-1", "login", 5);
    expect(repo.countIssues).toHaveBeenCalledWith("org-1", "login", SEARCH_COUNT_CAP);
  });

  it("maps an issue row to everything the row and preview draw (BR-8)", async () => {
    repo.searchIssues.mockResolvedValue([issueRow()]);
    const result = await SearchService.search(actor, "login");
    expect(result.issues[0]).toEqual({
      id: "i-1",
      key: "ENG-12",
      title: "Fix login",
      projectKey: "ENG",
      projectName: "Engineering",
      href: "/projects/p-9/issues/i-1",
      type: "BUG",
      statusName: "In Progress",
      statusCategory: "IN_PROGRESS",
      statusColor: "sky",
      priority: "HIGH",
      storyPoints: 5,
      dueDate: "2026-11-17",
      sprintName: "Sprint 24",
      assignee: { id: "u-7", name: "Arin Yadav", avatarUrl: null },
      descriptionExcerpt: "After SSO the user lands on home.",
    });
  });

  it("maps projects with their star and open count", async () => {
    repo.searchProjects.mockResolvedValue([{ id: "p-9", key: "ENG", name: "Engineering", starred: true, openIssues: 42 }]);
    const result = await SearchService.search(actor, "eng");
    expect(result.projects[0]).toEqual({
      id: "p-9",
      key: "ENG",
      name: "Engineering",
      href: "/projects/p-9/issues",
      starred: true,
      openIssues: 42,
    });
  });

  it("passes the counts through (BR-7)", async () => {
    repo.countIssues.mockResolvedValue(100);
    repo.countProjects.mockResolvedValue(2);
    repo.countPeople.mockResolvedValue(1);
    const result = await SearchService.search(actor, "eng");
    expect(result.counts).toEqual({ issues: 100, projects: 2, people: 1 });
  });

  it("limits people to the caller's projects, and everyone for an admin (BR-9)", async () => {
    repo.searchPeople.mockResolvedValue([{ id: "u-7", name: "Arin Yadav", email: "a@x.com", avatarUrl: null }]);
    const result = await SearchService.search(actor, "arin");
    expect(repo.searchPeople).toHaveBeenCalledWith("org-1", "arin", ["p-9"], 5);
    expect(result.people[0]!.href).toBe("/issues?assigneeId=u-7");

    await SearchService.search(admin, "arin");
    expect(repo.searchPeople).toHaveBeenLastCalledWith("org-1", "arin", "ALL", 5);
    expect(views.projectScope).toHaveBeenCalledTimes(1);
  });

  it("finds nobody for a member in no project", async () => {
    views.projectScope.mockResolvedValue([]);
    const result = await SearchService.search(actor, "arin");
    expect(repo.searchPeople).not.toHaveBeenCalled();
    expect(result.people).toEqual([]);
    expect(result.counts.people).toBe(0);
  });

  it("never records a recent item", async () => {
    repo.searchIssues.mockResolvedValue([issueRow()]);
    await SearchService.search(actor, "login");
    expect(recent.record).not.toHaveBeenCalled();
  });
});

describe("recent (BR-10)", () => {
  it("keeps the recent order, skips what is gone and stops at five", async () => {
    recent.listLatest.mockResolvedValue([
      { entityType: "PROJECT", entityId: "p-9" },
      { entityType: "ISSUE", entityId: "i-gone" },
      { entityType: "ISSUE", entityId: "i-1" },
      ...["a", "b", "c", "d"].map((id) => ({ entityType: "ISSUE" as const, entityId: id })),
    ]);
    repo.issuesByIds.mockResolvedValue(
      ["i-1", "a", "b", "c", "d"].map((id) => issueRow({ id, key: `K-${id}` })),
    );
    repo.projectsByIds.mockResolvedValue([{ id: "p-9", key: "ENG", name: "Engineering", starred: false, openIssues: 3 }]);
    const { items } = await SearchService.recent(actor);
    expect(items.map((i) => `${i.kind}:${i.id}`)).toEqual(["project:p-9", "issue:i-1", "issue:a", "issue:b", "issue:c"]);
    expect(repo.issuesByIds).toHaveBeenCalledWith("org-1", ["i-gone", "i-1", "a", "b", "c", "d"]);
  });
});

describe("plainExcerpt", () => {
  it("drops Markdown marks and cuts at 240", () => {
    expect(plainExcerpt("## Title\n- one *two*\n```js\nx\n```\n![i](u)")).toBe("Title one two");
    expect(plainExcerpt("x".repeat(300))!.length).toBe(240);
    expect(plainExcerpt("   ")).toBeNull();
    expect(plainExcerpt(null)).toBeNull();
  });
});
