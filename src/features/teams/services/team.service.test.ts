import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";

vi.mock("@/features/teams/repositories/team.repository", () => ({
  TeamRepository: {
    listByOrg: vi.fn(),
    hierarchyRows: vi.fn(),
    findById: vi.fn(),
    findDetail: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    deleteWithReparent: vi.fn(),
    addMember: vi.fn(),
    removeMember: vi.fn(),
    reportsByUserIds: vi.fn(),
    userInOrg: vi.fn(),
    orgUsers: vi.fn(),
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
  repo.userInOrg.mockResolvedValue({ id: "x" } as never);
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
    repo.userInOrg.mockResolvedValue(null as never);
    await expect(
      TeamService.create(admin, { name: "X", managerId: "outsider" }),
    ).rejects.toBeInstanceOf(ValidationError);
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

describe("Stitch 24 picker and list data (ADR-0080)", () => {
  it("lists the manager's avatar", async () => {
    repo.listByOrg.mockResolvedValue([
      {
        id: "t1",
        name: "Platform",
        parentTeamId: null,
        manager: { id: "m1", name: "Rahul", avatarUrl: "https://x/a.png" },
        parentTeam: null,
        _count: { memberships: 4 },
      },
    ] as never);
    const [row] = await TeamService.list(admin);
    expect(row?.manager).toEqual({ id: "m1", name: "Rahul", avatarUrl: "https://x/a.png" });
  });

  it("gives each assignable person their avatar and current team", async () => {
    repo.orgUsers.mockResolvedValue([
      { id: "u1", name: "Rohit", email: "r@x", avatarUrl: null, teamMemberships: [{ team: { id: "pd", name: "Product & Design" } }] },
      { id: "u2", name: "Zoe", email: "z@x", avatarUrl: "https://x/z.png", teamMemberships: [] },
    ] as never);
    await expect(TeamService.listAssignableUsers(admin)).resolves.toEqual([
      { id: "u1", name: "Rohit", email: "r@x", avatarUrl: null, team: { id: "pd", name: "Product & Design" } },
      { id: "u2", name: "Zoe", email: "z@x", avatarUrl: "https://x/z.png", team: null },
    ]);
    await expect(TeamService.listAssignableUsers(member)).rejects.toBeInstanceOf(ForbiddenError);
  });
});
