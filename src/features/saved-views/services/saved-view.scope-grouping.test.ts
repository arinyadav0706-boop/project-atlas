import { beforeEach, describe, expect, it, vi } from "vitest";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import { SavedViewRepository } from "@/features/saved-views/repositories/saved-view.repository";
import { COUNT_CAP } from "@/features/saved-views/types/saved-view.types";
import { MAX_KEYED_GROUPS, SEARCH_GROUP_BATCH } from "@/features/issues/lib/issue-grouping";
import { PeopleVisibility } from "@/features/authorization/services/people-visibility.service";
import { ManagementViewAudit } from "@/features/authorization/services/management-view-audit.service";
import type { Actor } from "@/shared/types/actor";

// 22_saved_views BR-2b (`scope=all`, ADR-0098) and BR-21 (grouping, ADR-0099).

// The organization's clock (ADR-0095): no policy zones, so UTC.
vi.mock("@/shared/lib/org-day.repository", () => ({
  OrgDayRepository: { policyZones: async () => [] },
}));
vi.mock("@/features/saved-views/repositories/saved-view.repository", async (orig) => {
  const actual = await orig<typeof import("@/features/saved-views/repositories/saved-view.repository")>();
  return {
    ...actual,
    SavedViewRepository: {
      memberProjectIds: vi.fn(),
      memberRoles: vi.fn(),
      allProjectIds: vi.fn(),
      countActiveProjects: vi.fn(),
      activeProjectIdsAmong: vi.fn(),
      listIssues: vi.fn(),
      countIssues: vi.fn(),
      matchedProjectCount: vi.fn(),
      countByAssignee: vi.fn(),
      countByPriority: vi.fn(),
      projectIdsWorkedIn: vi.fn(),
      filterNames: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  };
});
vi.mock("@/features/authorization/services/people-visibility.service", async (orig) => ({
  ...(await orig<typeof import("@/features/authorization/services/people-visibility.service")>()),
  PeopleVisibility: { canViewUserWork: vi.fn(), scope: vi.fn(), reports: vi.fn() },
}));
vi.mock("@/features/authorization/services/management-view-audit.service", () => ({
  ManagementViewAudit: { record: vi.fn() },
}));

const repo = vi.mocked(SavedViewRepository);
const member: Actor = { userId: "u-member", organizationId: "org-1", orgRole: "MEMBER" } as Actor;
const admin: Actor = { userId: "u-admin", organizationId: "org-1", orgRole: "ADMIN" } as Actor;

function row(id: string, projectId: string, assigneeId: string | null = null) {
  return {
    id,
    key: id.toUpperCase(),
    title: id,
    type: "TASK",
    status: "TODO",
    priority: "MEDIUM",
    storyPoints: null,
    dueDate: null,
    updatedAt: new Date("2026-12-27T00:00:00Z"),
    createdAt: new Date("2026-12-20T00:00:00Z"),
    version: 1,
    projectId,
    project: { key: projectId.toUpperCase(), name: projectId },
    assignee: assigneeId ? { id: assigneeId, name: assigneeId, avatarUrl: null } : null,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  repo.memberProjectIds.mockResolvedValue([{ projectId: "p1" }, { projectId: "p2" }] as never);
  // p2 as a VIEWER: readable, not writable.
  repo.memberRoles.mockResolvedValue([
    { projectId: "p1", role: "MEMBER" },
    { projectId: "p2", role: "VIEWER" },
  ] as never);
  repo.allProjectIds.mockResolvedValue([{ id: "p1" }, { id: "p2" }, { id: "p3" }] as never);
  repo.countActiveProjects.mockResolvedValue(3 as never);
  repo.activeProjectIdsAmong.mockImplementation((async (_org: string, ids: string[]) =>
    ["p1", "p2", "p3"].filter((id) => ids.includes(id)).map((id) => ({ id }))) as never);
  repo.listIssues.mockResolvedValue([] as never);
  repo.countIssues.mockResolvedValue(0 as never);
  repo.matchedProjectCount.mockResolvedValue(0 as never);
  repo.countByAssignee.mockResolvedValue([] as never);
  repo.countByPriority.mockResolvedValue([] as never);
  repo.projectIdsWorkedIn.mockResolvedValue([] as never);
  repo.filterNames.mockResolvedValue({ sprints: [], teams: [], issues: [], labels: [], components: [], people: [] } as never);
  vi.mocked(PeopleVisibility.canViewUserWork).mockResolvedValue(false);
  vi.mocked(PeopleVisibility.scope).mockResolvedValue({ orgWide: false, teamIds: new Set(), reports: new Set() });
});

describe("scope=all reads every active project (BR-2b, ADR-0098)", () => {
  it("reads every active project for a member, not just their own", async () => {
    const result = await SavedViewService.queryIssues(member, { scope: "all" });
    // A join on the org's active projects, not an id list (FILT-22).
    expect(repo.listIssues.mock.calls[0]![0]).toEqual({ activeProjectsOf: "org-1" });
    expect(repo.countActiveProjects).toHaveBeenCalledWith("org-1");
    expect(repo.allProjectIds).not.toHaveBeenCalled();
    expect(result.projectsInScope).toBe(3);
  });

  it("reads a manager's report under scope=all without their projects: every active project already holds them", async () => {
    vi.mocked(PeopleVisibility.canViewUserWork).mockResolvedValue(true);
    await SavedViewService.queryIssues(member, { scope: "all", assigneeId: "u-report" });
    expect(repo.listIssues.mock.calls[0]![0]).toEqual({ activeProjectsOf: "org-1" });
    expect(repo.projectIdsWorkedIn).not.toHaveBeenCalled();
    // Still a management read (ADR-0096 §4).
    expect(ManagementViewAudit.record).toHaveBeenCalledWith(member, "u-report", "ISSUES");
  });

  it("leaves the default list on the member's own projects", async () => {
    await SavedViewService.queryIssues(member, {});
    expect(repo.listIssues.mock.calls[0]![0]).toEqual({ projectIds: ["p1", "p2"] });
    expect(repo.countActiveProjects).not.toHaveBeenCalled();
  });

  it("still narrows by projectIds, now to any active project", async () => {
    await SavedViewService.queryIssues(member, { scope: "all", projectIds: ["p3", "gone"] });
    expect(repo.listIssues.mock.calls[0]![0]).toEqual({ projectIds: ["p3"] });
    expect(repo.activeProjectIdsAmong).toHaveBeenCalledWith("org-1", ["p3", "gone"]);
  });

  it("counts the panel's views over the scope each one asks for", async () => {
    repo.countIssues.mockImplementation((async (scope: { projectIds?: string[] }) => scope.projectIds?.length ?? 3) as never);
    const counts = await SavedViewService.countFilters(member, [{}, { scope: "all" }]);
    expect(counts.map((c) => c.count)).toEqual([2, 3]);
  });

  it("names a filter's ids from every active project when it reads them", async () => {
    await SavedViewService.filterNames(member, [{ scope: "all", sprintId: "s1" }]);
    expect(repo.filterNames.mock.calls[0]![1]).toEqual({ activeProjectsOf: "org-1" });
  });
});

describe("rows the caller may read but not edit (ADR-0098 §4)", () => {
  it("marks rows outside the caller's LEAD/MEMBER projects read-only", async () => {
    repo.listIssues.mockResolvedValue([row("a", "p1"), row("b", "p2"), row("c", "p3")] as never);
    repo.countIssues.mockResolvedValue(3 as never);
    const { items } = await SavedViewService.queryIssues(member, { scope: "all" });
    expect(items.map((i) => [i.id, i.readOnly ?? false])).toEqual([
      ["a", false],
      ["b", true], // a VIEWER reads, doesn't write
      ["c", true], // not a member at all
    ]);
  });

  it("marks nothing read-only for an org admin", async () => {
    repo.listIssues.mockResolvedValue([row("c", "p3")] as never);
    const { items } = await SavedViewService.queryIssues(admin, { scope: "all" });
    expect(items[0]!.readOnly).toBeUndefined();
    expect(repo.memberRoles).not.toHaveBeenCalled();
  });
});

describe("grouped read (BR-21, ADR-0099)", () => {
  it("orders assignee groups most-loaded first, Unassigned last, each read over the list's scope", async () => {
    repo.countIssues.mockResolvedValue(6 as never);
    repo.countByAssignee.mockResolvedValue([
      { assigneeId: null, _count: { _all: 3 } },
      { assigneeId: "u-b", _count: { _all: 1 } },
      { assigneeId: "u-a", _count: { _all: 2 } },
    ] as never);
    repo.listIssues.mockImplementation((async (_ids: string[], filter: { assigneeId?: string }) =>
      filter.assigneeId ? [row(`i-${filter.assigneeId}`, "p3", filter.assigneeId)] : [row("i-none", "p1")]) as never);
    const result = await SavedViewService.queryGroups(member, { scope: "all", due: "TODAY" }, "assignee");
    expect(result.groups.map((g) => [g.key, g.total])).toEqual([
      ["u-a", 2],
      ["u-b", 1],
      [null, 3],
    ]);
    expect(result).toMatchObject({ by: "assignee", more: 0, totalCount: 6, projectsInScope: 3 });
    // Every group reads the same projects, narrowed to its person.
    for (const call of repo.listIssues.mock.calls) expect(call[0]).toEqual({ activeProjectsOf: "org-1" });
    expect(repo.listIssues.mock.calls.map((c) => [c[1].assigneeId, c[1].unassigned, c[1].due])).toEqual([
      ["u-a", undefined, "TODAY"],
      ["u-b", undefined, "TODAY"],
      [undefined, true, "TODAY"],
    ]);
    // A non-member's rows are read-only here too.
    expect(result.groups[0]!.items[0]!.readOnly).toBe(true);
  });

  it("orders priority groups most urgent first", async () => {
    repo.countIssues.mockResolvedValue(3 as never);
    repo.countByPriority.mockResolvedValue([
      { priority: "LOW", _count: { _all: 1 } },
      { priority: "HIGHEST", _count: { _all: 2 } },
    ] as never);
    const result = await SavedViewService.queryGroups(member, {}, "priority");
    expect(result.groups.map((g) => g.key)).toEqual(["HIGHEST", "LOW"]);
    expect(repo.listIssues.mock.calls.map((c) => c[1].priority)).toEqual(["HIGHEST", "LOW"]);
  });

  it("reads at most MAX_KEYED_GROUPS groups and counts the rest (FILT-14)", async () => {
    repo.countIssues.mockResolvedValue(40 as never);
    repo.countByAssignee.mockResolvedValue(
      Array.from({ length: MAX_KEYED_GROUPS + 4 }, (_, i) => ({ assigneeId: `u-${i}`, _count: { _all: 1 } })) as never,
    );
    const result = await SavedViewService.queryGroups(member, {}, "assignee");
    expect(result.groups).toHaveLength(MAX_KEYED_GROUPS);
    expect(result.more).toBe(4);
    expect(repo.listIssues).toHaveBeenCalledTimes(MAX_KEYED_GROUPS);
  });

  it("reads the next batch of groups from groupOffset, in the first batch's order (FILT-14)", async () => {
    repo.countIssues.mockResolvedValue(100 as never);
    // Loads 100, 99, … so the order is by load, not by the rows' order here.
    const keyed = Array.from({ length: MAX_KEYED_GROUPS + 4 }, (_, i) => ({ assigneeId: `u-${i}`, _count: { _all: 100 - i } }));
    repo.countByAssignee.mockResolvedValue([...keyed].reverse() as never);
    const first = await SavedViewService.queryGroups(member, {}, "assignee");
    const next = await SavedViewService.queryGroups(member, {}, "assignee", undefined, { groupOffset: first.groups.length });
    expect(next.groups.map((g) => g.key)).toEqual(["u-30", "u-31", "u-32", "u-33"]);
    expect(next.more).toBe(0);
    expect([...first.groups, ...next.groups].map((g) => g.key)).toEqual(keyed.map((k) => k.assigneeId));
    // The second request reads only its own four groups' pages.
    expect(repo.listIssues).toHaveBeenCalledTimes(MAX_KEYED_GROUPS + 4);
  });

  it("groups past COUNT_CAP matches with exact group totals; the count line stays the flat list's (FILT-23)", async () => {
    repo.countIssues.mockResolvedValue((COUNT_CAP + 1) as never);
    repo.countByAssignee.mockResolvedValue([
      { assigneeId: "u-a", _count: { _all: 9000 } },
      { assigneeId: "u-b", _count: { _all: 6000 } },
    ] as never);
    const result = await SavedViewService.queryGroups(member, {}, "assignee");
    expect(result.groups.map((g) => [g.key, g.total])).toEqual([
      ["u-a", 9000],
      ["u-b", 6000],
    ]);
    // The count line is the groups' sum, capped as the flat list caps it: no second scan.
    expect(result).toMatchObject({ totalCount: COUNT_CAP, totalCountCapped: true });
    expect(repo.countIssues).not.toHaveBeenCalled();
  });

  it("returns no groups, and runs no query, when nothing is visible", async () => {
    repo.memberProjectIds.mockResolvedValue([] as never);
    const result = await SavedViewService.queryGroups(member, {}, "assignee");
    expect(result).toMatchObject({ groups: [], projectsInScope: 0, totalCount: 0 });
    expect(repo.countIssues).not.toHaveBeenCalled();
  });

  it("pages one group over the unnarrowed filter's scope, so a manager's group can't page past its count", async () => {
    // The person is the viewer's report: naming them in the filter would add
    // their projects (BR-2a). The group page must not.
    vi.mocked(PeopleVisibility.canViewUserWork).mockResolvedValue(true);
    repo.projectIdsWorkedIn.mockResolvedValue([{ id: "p9" }] as never);
    await SavedViewService.queryGroupPage(member, {}, "assignee", "u-report", undefined, { cursor: "c1", take: 25 });
    const [projectIds, filter, , page] = repo.listIssues.mock.calls[0]!;
    expect(projectIds).toEqual({ projectIds: ["p1", "p2"] });
    expect(filter).toMatchObject({ assigneeId: "u-report" });
    expect(page).toEqual({ cursor: "c1", take: 25 });
  });

  it("pages the Unassigned group by its key, and treats an unknown priority as an empty group", async () => {
    await SavedViewService.queryGroupPage(member, {}, "assignee", "none");
    expect(repo.listIssues.mock.calls[0]![1]).toMatchObject({ unassigned: true });
    expect(repo.listIssues.mock.calls[0]![1].assigneeId).toBeUndefined();
    vi.clearAllMocks();
    expect(await SavedViewService.queryGroupPage(member, {}, "priority", "URGENT")).toEqual({ items: [], nextCursor: null });
    expect(repo.listIssues).not.toHaveBeenCalled();
  });
});

describe("a group page under a person filter (ADR-0096 §4, BR-2a)", () => {
  it("records the management read for a report's group page, as the first page does", async () => {
    vi.mocked(PeopleVisibility.canViewUserWork).mockResolvedValue(true);
    repo.projectIdsWorkedIn.mockResolvedValue([{ id: "p9" }] as never);
    await SavedViewService.queryGroupPage(member, { assigneeId: "u-report" }, "priority", "HIGH");
    expect(ManagementViewAudit.record).toHaveBeenCalledWith(member, "u-report", "ISSUES");
    // The report's projects are in scope, the rows still theirs and HIGH.
    const [projectIds, filter] = repo.listIssues.mock.calls[0]!;
    expect(projectIds).toEqual({ projectIds: expect.arrayContaining(["p1", "p2", "p9"]) });
    expect(filter).toMatchObject({ assigneeId: "u-report", priority: "HIGH" });
  });

  it("answers a key the filter excludes with nothing, reading nobody's rows", async () => {
    vi.mocked(PeopleVisibility.canViewUserWork).mockResolvedValue(true);
    repo.projectIdsWorkedIn.mockResolvedValue([{ id: "p9" }] as never);
    const empty = { items: [], nextCursor: null };
    expect(await SavedViewService.queryGroupPage(member, { assigneeId: "u-report" }, "assignee", "u-other")).toEqual(empty);
    expect(await SavedViewService.queryGroupPage(member, { assigneeId: "u-report" }, "assignee", "none")).toEqual(empty);
    expect(await SavedViewService.queryGroupPage(member, { unassigned: true }, "assignee", "u-other")).toEqual(empty);
    expect(await SavedViewService.queryGroupPage(member, { priority: "HIGH" }, "priority", "LOW")).toEqual(empty);
    expect(repo.listIssues).not.toHaveBeenCalled();
    expect(repo.projectIdsWorkedIn).not.toHaveBeenCalled();

    // The filter's own person is its one group.
    await SavedViewService.queryGroupPage(member, { assigneeId: "u-report" }, "assignee", "u-report");
    expect(repo.listIssues.mock.calls[0]![1]).toMatchObject({ assigneeId: "u-report" });
  });
});

describe("a grouped search reads a smaller batch of groups (FILT-30)", () => {
  const people = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ assigneeId: `u-${String(i).padStart(2, "0")}`, _count: { _all: 100 - i } }));

  it("reads SEARCH_GROUP_BATCH groups' pages under a search and counts the rest", async () => {
    repo.countByAssignee.mockResolvedValue(people(MAX_KEYED_GROUPS + 4) as never);
    const result = await SavedViewService.queryGroups(member, { search: "login" }, "assignee");
    expect(result.groups).toHaveLength(SEARCH_GROUP_BATCH);
    expect(result.more).toBe(MAX_KEYED_GROUPS + 4 - SEARCH_GROUP_BATCH);
    expect(repo.listIssues).toHaveBeenCalledTimes(SEARCH_GROUP_BATCH);
    // Totals still cover every group, read or not.
    expect(result.totalCount).toBe(people(MAX_KEYED_GROUPS + 4).reduce((s, p) => s + p._count._all, 0));
  });

  it("Show more continues ten at a time, and the batches join up to the unsearched order", async () => {
    repo.countByAssignee.mockResolvedValue(people(25) as never);
    const keys: (string | null)[] = [];
    let offset = 0;
    for (;;) {
      const batch = await SavedViewService.queryGroups(member, { search: "login" }, "assignee", undefined, { groupOffset: offset });
      keys.push(...batch.groups.map((g) => g.key));
      offset += batch.groups.length;
      if (batch.more === 0) break;
    }
    const whole = await SavedViewService.queryGroups(member, {}, "assignee");
    expect(keys).toEqual(whole.groups.map((g) => g.key));
  });
});

describe("the project count is read only under the count cap (PERF-28)", () => {
  it("skips the per-project groupBy past COUNT_CAP on the flat list and says null", async () => {
    repo.countIssues.mockResolvedValue((COUNT_CAP + 1) as never);
    const result = await SavedViewService.queryIssues(member, {});
    expect(result).toMatchObject({ totalCountCapped: true, projectsMatched: null, projectsInScope: 2 });
    expect(repo.matchedProjectCount).not.toHaveBeenCalled();
  });

  it("reads it at or under the cap", async () => {
    repo.countIssues.mockResolvedValue(COUNT_CAP as never);
    repo.matchedProjectCount.mockResolvedValue(2 as never);
    const result = await SavedViewService.queryIssues(member, {});
    expect(result).toMatchObject({ totalCountCapped: false, projectsMatched: 2 });
    expect(repo.matchedProjectCount).toHaveBeenCalledTimes(1);
  });

  it("needs no read for no matches, or for one project in scope", async () => {
    repo.countIssues.mockResolvedValue(0 as never);
    expect((await SavedViewService.queryIssues(member, {})).projectsMatched).toBe(0);
    repo.countIssues.mockResolvedValue((COUNT_CAP + 1) as never);
    expect((await SavedViewService.queryIssues(member, { projectIds: ["p1"] })).projectsMatched).toBe(1);
    expect(repo.matchedProjectCount).not.toHaveBeenCalled();
  });

  it("does the same on the grouped read, from the groups' sum", async () => {
    repo.countByAssignee.mockResolvedValue([
      { assigneeId: "u-a", _count: { _all: 9000 } },
      { assigneeId: "u-b", _count: { _all: 6000 } },
    ] as never);
    expect((await SavedViewService.queryGroups(member, {}, "assignee")).projectsMatched).toBeNull();
    expect(repo.matchedProjectCount).not.toHaveBeenCalled();
    repo.countByAssignee.mockResolvedValue([{ assigneeId: "u-a", _count: { _all: 9000 } }] as never);
    repo.matchedProjectCount.mockResolvedValue(2 as never);
    expect((await SavedViewService.queryGroups(member, {}, "assignee")).projectsMatched).toBe(2);
    expect(repo.matchedProjectCount).toHaveBeenCalledTimes(1);
  });
});

describe("a view remembers its grouping (ADR-0099)", () => {
  const stored = {
    id: "v1",
    name: "Due today",
    filter: { due: "TODAY" },
    sort: "UPDATED_DESC",
    visibility: "PRIVATE",
    ownerId: "u-member",
    owner: { id: "u-member", name: "M", avatarUrl: null },
  };

  it("stores the grouping on create, null when none is given", async () => {
    repo.create.mockResolvedValue({ ...stored, group: "ASSIGNEE" } as never);
    const view = await SavedViewService.create(member, { name: "Due today", filter: {}, sort: "UPDATED_DESC", visibility: "PRIVATE", group: "assignee" });
    expect(repo.create.mock.calls[0]![0]).toMatchObject({ group: "assignee" });
    expect(view.group).toBe("assignee");
    repo.create.mockResolvedValue({ ...stored, group: null } as never);
    const flat = await SavedViewService.create(member, { name: "Flat", filter: {}, sort: "UPDATED_DESC", visibility: "PRIVATE" });
    expect(repo.create.mock.calls[1]![0]).toMatchObject({ group: null });
    expect(flat.group).toBeNull();
  });

  it("changes or clears the grouping on update", async () => {
    repo.findById.mockResolvedValue({ ...stored, group: "PRIORITY" } as never);
    repo.update.mockResolvedValue({ ...stored, group: null } as never);
    const view = await SavedViewService.update(member, "v1", { group: null });
    expect(repo.update.mock.calls[0]![1]).toMatchObject({ group: null });
    expect(view.group).toBeNull();
    expect((await SavedViewService.get(member, "v1")).group).toBe("priority");
  });
});
