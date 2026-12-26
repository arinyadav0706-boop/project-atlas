import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConflictError, ForbiddenError, NotFoundError } from "@/shared/lib/errors";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import { SavedViewRepository } from "@/features/saved-views/repositories/saved-view.repository";
import { COUNT_CAP } from "@/features/saved-views/types/saved-view.types";
import type { Actor } from "@/shared/types/actor";

// No timesheet policy: the organization's clock is UTC (ADR-0095).
vi.mock("@/shared/lib/org-day.repository", () => ({
  OrgDayRepository: { policyZones: async () => [] },
}));
vi.mock("@/features/saved-views/repositories/saved-view.repository", async (orig) => {
  const actual = await orig<typeof import("@/features/saved-views/repositories/saved-view.repository")>();
  return {
    ...actual,
    SavedViewRepository: {
      memberProjectIds: vi.fn(),
      allProjectIds: vi.fn(),
      listIssues: vi.fn(),
      countIssues: vi.fn(),
      matchedProjectCount: vi.fn(),
      assigneeOptions: vi.fn(),
      listViews: vi.fn(),
      findById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      softDelete: vi.fn(),
    },
  };
});

const repo = vi.mocked(SavedViewRepository);

const member: Actor = {
  userId: "u-member",
  organizationId: "org-1",
  orgRole: "MEMBER",
} as Actor;

const admin: Actor = {
  userId: "u-admin",
  organizationId: "org-1",
  orgRole: "ADMIN",
} as Actor;

beforeEach(() => {
  vi.clearAllMocks();
  repo.memberProjectIds.mockResolvedValue([
    { projectId: "p1" },
    { projectId: "p2" },
  ] as never);
  repo.allProjectIds.mockResolvedValue([
    { id: "p1" },
    { id: "p2" },
    { id: "p3" },
  ] as never);
  repo.listIssues.mockResolvedValue([] as never);
  repo.countIssues.mockResolvedValue(0 as never);
  repo.matchedProjectCount.mockResolvedValue(0 as never);
  repo.assigneeOptions.mockResolvedValue([] as never);
});

// ADR-0040 §1 — the one rule that makes a shared view safe.
describe("project scope", () => {
  it("queries only the projects the member belongs to", async () => {
    await SavedViewService.queryIssues(member, {});
    // Positional arg 0 is the resolved scope; the rest (filter, sort, paging,
    // custom-field predicates) are asserted elsewhere.
    expect(repo.listIssues.mock.calls[0]![0]).toEqual(["p1", "p2"]);
  });

  // ADR-0043 §2 — the client sends field ids, never types. With no predicates
  // the resolver short-circuits and the definitions are never read.
  it("passes an empty predicate list when the filter has no custom fields", async () => {
    await SavedViewService.queryIssues(member, {});
    expect(repo.listIssues.mock.calls[0]![4]).toEqual([]);
  });

  it("gives an org admin every project in their org", async () => {
    await SavedViewService.queryIssues(admin, {});
    expect(repo.listIssues.mock.calls[0]![0]).toEqual(["p1", "p2", "p3"]);
  });

  it("treats the filter's projectIds as a narrowing, never a widening", async () => {
    // p3 exists, but this member is not in it. Asking for it must not grant it.
    await SavedViewService.queryIssues(member, { projectIds: ["p2", "p3"] });
    expect(repo.listIssues.mock.calls[0]![0]).toEqual(["p2"]);
  });

  it("returns an empty result, and runs no query, when nothing is visible", async () => {
    repo.memberProjectIds.mockResolvedValue([] as never);
    const result = await SavedViewService.queryIssues(member, {});
    expect(result).toEqual({
      items: [],
      nextCursor: null,
      projectsInScope: 0,
      projectsMatched: 0,
      totalCount: 0,
      totalCountCapped: false,
    });
    expect(repo.listIssues).not.toHaveBeenCalled();
    // The count is skipped too — `projectId IN ()` should not reach Postgres
    // from either query.
    expect(repo.countIssues).not.toHaveBeenCalled();
  });

  it("returns empty when a view names only projects the viewer cannot see (BR-3)", async () => {
    const result = await SavedViewService.queryIssues(member, { projectIds: ["p3"] });
    expect(result.projectsInScope).toBe(0);
    expect(repo.listIssues).not.toHaveBeenCalled();
  });
});

describe("pagination", () => {
  const row = (id: string) => ({
    id,
    key: `K-${id}`,
    title: id,
    type: "TASK",
    status: "TODO",
    priority: "MEDIUM",
    storyPoints: null,
    dueDate: null,
    updatedAt: new Date("2026-01-01"),
    createdAt: new Date("2025-12-01"),
    version: 0,
    projectId: "p1",
    project: { key: "P1", name: "One" },
    assignee: null,
  });

  it("caps the page and reports the next cursor from the last kept row", async () => {
    // take+1 rows come back; the extra one only signals "there is more".
    repo.listIssues.mockResolvedValue([row("a"), row("b"), row("c")] as never);
    const result = await SavedViewService.queryIssues(member, {}, "UPDATED_DESC", { take: 2 });
    expect(result.items.map((i) => i.id)).toEqual(["a", "b"]);
    expect(result.nextCursor).toBe("b");
  });

  it("reports no next cursor on the last page", async () => {
    repo.listIssues.mockResolvedValue([row("a")] as never);
    const result = await SavedViewService.queryIssues(member, {}, "UPDATED_DESC", { take: 2 });
    expect(result.nextCursor).toBeNull();
  });

  it("clamps take to the maximum page size (BR-9)", async () => {
    await SavedViewService.queryIssues(member, {}, "UPDATED_DESC", { take: 5000 });
    expect(repo.listIssues.mock.calls[0]![3]).toMatchObject({ take: 100 });
  });
});

// BR-9a — the denominator in "1–50 of 7,300".
describe("result count", () => {
  it("reports the count the repository returns", async () => {
    repo.countIssues.mockResolvedValue(284 as never);
    const result = await SavedViewService.queryIssues(member, {});
    expect(result.totalCount).toBe(284);
    expect(result.totalCountCapped).toBe(false);
  });

  it("counts with the SAME scope, filter and predicates as the list query", async () => {
    // The one property that makes a count trustworthy: it cannot describe a
    // different set from the rows beside it. Both calls are asserted against
    // each other rather than against literals, so a future argument added to
    // one and forgotten on the other fails here.
    const filter = { type: "BUG" as const, search: "timeout" };
    await SavedViewService.queryIssues(member, filter);
    const list = repo.listIssues.mock.calls[0]!;
    const count = repo.countIssues.mock.calls[0]!;
    expect(count[0]).toEqual(list[0]); // project scope
    expect(count[1]).toEqual(list[1]); // filter
    expect(count[3]).toEqual(list[4]); // resolved custom-field predicates
  });

  it("asks for cap + 1 so 'exactly the cap' is distinguishable from 'more'", async () => {
    await SavedViewService.queryIssues(member, {});
    expect(repo.countIssues.mock.calls[0]![2]).toBe(COUNT_CAP + 0);
  });

  it("reports an exact count when the matches land ON the cap", async () => {
    repo.countIssues.mockResolvedValue(COUNT_CAP as never);
    const result = await SavedViewService.queryIssues(member, {});
    expect(result.totalCount).toBe(COUNT_CAP);
    expect(result.totalCountCapped).toBe(false);
  });

  it("caps, and says so, when there is at least one more than the cap", async () => {
    repo.countIssues.mockResolvedValue((COUNT_CAP + 1) as never);
    const result = await SavedViewService.queryIssues(member, {});
    expect(result.totalCount).toBe(COUNT_CAP);
    // The UI renders "10,000+" off this flag; without it the page count would
    // be computed from a floor and would name a last page that is not last.
    expect(result.totalCountCapped).toBe(true);
  });
});

describe("view access", () => {
  const view = (over: Record<string, unknown> = {}) => ({
    id: "v1",
    name: "Mine",
    filter: {},
    sort: "UPDATED_DESC",
    visibility: "PRIVATE",
    ownerId: "u-member",
    owner: { id: "u-member", name: "Member" },
    ...over,
  });

  it("hides someone else's private view as not-found, not forbidden", async () => {
    repo.findById.mockResolvedValue(view({ ownerId: "someone-else" }) as never);
    // A 403 would confirm the view exists; 404 does not.
    await expect(SavedViewService.get(member, "v1")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("lets anyone in the org read a shared view", async () => {
    repo.findById.mockResolvedValue(
      view({ ownerId: "other", visibility: "SHARED", owner: { id: "other", name: "O" } }) as never,
    );
    const dto = await SavedViewService.get(member, "v1");
    expect(dto.canEdit).toBe(false);
  });

  it("refuses a non-owner editing a shared view (BR-5)", async () => {
    repo.findById.mockResolvedValue(
      view({ ownerId: "other", visibility: "SHARED", owner: { id: "other", name: "O" } }) as never,
    );
    await expect(
      SavedViewService.update(member, "v1", { name: "Hijacked" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("lets an org admin edit anyone's view", async () => {
    repo.findById.mockResolvedValue(
      view({ ownerId: "other", visibility: "SHARED", owner: { id: "other", name: "O" } }) as never,
    );
    repo.update.mockResolvedValue(view({ name: "Renamed" }) as never);
    await expect(SavedViewService.update(admin, "v1", { name: "Renamed" })).resolves.toBeTruthy();
  });

  it("translates the unique-name violation into a conflict (BR-10)", async () => {
    repo.create.mockRejectedValue(Object.assign(new Error("dup"), { code: "P2002" }));
    await expect(
      SavedViewService.create(member, {
        name: "Mine",
        filter: {},
        sort: "UPDATED_DESC",
        visibility: "PRIVATE",
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });
});

// BR-8: a view whose stored filter has rotted must still open, or its owner has
// no way to repair it.
describe("corrupt stored filter", () => {
  it("opens with an empty filter and a flag rather than throwing", async () => {
    repo.findById.mockResolvedValue({
      id: "v1",
      name: "Rotted",
      filter: { status: "NOT_A_STATUS", nonsense: 12 },
      sort: "UPDATED_DESC",
      visibility: "PRIVATE",
      ownerId: "u-member",
      owner: { id: "u-member", name: "Member" },
    } as never);

    const dto = await SavedViewService.get(member, "v1");
    expect(dto.filterCorrupt).toBe(true);
    expect(dto.filter).toEqual({});
  });

  it("strips unknown keys from a filter that is otherwise valid", async () => {
    repo.findById.mockResolvedValue({
      id: "v1",
      name: "Extra",
      filter: { status: "TODO", legacyField: "gone" },
      sort: "UPDATED_DESC",
      visibility: "PRIVATE",
      ownerId: "u-member",
      owner: { id: "u-member", name: "Member" },
    } as never);

    const dto = await SavedViewService.get(member, "v1");
    expect(dto.filterCorrupt).toBe(false);
    expect(dto.filter).toEqual({ status: "TODO" });
  });
});

// ADR-0069 §2 — the panel's numbers use the list's scope and cap.
describe("countFilters (BR-16)", () => {
  it("counts each filter over the caller's scope, narrowed by its projects", async () => {
    repo.countIssues.mockResolvedValueOnce(12 as never).mockResolvedValueOnce(3 as never);
    const counts = await SavedViewService.countFilters(member, [{}, { projectIds: ["p2", "p9"] }]);
    expect(counts).toEqual([
      { count: 12, capped: false },
      { count: 3, capped: false },
    ]);
    expect(repo.countIssues.mock.calls[0]![0]).toEqual(["p1", "p2"]);
    // p9 is not the member's: a view narrows, never widens (BR-1).
    expect(repo.countIssues.mock.calls[1]![0]).toEqual(["p2"]);
    expect(repo.memberProjectIds).toHaveBeenCalledTimes(1);
  });

  it("reports the cap rather than the overshoot", async () => {
    repo.countIssues.mockResolvedValue(10_001 as never);
    expect(await SavedViewService.countFilters(member, [{}])).toEqual([
      { count: 10_000, capped: true },
    ]);
  });

  it("does not count a view whose projects are all out of reach", async () => {
    expect(await SavedViewService.countFilters(member, [{ projectIds: ["p9"] }])).toEqual([
      { count: 0, capped: false },
    ]);
    expect(repo.countIssues).not.toHaveBeenCalled();
  });
});

describe("assigneeOptions (BR-18)", () => {
  it("offers a member the people in their projects", async () => {
    await SavedViewService.assigneeOptions(member);
    expect(repo.assigneeOptions).toHaveBeenCalledWith("org-1", ["p1", "p2"]);
  });

  it("offers an org admin everyone active in the org", async () => {
    await SavedViewService.assigneeOptions(admin);
    expect(repo.assigneeOptions).toHaveBeenCalledWith("org-1", "ALL");
  });

  it("offers nobody to someone in no project", async () => {
    repo.memberProjectIds.mockResolvedValue([] as never);
    expect(await SavedViewService.assigneeOptions(member)).toEqual([]);
    expect(repo.assigneeOptions).not.toHaveBeenCalled();
  });
});
