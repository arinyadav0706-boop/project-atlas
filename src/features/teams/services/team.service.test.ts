import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";

vi.mock("@/features/teams/repositories/team.repository", () => ({
  TeamRepository: {
    listRowsByIds: vi.fn(),
    searchCount: vi.fn(),
    searchPage: vi.fn(),
    parentOptionPage: vi.fn(),
    parentOptionsByIds: vi.fn(),
    hierarchyRows: vi.fn(),
    findById: vi.fn(),
    findDetail: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    deleteWithReparent: vi.fn(),
    addMember: vi.fn(),
    removeMember: vi.fn(),
    reportsByUserIds: vi.fn(),
    activeUserInOrg: vi.fn(),
    managesAnyTeam: vi.fn(),
  },
}));
vi.mock("@/features/admin/services/audit-log.service", () => ({
  AuditLogService: { record: vi.fn() },
}));
vi.mock("@/features/authorization/services/people-visibility.service", () => ({
  PeopleVisibility: { reports: vi.fn() },
}));

import { TeamRepository } from "@/features/teams/repositories/team.repository";
import { PeopleVisibility } from "@/features/authorization/services/people-visibility.service";
import { TeamService } from "./team.service";
import { ForbiddenError, ValidationError } from "@/shared/lib/errors";

const repo = vi.mocked(TeamRepository);
const visibility = vi.mocked(PeopleVisibility);
const admin: Actor = { userId: "admin-1", orgRole: "ADMIN", organizationId: "org-1" };
const member: Actor = { userId: "u-1", orgRole: "MEMBER", organizationId: "org-1" };

beforeEach(() => {
  vi.clearAllMocks();
  repo.activeUserInOrg.mockResolvedValue({ id: "x" } as never);
  repo.findById.mockResolvedValue({
    id: "t1",
    organizationId: "org-1",
    name: "T1",
    managerId: null,
    parentTeamId: null,
  } as never);
});

describe("RBAC", () => {
  it("forbids a non-admin (no MANAGE_TEAMS) from creating", async () => {
    await expect(TeamService.create(member, { name: "X" })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("lets an admin create a team", async () => {
    repo.create.mockResolvedValue({ id: "t9" } as never);
    const res = await TeamService.create(admin, { name: "Platform" });
    expect(res.id).toBe("t9");
  });

  it("rejects a cross-org manager", async () => {
    repo.activeUserInOrg.mockResolvedValue(null as never);
    await expect(
      TeamService.create(admin, { name: "X", managerId: "outsider" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("checks the manager on update only when it changes", async () => {
    repo.findById.mockResolvedValue({
      id: "t1",
      organizationId: "org-1",
      name: "T1",
      managerId: "m-gone",
      parentTeamId: null,
    } as never);
    repo.activeUserInOrg.mockResolvedValue(null as never);
    await TeamService.update(admin, "t1", { name: "Renamed", managerId: "m-gone" });
    expect(repo.activeUserInOrg).not.toHaveBeenCalled();
    await expect(TeamService.update(admin, "t1", { managerId: "m-other" })).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("hierarchy integrity", () => {
  it("rejects a parent that would create a cycle", async () => {
    // t1 -> parent t2, and t2 -> parent t1 already: setting t1.parent=t2 cycles.
    repo.hierarchyRows.mockResolvedValue([
      { id: "t1", parentTeamId: null, managerId: null },
      { id: "t2", parentTeamId: "t1", managerId: null },
    ] as never);
    repo.findById.mockResolvedValue({
      id: "t1",
      organizationId: "org-1",
      name: "T1",
      managerId: null,
      parentTeamId: null,
    } as never);
    await expect(
      TeamService.update(admin, "t1", { parentTeamId: "t2" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects a team being its own parent", async () => {
    await expect(
      TeamService.update(admin, "t1", { parentTeamId: "t1" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("getMyTeam", () => {
  // Who counts as a report is the people-visibility rule's, tested with it
  // (people-visibility.service.test.ts); this is only the page built on it.
  it("lists the reports the visibility rule returns, with team names", async () => {
    visibility.reports.mockResolvedValue(new Set(["u1"]));
    repo.reportsByUserIds.mockResolvedValue([
      { user: { id: "u1", name: "Ana", email: "a@x.com", avatarUrl: null }, team: { name: "T1" } },
    ] as never);
    repo.managesAnyTeam.mockResolvedValue(true);
    const mgr: Actor = { userId: "mgr", orgRole: "MEMBER", organizationId: "org-1" };
    const res = await TeamService.getMyTeam(mgr);
    expect(res.manages).toBe(true);
    expect(res.reports).toEqual([
      { userId: "u1", name: "Ana", email: "a@x.com", avatarUrl: null, teamName: "T1" },
    ]);
    expect(repo.reportsByUserIds).toHaveBeenCalledWith(["u1"]);
  });

  it("manages=true for a manager whose team has no members yet", async () => {
    // The nav shows "My team" to them, so the page must not say they manage nothing.
    visibility.reports.mockResolvedValue(new Set());
    repo.managesAnyTeam.mockResolvedValue(true);
    const mgr: Actor = { userId: "mgr", orgRole: "MEMBER", organizationId: "org-1" };
    expect(await TeamService.getMyTeam(mgr)).toEqual({ manages: true, reports: [] });
  });

  it("manages=false when the actor manages no team", async () => {
    repo.managesAnyTeam.mockResolvedValue(false);
    const res = await TeamService.getMyTeam(member);
    expect(res).toEqual({ manages: false, reports: [] });
  });
});

describe("Admin Teams' page (20_teams BR-12, FILT-31)", () => {
  const lean = [
    { id: "eng", name: "Engineering", parentTeamId: null, managerId: null },
    { id: "plat", name: "Platform", parentTeamId: "eng", managerId: null },
    { id: "bill", name: "Billing", parentTeamId: "eng", managerId: null },
    { id: "ops", name: "Ops", parentTeamId: null, managerId: null },
  ];
  const row = (id: string, name: string, parentTeamId: string | null = null) => ({
    id,
    name,
    parentTeamId,
    manager: id === "eng" ? { id: "m1", name: "Rahul", avatarUrl: "https://x/a.png" } : null,
    parentTeam: parentTeamId ? { name: "Engineering" } : null,
    _count: { memberships: 4 },
  });

  beforeEach(() => {
    repo.hierarchyRows.mockResolvedValue(lean as never);
    const all = [row("eng", "Engineering"), row("plat", "Platform", "eng"), row("bill", "Billing", "eng"), row("ops", "Ops")];
    repo.listRowsByIds.mockImplementation(((_org: string, ids: string[]) =>
      Promise.resolve(all.filter((r) => ids.includes(r.id)))) as never);
  });

  it("forbids a non-admin", async () => {
    await expect(TeamService.page(member)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(TeamService.parentOptions(member)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("slices the tree's rows and reads only the page's teams", async () => {
    const page = await TeamService.page(admin, { page: 2, pageSize: 2 });
    expect(page.rows.map((r) => [r.team.name, r.depth])).toEqual([
      ["Platform", 1],
      ["Ops", 0],
    ]);
    expect(page).toMatchObject({ total: 4, page: 2, pageSize: 2, teamCount: 4 });
    expect(repo.listRowsByIds).toHaveBeenCalledWith("org-1", ["plat", "ops"]);
    expect(repo.searchPage).not.toHaveBeenCalled();
  });

  it("names the manager's avatar and each team's sub-teams (BR-6)", async () => {
    const [eng] = (await TeamService.page(admin)).rows;
    expect(eng?.team.manager).toEqual({ id: "m1", name: "Rahul", avatarUrl: "https://x/a.png" });
    expect(eng?.team).toMatchObject({ childTeamNames: ["Billing", "Platform"], childTeamCount: 2, memberCount: 4 });
    expect(eng?.hasChildren).toBe(true);
  });

  it("drops a team deleted between the two reads instead of failing", async () => {
    repo.listRowsByIds.mockResolvedValue([row("eng", "Engineering")] as never);
    const page = await TeamService.page(admin, { collapsed: ["eng"] });
    expect(page.rows.map((r) => r.team.id)).toEqual(["eng"]);
    expect(page.total).toBe(2);
  });

  it("searches flat, skipping to the clamped page", async () => {
    repo.searchCount.mockResolvedValue(3);
    repo.searchPage.mockResolvedValue([row("ops", "Ops")] as never);
    const page = await TeamService.page(admin, { q: "o", page: 9, pageSize: 2 });
    expect(repo.searchPage).toHaveBeenCalledWith("org-1", "o", { skip: 2, take: 2 });
    expect(page).toMatchObject({ total: 3, page: 2 });
    expect(page.rows).toEqual([expect.objectContaining({ depth: 0, hasChildren: false })]);
  });

  it("asks for the parent picker's page without the team's subtree, the chosen parent after it", async () => {
    repo.parentOptionPage.mockResolvedValue([
      { id: "a", name: "A" },
      { id: "b", name: "B" },
      { id: "c", name: "C" },
    ] as never);
    repo.parentOptionsByIds.mockResolvedValue([{ id: "z", name: "Z" }, { id: "a", name: "A" }] as never);
    const page = await TeamService.parentOptions(admin, { teamId: "eng", take: 2, ids: ["z", "a"] });
    const call = repo.parentOptionPage.mock.calls[0]![1];
    expect([...call.excludeIds].sort()).toEqual(["bill", "eng", "plat"]);
    expect(call.take).toBe(3);
    expect(repo.parentOptionsByIds).toHaveBeenCalledWith("org-1", ["z", "a"], call.excludeIds);
    expect(page).toEqual({ items: [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "z", name: "Z" }], hasMore: true });
  });

  it("excludes nothing for a new team and skips the hierarchy read", async () => {
    repo.parentOptionPage.mockResolvedValue([] as never);
    await TeamService.parentOptions(admin, {});
    expect(repo.hierarchyRows).not.toHaveBeenCalled();
    expect(repo.parentOptionPage).toHaveBeenCalledWith("org-1", { q: undefined, excludeIds: [], take: 51 });
    expect(repo.parentOptionsByIds).not.toHaveBeenCalled();
  });
});
