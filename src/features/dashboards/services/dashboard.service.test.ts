import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, NotFoundError, ValidationError } from "@/shared/lib/errors";
import { DashboardService } from "@/features/dashboards/services/dashboard.service";
import { DashboardRepository } from "@/features/dashboards/repositories/dashboard.repository";
import { SavedViewRepository } from "@/features/saved-views/repositories/saved-view.repository";
import { DeliveryService } from "@/features/reports/services/delivery.service";
import type { DeliveryDto } from "@/features/reports/types/delivery.types";
import type { Actor } from "@/shared/types/actor";
import { PeopleVisibility } from "@/features/authorization/services/people-visibility.service";
import { ManagementViewAudit } from "@/features/authorization/services/management-view-audit.service";

// The service adds the organization's today to every filter it reads with (ADR-0095).
const TODAY = expect.any(String);
const ZONE = expect.any(String);

// No timesheet policy: the organization's clock is UTC (ADR-0095).
vi.mock("@/shared/lib/org-day.repository", () => ({
  OrgDayRepository: { policyZones: async () => [] },
}));
vi.mock("@/features/dashboards/repositories/dashboard.repository", () => ({
  DashboardRepository: {
    list: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    setWidgets: vi.fn(),
    countIssues: vi.fn(),
    groupIssues: vi.fn(),
    countByAssigneeAcross: vi.fn(),
    listIssues: vi.fn(),
    usersByIds: vi.fn(),
  },
}));
vi.mock("@/features/saved-views/repositories/saved-view.repository", () => ({
  SavedViewRepository: {
    findVisibleByIds: vi.fn(),
    memberProjectIds: vi.fn(),
    allProjectIds: vi.fn(),
    countActiveProjects: vi.fn(),
    activeProjectIdsAmong: vi.fn(),
    projectIdsWorkedIn: vi.fn(),
  },
}));
// The Issues list's manager reach (22_saved_views BR-2a) is the real one; only
// who manages whom is stubbed.
vi.mock("@/features/authorization/services/people-visibility.service", () => ({
  OrgWide: { WORK: "MANAGE_TEAMS", TIME: "VIEW_TIME_REPORTS" },
  PeopleVisibility: { scope: vi.fn(), canViewUserWork: vi.fn() },
}));
vi.mock("@/features/authorization/services/management-view-audit.service", () => ({
  ManagementViewAudit: { record: vi.fn() },
}));
vi.mock("@/features/reports/services/delivery.service", () => ({
  DeliveryService: { get: vi.fn(), choices: vi.fn() },
}));
vi.mock("@/features/custom-fields/services/custom-field.service", () => ({
  CustomFieldService: { resolvePredicates: async () => [] },
}));

const repo = vi.mocked(DashboardRepository);
const views = vi.mocked(SavedViewRepository);
const delivery = vi.mocked(DeliveryService);
const people = vi.mocked(PeopleVisibility);
const audit = vi.mocked(ManagementViewAudit);

const member = { userId: "u1", organizationId: "org-1", orgRole: "MEMBER" } as Actor;
const admin = { userId: "u-admin", organizationId: "org-1", orgRole: "ADMIN" } as Actor;

function widget(over: Record<string, unknown> = {}) {
  return {
    id: "w1",
    title: "Open",
    type: "STAT",
    width: "SMALL",
    position: 0,
    filter: {},
    savedViewId: null,
    savedView: null,
    breakdownBy: null,
    ...over,
  };
}

function dashboard(over: Record<string, unknown> = {}) {
  return {
    id: "d1",
    name: "Mine",
    visibility: "PRIVATE",
    ownerId: "u1",
    owner: { id: "u1", name: "Me" },
    widgets: [widget()],
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  repo.findById.mockResolvedValue(dashboard() as never);
  repo.countIssues.mockResolvedValue(7 as never);
  repo.groupIssues.mockResolvedValue([] as never);
  repo.listIssues.mockResolvedValue([] as never);
  repo.usersByIds.mockResolvedValue([] as never);
  views.findVisibleByIds.mockResolvedValue([] as never);
  views.memberProjectIds.mockResolvedValue([
    { projectId: "p1" },
    { projectId: "p2" },
  ] as never);
  views.allProjectIds.mockResolvedValue([
    { id: "p1" },
    { id: "p2" },
    { id: "p3" },
  ] as never);
  views.countActiveProjects.mockResolvedValue(3 as never);
  views.activeProjectIdsAmong.mockImplementation((async (_org: string, ids: string[]) =>
    ["p1", "p2", "p3"].filter((id) => ids.includes(id)).map((id) => ({ id }))) as never);
  repo.countByAssigneeAcross.mockResolvedValue([] as never);
  views.projectIdsWorkedIn.mockResolvedValue([] as never);
  people.scope.mockResolvedValue({ orgWide: false, teamIds: new Set(), reports: new Set() });
  people.canViewUserWork.mockResolvedValue(false);
});

// ADR-0044 §2 / BR-3 — the same rule as saved views, carried over unchanged.
describe("results are scoped to the viewer", () => {
  it("counts only within the member's projects", async () => {
    await DashboardService.data(member, "d1");
    expect(repo.countIssues.mock.calls[0]![0]).toEqual({ projectIds: ["p1", "p2"] });
  });

  it("gives an org admin their whole org", async () => {
    repo.findById.mockResolvedValue(dashboard({ ownerId: "u-admin" }) as never);
    await DashboardService.data(admin, "d1");
    expect(repo.countIssues.mock.calls[0]![0]).toEqual({ activeProjectsOf: "org-1" });
  });

  it("treats a widget's projectIds as a narrowing, never a widening", async () => {
    repo.findById.mockResolvedValue(
      dashboard({ widgets: [widget({ filter: { projectIds: ["p2", "p3"] } })] }) as never,
    );
    // p3 exists but this member is not in it.
    await DashboardService.data(member, "d1");
    expect(repo.countIssues.mock.calls[0]![0]).toEqual({ projectIds: ["p2"] });
  });

  it("returns an empty widget, and runs no query, when nothing is visible", async () => {
    views.memberProjectIds.mockResolvedValue([] as never);
    const [data] = await DashboardService.data(member, "d1");
    expect(data).toMatchObject({ kind: "stat", count: 0, projectsInScope: 0 });
    expect(repo.countIssues).not.toHaveBeenCalled();
  });

  it("resolves the project scope ONCE for the whole dashboard", async () => {
    repo.findById.mockResolvedValue(
      dashboard({ widgets: [widget({ id: "a" }), widget({ id: "b" }), widget({ id: "c" })] }) as never,
    );
    await DashboardService.data(member, "d1");
    expect(views.memberProjectIds).toHaveBeenCalledTimes(1);
    expect(repo.countIssues).toHaveBeenCalledTimes(3);
  });
});

// FILT-21 / ADR-0098 — a card counts with the scope its link opens with.
describe("a card whose filter reads every active project", () => {
  it("counts every active project for a member, not only theirs", async () => {
    repo.findById.mockResolvedValue(dashboard({ widgets: [widget({ filter: { scope: "all" } })] }) as never);
    const [data] = await DashboardService.data(member, "d1");
    expect(repo.countIssues.mock.calls[0]![0]).toEqual({ activeProjectsOf: "org-1" });
    expect(data).toMatchObject({ projectsInScope: 3, filter: { scope: "all" } });
  });

  it("follows a saved view saved from a report", async () => {
    repo.findById.mockResolvedValue(
      dashboard({ widgets: [widget({ savedViewId: "v1", savedView: { id: "v1", name: "Finished" } })] }) as never,
    );
    views.findVisibleByIds.mockResolvedValue([
      { id: "v1", name: "Finished", filter: { scope: "all", status: "DONE" }, visibility: "PRIVATE", ownerId: "u1", owner: { id: "u1", name: "Me" }, sort: "UPDATED_DESC" },
    ] as never);
    await DashboardService.data(member, "d1");
    expect(repo.countIssues.mock.calls[0]![0]).toEqual({ activeProjectsOf: "org-1" });
  });

  it("still narrows to the card's own projects, and reads the org's projects once", async () => {
    repo.findById.mockResolvedValue(
      dashboard({
        widgets: [
          widget({ id: "a", filter: { scope: "all", projectIds: ["p3"] } }),
          widget({ id: "b", filter: { scope: "all" } }),
          widget({ id: "c" }),
        ],
      }) as never,
    );
    await DashboardService.data(member, "d1");
    expect(repo.countIssues.mock.calls.map((c) => c[0])).toEqual([
      { projectIds: ["p3"] },
      { activeProjectsOf: "org-1" },
      { projectIds: ["p1", "p2"] },
    ]);
    expect(views.countActiveProjects).toHaveBeenCalledTimes(1);
  });

  it("reads no extra projects when no card asks for them", async () => {
    await DashboardService.data(member, "d1");
    expect(views.countActiveProjects).not.toHaveBeenCalled();
  });
});

// BR-5 — the failure mode that matters: unfiltered is a WIDER set than intended.
describe("a widget pointing at a saved view", () => {
  it("reads the view's filter live", async () => {
    repo.findById.mockResolvedValue(
      dashboard({
        widgets: [widget({ savedViewId: "v1", savedView: { id: "v1", name: "Bugs" } })],
      }) as never,
    );
    views.findVisibleByIds.mockResolvedValue([
      { id: "v1", name: "Bugs", filter: { type: "BUG" }, visibility: "SHARED", ownerId: "other", owner: { id: "other", name: "O" }, sort: "UPDATED_DESC" },
    ] as never);

    const [data] = await DashboardService.data(member, "d1");
    expect(repo.countIssues.mock.calls[0]![1]).toEqual({ type: "BUG", today: TODAY, timeZone: ZONE });
    // And says so: the card's "Open" link is built from this. The widget's own
    // filter is {} here, which linked to every issue.
    expect(data).toMatchObject({ filter: { type: "BUG" } });
  });

  it("renders unavailable — not unfiltered — when the view is not visible", async () => {
    repo.findById.mockResolvedValue(
      dashboard({ widgets: [widget({ savedViewId: "gone" })] }) as never,
    );
    views.findVisibleByIds.mockResolvedValue([] as never);

    const [data] = await DashboardService.data(member, "d1");
    expect(data).toMatchObject({ kind: "unavailable" });
    // The important half: it must NOT have run an unfiltered count.
    expect(repo.countIssues).not.toHaveBeenCalled();
  });
});

// BR-10 — a 200-person org must not render 200 bars.
describe("breakdown slices", () => {
  const groups = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ status: `S${i}`, _count: { _all: n - i } }));

  beforeEach(() => {
    repo.findById.mockResolvedValue(
      dashboard({ widgets: [widget({ type: "BREAKDOWN", breakdownBy: "STATUS" })] }) as never,
    );
  });

  it("labels known enum values for humans", async () => {
    repo.groupIssues.mockResolvedValue([
      { status: "IN_PROGRESS", _count: { _all: 3 } },
      { status: "TODO", _count: { _all: 5 } },
    ] as never);
    const [data] = await DashboardService.data(member, "d1");
    expect(data).toMatchObject({
      kind: "breakdown",
      slices: [
        { label: "To do", count: 5 },
        { label: "In progress", count: 3 },
      ],
      total: 8,
    });
  });

  it("caps at 12 and collapses the rest into Other, keeping the total honest", async () => {
    repo.groupIssues.mockResolvedValue(groups(20) as never);
    const [data] = await DashboardService.data(member, "d1");
    const breakdown = data as { slices: { label: string; count: number }[]; total: number };
    expect(breakdown.slices).toHaveLength(13);
    expect(breakdown.slices.at(-1)!.label).toBe("Other (8)");
    // The visible slices must still sum to everything counted, or the chart lies.
    const summed = breakdown.slices.reduce((s, x) => s + x.count, 0);
    expect(summed).toBe(breakdown.total);
    expect(summed).toBe(groups(20).reduce((s, g) => s + g._count._all, 0));
  });

  it("names a null group rather than showing a blank slice", async () => {
    repo.findById.mockResolvedValue(
      dashboard({ widgets: [widget({ type: "BREAKDOWN", breakdownBy: "ASSIGNEE" })] }) as never,
    );
    repo.groupIssues.mockResolvedValue([{ assigneeId: null, _count: { _all: 4 } }] as never);
    const [data] = await DashboardService.data(member, "d1");
    expect((data as { slices: { label: string }[] }).slices[0]!.label).toBe("Unassigned");
  });
});

describe("access", () => {
  it("hides someone else's private dashboard as not-found", async () => {
    repo.findById.mockResolvedValue(dashboard({ ownerId: "other" }) as never);
    await expect(DashboardService.get(member, "d1")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("lets anyone in the org read a shared dashboard, read-only", async () => {
    repo.findById.mockResolvedValue(
      dashboard({ ownerId: "other", visibility: "SHARED", owner: { id: "other", name: "O" } }) as never,
    );
    expect((await DashboardService.get(member, "d1")).canEdit).toBe(false);
  });

  it("refuses a non-owner editing a shared dashboard (BR-2)", async () => {
    repo.findById.mockResolvedValue(
      dashboard({ ownerId: "other", visibility: "SHARED", owner: { id: "other", name: "O" } }) as never,
    );
    await expect(
      DashboardService.update(member, "d1", { name: "Hijacked" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("lets an org admin edit anyone's dashboard", async () => {
    repo.findById.mockResolvedValue(
      dashboard({ ownerId: "other", visibility: "SHARED", owner: { id: "other", name: "O" } }) as never,
    );
    repo.update.mockResolvedValue(dashboard({ name: "Renamed" }) as never);
    await expect(DashboardService.update(admin, "d1", { name: "Renamed" })).resolves.toBeTruthy();
  });
});

// BR-4 — a widget carries one source, not both.
describe("saving widgets", () => {
  it("drops the inline filter when the widget points at a view", async () => {
    repo.setWidgets.mockResolvedValue([] as never);
    await DashboardService.setWidgets(member, "d1", {
      widgets: [
        {
          title: "Bugs",
          type: "STAT",
          width: "SMALL",
          filter: { type: "BUG" },
          savedViewId: "v1",
        },
      ],
    });
    expect(repo.setWidgets.mock.calls[0]![1][0]).toMatchObject({
      savedViewId: "v1",
      filter: {},
    });
  });

  // Ids key the batched data response, so a reorder must not recreate rows —
  // every card would blank while it refetched.
  it("forwards an existing widget's id so a save updates it in place", async () => {
    repo.setWidgets.mockResolvedValue([] as never);
    await DashboardService.setWidgets(member, "d1", {
      widgets: [{ id: "w1", title: "Open", type: "STAT", width: "SMALL", filter: {} }],
    });
    expect(repo.setWidgets.mock.calls[0]![1][0]).toMatchObject({ id: "w1" });
  });

  it("keeps the inline filter when there is no view", async () => {
    repo.setWidgets.mockResolvedValue([] as never);
    await DashboardService.setWidgets(member, "d1", {
      widgets: [{ title: "Bugs", type: "STAT", width: "SMALL", filter: { type: "BUG" } }],
    });
    expect(repo.setWidgets.mock.calls[0]![1][0]).toMatchObject({ filter: { type: "BUG" } });
  });
});

// BR-13 — a list card's order.
describe("list sort", () => {
  it("keeps a sort only on a list with its own filter", async () => {
    repo.setWidgets.mockResolvedValue([] as never);
    await DashboardService.setWidgets(member, "d1", {
      widgets: [
        { title: "Oldest", type: "LIST", width: "SMALL", filter: {}, sort: "CREATED_ASC" },
        { title: "On a view", type: "LIST", width: "SMALL", filter: {}, savedViewId: "v1", sort: "CREATED_ASC" },
        { title: "A number", type: "STAT", width: "SMALL", filter: {}, sort: "CREATED_ASC" },
      ],
    });
    const saved = repo.setWidgets.mock.calls[0]![1];
    expect(saved.map((w) => w.sort)).toEqual(["CREATED_ASC", null, null]);
  });

  it("lists in the card's own order, recently updated when it has none", async () => {
    repo.findById.mockResolvedValue(
      dashboard({
        widgets: [
          widget({ id: "a", type: "LIST", sort: "CREATED_ASC" }),
          widget({ id: "b", type: "LIST", sort: null }),
        ],
      }) as never,
    );
    await DashboardService.data(member, "d1");
    expect(repo.listIssues.mock.calls.map((c) => c[4])).toEqual(["CREATED_ASC", "UPDATED_DESC"]);
  });

  it("follows the saved view's sort, read live", async () => {
    repo.findById.mockResolvedValue(
      dashboard({ widgets: [widget({ type: "LIST", savedViewId: "v1" })] }) as never,
    );
    views.findVisibleByIds.mockResolvedValue([
      { id: "v1", name: "Due", filter: {}, sort: "DUE_DATE_ASC", visibility: "PRIVATE", ownerId: "u1", owner: { id: "u1", name: "Me" } },
    ] as never);
    await DashboardService.data(member, "d1");
    expect(repo.listIssues.mock.calls[0]![4]).toBe("DUE_DATE_ASC");
  });
});

describe("assignee slices", () => {
  it("carry the person's avatar beside their name", async () => {
    repo.findById.mockResolvedValue(
      dashboard({ widgets: [widget({ type: "BREAKDOWN", breakdownBy: "ASSIGNEE" })] }) as never,
    );
    repo.groupIssues.mockResolvedValue([
      { assigneeId: "u9", _count: { _all: 4 } },
      { assigneeId: null, _count: { _all: 2 } },
    ] as never);
    repo.usersByIds.mockResolvedValue([{ id: "u9", name: "Priya", avatarUrl: "/a/u9.png" }] as never);

    const [data] = await DashboardService.data(member, "d1");
    expect(data).toMatchObject({
      slices: [
        { label: "Priya", count: 4, avatarUrl: "/a/u9.png" },
        { label: "Unassigned", count: 2, avatarUrl: null },
      ],
    });
  });
});

// DSH-24 — a card counts what the list it opens counts, manager reach included.
describe("a manager's cards use the list's reach (DSH-24)", () => {
  it("a card filtered to a report reads that person's projects and records one management read", async () => {
    people.canViewUserWork.mockResolvedValue(true);
    views.projectIdsWorkedIn.mockResolvedValue([{ id: "p2" }, { id: "p9" }] as never);
    repo.findById.mockResolvedValue(
      dashboard({
        widgets: [
          widget({ id: "w1", filter: { assigneeId: "rep" } }),
          widget({ id: "w2", type: "LIST", filter: { assigneeId: "rep", openOnly: true } }),
        ],
      }) as never,
    );
    const [stat] = await DashboardService.data(member, "d1");
    expect(repo.countIssues.mock.calls[0]![0]).toEqual({ projectIds: ["p1", "p2", "p9"] });
    expect(stat).toMatchObject({ kind: "stat", projectsInScope: 3 });
    expect(audit.record).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledWith(member, "rep", "ISSUES");
    // One walk of the hierarchy for the whole dashboard.
    expect(people.scope).toHaveBeenCalledTimes(1);
  });

  it("recounts a report's bar over their projects, re-ranks, and leaves the total as the card's list", async () => {
    people.canViewUserWork.mockImplementation(async (_a, id) => id === "rep");
    views.projectIdsWorkedIn.mockResolvedValue([{ id: "p9" }] as never);
    repo.findById.mockResolvedValue(
      dashboard({ widgets: [widget({ type: "BREAKDOWN", breakdownBy: "ASSIGNEE" })] }) as never,
    );
    repo.groupIssues.mockResolvedValue([
      { assigneeId: "peer", _count: { _all: 5 } },
      { assigneeId: "rep", _count: { _all: 2 } },
      { assigneeId: null, _count: { _all: 1 } },
    ] as never);
    repo.countByAssigneeAcross.mockResolvedValue([{ assigneeId: "rep", _count: { _all: 9 } }] as never);
    const [data] = await DashboardService.data(member, "d1");
    expect(data).toMatchObject({
      total: 8,
      slices: [
        { key: "rep", count: 9 },
        { key: "peer", count: 5 },
        { key: "__none__", count: 1 },
      ],
    });
    // Only the report's bar is recounted, over their list's scope and filter,
    // in one grouped read (DSH-26).
    expect(repo.countIssues).not.toHaveBeenCalled();
    expect(repo.countByAssigneeAcross).toHaveBeenCalledTimes(1);
    const [branches] = repo.countByAssigneeAcross.mock.calls[0]!;
    expect(branches).toHaveLength(1);
    expect(branches[0]!.scope).toEqual({ projectIds: ["p1", "p2", "p9"] });
    expect(branches[0]!.filter).toMatchObject({ assigneeId: "rep" });
    // A breakdown is a roll-up: the bar's list records the read when opened.
    expect(audit.record).not.toHaveBeenCalled();
  });

  it("recounts every report's bar in one grouped read, and reads each person's reach once per dashboard (DSH-26)", async () => {
    people.canViewUserWork.mockImplementation(async (_a, id) => id === "rep-a" || id === "rep-b");
    views.projectIdsWorkedIn.mockImplementation((async (_org: string, who: { userId: string }) =>
      who.userId === "rep-a" ? [{ id: "p8" }] : [{ id: "p9" }]) as never);
    const breakdown = (id: string) => widget({ id, type: "BREAKDOWN", breakdownBy: "ASSIGNEE" });
    repo.findById.mockResolvedValue(dashboard({ widgets: [breakdown("w1"), breakdown("w2")] }) as never);
    repo.groupIssues.mockResolvedValue([
      { assigneeId: "rep-a", _count: { _all: 1 } },
      { assigneeId: "rep-b", _count: { _all: 2 } },
      { assigneeId: "peer", _count: { _all: 3 } },
    ] as never);
    repo.countByAssigneeAcross.mockResolvedValue([
      { assigneeId: "rep-a", _count: { _all: 6 } },
      { assigneeId: "rep-b", _count: { _all: 4 } },
    ] as never);
    const [first, second] = await DashboardService.data(member, "d1");
    for (const card of [first, second]) {
      expect(card).toMatchObject({
        slices: [
          { key: "rep-a", count: 6 },
          { key: "rep-b", count: 4 },
          { key: "peer", count: 3 },
        ],
      });
    }
    // One read per card, each branch its own bar's scope and person.
    expect(repo.countByAssigneeAcross).toHaveBeenCalledTimes(2);
    const [branches] = repo.countByAssigneeAcross.mock.calls[0]!;
    expect(branches.map((b) => [b.filter.assigneeId, b.scope])).toEqual([
      ["rep-b", { projectIds: ["p1", "p2", "p9"] }],
      ["rep-a", { projectIds: ["p1", "p2", "p8"] }],
    ]);
    expect(repo.countIssues).not.toHaveBeenCalled();
    // Two people's reach, read once each for both cards.
    expect(views.projectIdsWorkedIn).toHaveBeenCalledTimes(2);
  });

  it("gives someone who manages nobody no extra reach and no recount", async () => {
    repo.findById.mockResolvedValue(
      dashboard({
        widgets: [widget({ type: "BREAKDOWN", breakdownBy: "ASSIGNEE" }), widget({ id: "w2", filter: { assigneeId: "peer" } })],
      }) as never,
    );
    repo.groupIssues.mockResolvedValue([{ assigneeId: "peer", _count: { _all: 5 } }] as never);
    await DashboardService.data(member, "d1");
    expect(views.projectIdsWorkedIn).not.toHaveBeenCalled();
    expect(repo.countIssues.mock.calls.map((c) => c[0])).toEqual([{ projectIds: ["p1", "p2"] }]);
    expect(repo.countByAssigneeAcross).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });
});

// BR-15 / ADR-0097 — delivery cards are the Delivery report for their options.
describe("delivery cards", () => {
  const zero = { TODO: 0, IN_PROGRESS: 0, IN_REVIEW: 0, open: 0, done: 0 };
  function report(over: Partial<DeliveryDto> = {}): DeliveryDto {
    return {
      generatedAt: "2026-12-27T00:00:00.000Z",
      range: { weeks: 12, from: "2026-10-06", to: "2026-12-28" },
      filters: { projectId: null, teamId: null },
      projects: [{ id: "p9", key: "NINE", name: "Not mine" }],
      teams: [{ id: "t1", name: "Mobile", parentTeamId: null }],
      weeks: [],
      throughput: { total: 5, averagePerWeek: 0.5 },
      cycleTime: { sampleSize: 0, meanDays: null, medianDays: null, p85Days: null, doneCount: 0 },
      byProject: [],
      byTeam: [],
      totals: zero,
      ...over,
    };
  }

  it("reads its options from the filter column and asks DeliveryService, not the member scope", async () => {
    repo.findById.mockResolvedValue(
      dashboard({
        widgets: [widget({ id: "t", type: "THROUGHPUT", filter: { weeks: 12, projectId: null, teamId: null } })],
      }) as never,
    );
    delivery.get.mockResolvedValue(report());
    const [data] = await DashboardService.data(member, "d1");
    expect(delivery.get).toHaveBeenCalledWith(member, { weeks: 12 }, expect.any(Date));
    expect(data).toMatchObject({ kind: "throughput", throughput: { total: 5 } });
    // Every active project, so no membership read and no issue query.
    expect(views.memberProjectIds).not.toHaveBeenCalled();
    expect(repo.countIssues).not.toHaveBeenCalled();
  });

  it("asks once for cards with the same question, at one instant", async () => {
    repo.findById.mockResolvedValue(
      dashboard({
        widgets: [
          widget({ id: "a", type: "THROUGHPUT", filter: { weeks: 4, projectId: null, teamId: null } }),
          widget({ id: "b", type: "CYCLE_TIME", filter: { weeks: 4, projectId: null, teamId: null } }),
          widget({ id: "c", type: "DELIVERY_ROLLUP", filter: { weeks: 4, projectId: null, teamId: null, groupBy: "TEAM" } }),
          widget({ id: "d", type: "THROUGHPUT", filter: { weeks: 26, projectId: null, teamId: null } }),
        ],
      }) as never,
    );
    delivery.get.mockResolvedValue(report());
    const data = await DashboardService.data(member, "d1");
    expect(data.map((d) => d.kind)).toEqual(["throughput", "cycleTime", "rollup", "throughput"]);
    expect(delivery.get).toHaveBeenCalledTimes(2);
  });

  it("shows a corrupt stored option set on the defaults, with the warning", async () => {
    repo.findById.mockResolvedValue(
      dashboard({ widgets: [widget({ type: "CYCLE_TIME", filter: { type: "BUG" } })] }) as never,
    );
    const dto = await DashboardService.get(member, "d1");
    expect(dto.widgets[0]).toMatchObject({
      filter: {},
      options: { weeks: 12, projectId: null, teamId: null, groupBy: null },
      filterCorrupt: true,
    });
  });

  it("stores the options in the filter column and nothing of an issue card", async () => {
    delivery.choices.mockResolvedValue({ projects: [{ id: "p9", key: "NINE", name: "Not mine" }], teams: [] });
    await DashboardService.setWidgets(member, "d1", {
      widgets: [
        {
          title: "Rollup",
          type: "DELIVERY_ROLLUP",
          width: "LARGE",
          options: { weeks: 26, projectId: "p9", teamId: null, groupBy: "PROJECT" },
        },
      ],
    });
    expect(repo.setWidgets.mock.calls[0]![1]).toEqual([
      {
        id: undefined,
        title: "Rollup",
        type: "DELIVERY_ROLLUP",
        width: "LARGE",
        filter: { weeks: 26, projectId: "p9", teamId: null, groupBy: "PROJECT" },
        savedViewId: null,
        breakdownBy: null,
        sort: null,
      },
    ]);
  });

  it("refuses a project that isn't active in the organization, or an unknown team (422)", async () => {
    delivery.choices.mockResolvedValue({ projects: [{ id: "p9", key: "NINE", name: "Not mine" }], teams: [] });
    const save = (options: { weeks: 12; projectId: string | null; teamId: string | null }) =>
      DashboardService.setWidgets(member, "d1", { widgets: [{ title: "T", type: "THROUGHPUT", width: "SMALL", options }] });
    await expect(save({ weeks: 12, projectId: "elsewhere", teamId: null })).rejects.toBeInstanceOf(ValidationError);
    await expect(save({ weeks: 12, projectId: null, teamId: "t-gone" })).rejects.toBeInstanceOf(ValidationError);
    expect(repo.setWidgets).not.toHaveBeenCalled();
  });

  it("doesn't block a save over a card whose project was archived since", async () => {
    repo.findById.mockResolvedValue(
      dashboard({
        widgets: [widget({ id: "w-old", type: "THROUGHPUT", filter: { weeks: 12, projectId: "p-archived", teamId: null } })],
      }) as never,
    );
    delivery.choices.mockResolvedValue({ projects: [], teams: [] });
    await DashboardService.setWidgets(member, "d1", {
      widgets: [
        { id: "w-old", title: "Renamed", type: "THROUGHPUT", width: "SMALL", options: { weeks: 12, projectId: "p-archived", teamId: null } },
        { title: "New", type: "STAT", width: "SMALL", filter: {} },
      ],
    });
    expect(repo.setWidgets).toHaveBeenCalled();
    // Pointing a card at it anew is still refused.
    await expect(
      DashboardService.setWidgets(member, "d1", {
        widgets: [{ title: "Fresh", type: "THROUGHPUT", width: "SMALL", options: { weeks: 12, projectId: "p-archived", teamId: null } }],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("skips the lookup when no card narrows", async () => {
    await DashboardService.setWidgets(member, "d1", {
      widgets: [{ title: "T", type: "THROUGHPUT", width: "SMALL", options: { weeks: 12, projectId: null, teamId: null } }],
    });
    expect(delivery.choices).not.toHaveBeenCalled();
  });

  it("lets a viewer of a shared dashboard read the cards, and no one else's private one", async () => {
    repo.findById.mockResolvedValue(
      dashboard({
        visibility: "SHARED",
        ownerId: "someone",
        widgets: [widget({ type: "THROUGHPUT", filter: { weeks: 12, projectId: null, teamId: null } })],
      }) as never,
    );
    delivery.get.mockResolvedValue(report());
    await expect(DashboardService.data(member, "d1")).resolves.toHaveLength(1);
    repo.findById.mockResolvedValue(
      dashboard({ ownerId: "someone", widgets: [widget({ type: "THROUGHPUT", filter: { weeks: 12 } })] }) as never,
    );
    await expect(DashboardService.data(member, "d1")).rejects.toBeInstanceOf(NotFoundError);
  });
});
