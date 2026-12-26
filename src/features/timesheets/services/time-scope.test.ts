import { beforeEach, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";

// The real people-visibility rule runs (ADR-0096); only its reads are faked.
vi.mock("@/features/authorization/repositories/people-visibility.repository", () => ({
  PeopleVisibilityRepository: { hierarchyRows: vi.fn(), memberIdsOfTeams: vi.fn(), userInOrg: vi.fn() },
}));

import { PeopleVisibilityRepository } from "@/features/authorization/repositories/people-visibility.repository";
import { scopeCovers, scopeIsEmpty, timeScope } from "./time-scope";

const vis = vi.mocked(PeopleVisibilityRepository);
const member: Actor = { userId: "m", orgRole: "MEMBER", organizationId: "org" };

beforeEach(() => vi.resetAllMocks());

it("an admin sees the whole org without asking the teams (38 BR-1)", async () => {
  const scope = await timeScope({ ...member, orgRole: "ADMIN" });
  expect(scope.orgWide).toBe(true);
  expect(scopeCovers(scope, "anyone")).toBe(true);
  expect(vis.hierarchyRows).not.toHaveBeenCalled();
});

it("a member granted VIEW_TIME_REPORTS sees the whole org", async () => {
  const scope = await timeScope({ ...member, grants: ["VIEW_TIME_REPORTS"] });
  expect(scope.orgWide).toBe(true);
});

it("a manager sees their managed people but never counts themselves", async () => {
  vis.hierarchyRows.mockResolvedValue([{ id: "t1", name: "T", parentTeamId: null, managerId: "m" }] as never);
  vis.memberIdsOfTeams.mockResolvedValue([{ userId: "m" }, { userId: "a" }, { userId: "b" }] as never);
  const scope = await timeScope(member);
  expect(scope.orgWide).toBe(false);
  expect([...scope.managed].sort()).toEqual(["a", "b"]);
  expect(scopeCovers(scope, "a")).toBe(true);
  expect(scopeCovers(scope, "z")).toBe(false);
});

it("a plain member's scope is empty", async () => {
  vis.hierarchyRows.mockResolvedValue([{ id: "t1", name: "T", parentTeamId: null, managerId: "other" }] as never);
  expect(scopeIsEmpty(await timeScope(member))).toBe(true);
  expect(vis.memberIdsOfTeams).not.toHaveBeenCalled();
});
