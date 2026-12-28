import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";

vi.mock("@/features/authorization/repositories/people-visibility.repository", () => ({
  PeopleVisibilityRepository: { hierarchyRows: vi.fn(), memberIdsOfTeams: vi.fn(), userInOrg: vi.fn() },
}));

import { PeopleVisibilityRepository } from "@/features/authorization/repositories/people-visibility.repository";
import { OrgWide, PeopleVisibility } from "./people-visibility.service";

const repo = vi.mocked(PeopleVisibilityRepository);

const manager: Actor = { userId: "mgr", orgRole: "MEMBER", organizationId: "org" };
const member: Actor = { userId: "u-9", orgRole: "MEMBER", organizationId: "org" };
const admin: Actor = { userId: "adm", orgRole: "ADMIN", organizationId: "org" };
const timeHolder: Actor = { ...member, grants: ["VIEW_TIME_REPORTS"] };

beforeEach(() => {
  vi.resetAllMocks();
  // mgr manages Payments; Payments API sits under it; Design is someone else's.
  repo.hierarchyRows.mockResolvedValue([
    { id: "pay", name: "Payments", parentTeamId: null, managerId: "mgr" },
    { id: "api", name: "Payments API", parentTeamId: "pay", managerId: null },
    { id: "des", name: "Design", parentTeamId: null, managerId: "other" },
  ] as never);
  repo.memberIdsOfTeams.mockResolvedValue([{ userId: "mgr" }, { userId: "a1" }, { userId: "a2" }] as never);
  repo.userInOrg.mockResolvedValue({ id: "x" } as never);
});

// The access matrix of ADR-0096 §2, one row per line.
describe("canViewUserWork (ADR-0096 §2)", () => {
  it("everyone sees their own work, without a lookup", async () => {
    expect(await PeopleVisibility.canViewUserWork(member, member.userId, OrgWide.WORK)).toBe(true);
    expect(repo.userInOrg).not.toHaveBeenCalled();
  });

  it("a manager sees a report at any depth, on every surface", async () => {
    expect(await PeopleVisibility.canViewUserWork(manager, "a2", OrgWide.WORK)).toBe(true);
    expect(await PeopleVisibility.canViewUserWork(manager, "a2", OrgWide.TIME)).toBe(true);
    expect(await PeopleVisibility.canViewUserWork(manager, "a2", null)).toBe(true);
    expect(repo.memberIdsOfTeams).toHaveBeenCalledWith(["pay", "api"]);
  });

  it("a manager does not see someone outside their teams", async () => {
    expect(await PeopleVisibility.canViewUserWork(manager, "d1", OrgWide.WORK)).toBe(false);
  });

  it("a plain member sees nobody else", async () => {
    expect(await PeopleVisibility.canViewUserWork(member, "a1", OrgWide.WORK)).toBe(false);
    expect(repo.memberIdsOfTeams).not.toHaveBeenCalled();
  });

  it("an admin sees anyone on a surface whose capability they hold", async () => {
    expect(await PeopleVisibility.canViewUserWork(admin, "d1", OrgWide.WORK)).toBe(true);
    expect(await PeopleVisibility.canViewUserWork(admin, "d1", OrgWide.TIME)).toBe(true);
    expect(repo.hierarchyRows).not.toHaveBeenCalled();
  });

  it("a manager-only surface gives an admin who manages nobody nobody", async () => {
    repo.hierarchyRows.mockResolvedValue([] as never);
    expect(await PeopleVisibility.canViewUserWork(admin, "d1", null)).toBe(false);
  });

  it("VIEW_TIME_REPORTS opens time, never the issue queue", async () => {
    repo.hierarchyRows.mockResolvedValue([] as never);
    expect(await PeopleVisibility.canViewUserWork(timeHolder, "d1", OrgWide.TIME)).toBe(true);
    expect(await PeopleVisibility.canViewUserWork(timeHolder, "d1", OrgWide.WORK)).toBe(false);
  });

  it("uses a scope the caller already has, and refuses a non-report without the org lookup", async () => {
    const known = { orgWide: false, teamIds: new Set(["pay"]), reports: new Set(["a1"]) };
    expect(await PeopleVisibility.canViewUserWork(manager, "a1", OrgWide.WORK, known)).toBe(true);
    expect(await PeopleVisibility.canViewUserWork(manager, "stranger", OrgWide.WORK, known)).toBe(false);
    expect(repo.hierarchyRows).not.toHaveBeenCalled();
    expect(repo.userInOrg).toHaveBeenCalledTimes(1);
  });

  it("nobody sees a person from another organization, admin included (F-1)", async () => {
    repo.userInOrg.mockResolvedValue(null as never);
    expect(await PeopleVisibility.canViewUserWork(admin, "outsider", OrgWide.WORK)).toBe(false);
    expect(repo.userInOrg).toHaveBeenCalledWith("outsider", "org");
  });
});

describe("scope", () => {
  it("names the managed teams and the reports, never the manager", async () => {
    const s = await PeopleVisibility.scope(manager, OrgWide.WORK);
    expect(s.orgWide).toBe(false);
    expect([...s.teamIds].sort()).toEqual(["api", "pay"]);
    expect([...s.reports].sort()).toEqual(["a1", "a2"]);
  });

  it("is org-wide for a holder, without walking the teams", async () => {
    const s = await PeopleVisibility.scope(admin, OrgWide.WORK);
    expect(s.orgWide).toBe(true);
    expect(repo.hierarchyRows).not.toHaveBeenCalled();
  });

  it("reports() is the chain alone, even for an admin", async () => {
    expect([...(await PeopleVisibility.reports({ ...admin, userId: "mgr" }))].sort()).toEqual(["a1", "a2"]);
  });
});

describe("team pickers", () => {
  it("offers a manager their teams and those below, by name", async () => {
    expect((await PeopleVisibility.teamsInScope(manager, false)).map((t) => t.id)).toEqual(["pay", "api"]);
  });

  it("offers an org-wide viewer every team", async () => {
    expect((await PeopleVisibility.teamsInScope(manager, true)).map((t) => t.name)).toEqual([
      "Design",
      "Payments",
      "Payments API",
    ]);
  });

  it("a team includes the teams below it; another org's team is null", async () => {
    await PeopleVisibility.memberIdsOfTeamTree(manager, "pay");
    expect(repo.memberIdsOfTeams).toHaveBeenCalledWith(["pay", "api"]);
    expect(await PeopleVisibility.memberIdsOfTeamTree(manager, "elsewhere")).toBeNull();
  });
});
