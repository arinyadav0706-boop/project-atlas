import { beforeEach, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";

vi.mock("@/features/teams/services/team.service", () => ({
  TeamService: { getManagedUserIds: vi.fn() },
}));

import { TeamService } from "@/features/teams/services/team.service";
import { scopeCovers, scopeIsEmpty, timeScope } from "./time-scope";

const teams = vi.mocked(TeamService);
const member: Actor = { userId: "m", orgRole: "MEMBER", organizationId: "org" };

beforeEach(() => vi.resetAllMocks());

it("an admin sees the whole org without asking the teams (38 BR-1)", async () => {
  const scope = await timeScope({ ...member, orgRole: "ADMIN" });
  expect(scope.orgWide).toBe(true);
  expect(scopeCovers(scope, "anyone")).toBe(true);
  expect(teams.getManagedUserIds).not.toHaveBeenCalled();
});

it("a member granted VIEW_TIME_REPORTS sees the whole org", async () => {
  const scope = await timeScope({ ...member, grants: ["VIEW_TIME_REPORTS"] });
  expect(scope.orgWide).toBe(true);
});

it("a manager sees their managed people but never counts themselves", async () => {
  teams.getManagedUserIds.mockResolvedValue(new Set(["m", "a", "b"]));
  const scope = await timeScope(member);
  expect(scope.orgWide).toBe(false);
  expect([...scope.managed].sort()).toEqual(["a", "b"]);
  expect(scopeCovers(scope, "a")).toBe(true);
  expect(scopeCovers(scope, "z")).toBe(false);
});

it("a plain member's scope is empty", async () => {
  teams.getManagedUserIds.mockResolvedValue(new Set(["m"]));
  expect(scopeIsEmpty(await timeScope(member))).toBe(true);
});
