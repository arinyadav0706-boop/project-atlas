import { beforeEach, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";

vi.mock("@/features/reports/repositories/delivery.repository", () => ({
  DeliveryRepository: { activeProjects: vi.fn(), teams: vi.fn(), finishedIssues: vi.fn(), openCells: vi.fn() },
}));
vi.mock("@/shared/lib/org-day.repository", () => ({
  OrgDayRepository: { policyZones: async () => [] },
}));
vi.mock("@/features/saved-views/services/saved-view.service", () => ({
  SavedViewService: { projectScope: vi.fn() },
}));

import { DeliveryRepository } from "@/features/reports/repositories/delivery.repository";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import { DeliveryService } from "./delivery.service";

const repo = vi.mocked(DeliveryRepository);
const views = vi.mocked(SavedViewService);
const actor: Actor = { userId: "u-1", orgRole: "MEMBER", organizationId: "org-1" };
const NOW = new Date("2026-12-23T10:00:00Z");

beforeEach(() => {
  vi.resetAllMocks();
  repo.activeProjects.mockResolvedValue([
    { id: "p1", key: "A", name: "Alpha" },
    { id: "p2", key: "B", name: "Beta" },
  ]);
  repo.teams.mockResolvedValue([
    { id: "t1", name: "Engineering", parentTeamId: null },
    { id: "t2", name: "Mobile", parentTeamId: "t1" },
  ]);
  repo.finishedIssues.mockResolvedValue([]);
  repo.openCells.mockResolvedValue([]);
  views.projectScope.mockResolvedValue(["p1"]);
});

it("reads the caller's organization, never one from the request (F-1)", async () => {
  await DeliveryService.get(actor, { weeks: 4 }, NOW);
  expect(repo.activeProjects).toHaveBeenCalledWith("org-1");
  expect(repo.openCells).toHaveBeenCalledWith({ kind: "organization", organizationId: "org-1", projectId: null, teamId: null });
  expect(repo.finishedIssues).toHaveBeenCalledWith(
    { kind: "organization", organizationId: "org-1", projectId: null, teamId: null },
    new Date("2026-11-30T00:00:00Z"),
    new Date("2026-12-28T00:00:00Z"),
  );
});

it("drops a project or team that isn't one of the organization's", async () => {
  const data = await DeliveryService.get(actor, { weeks: 4, projectId: "elsewhere", teamId: "t9" }, NOW);
  expect(data.filters).toEqual({ projectId: null, teamId: null });
});

it("says how many counted projects the caller's Issues list holds", async () => {
  expect((await DeliveryService.get(actor, { weeks: 12 }, NOW)).listScope).toEqual({ counted: 2, listed: 1 });
  // Inside one project the link is that project's page: exact for everyone.
  expect((await DeliveryService.get(actor, { weeks: 12, projectId: "p2" }, NOW)).listScope).toEqual({ counted: 1, listed: 1 });
});

it("lists every team in its tree, sub-teams under their parent, idle ones included", async () => {
  repo.openCells.mockResolvedValue([
    { projectId: "p1", teamId: "t2", assigned: true, status: "TODO", count: 2 },
    { projectId: "p1", teamId: null, assigned: false, status: "IN_REVIEW", count: 1 },
  ]);
  const data = await DeliveryService.get(actor, { weeks: 4 }, NOW);
  expect(data.byTeam.map((t) => [t.name, t.depth, t.open])).toEqual([
    ["Engineering", 0, 0],
    ["Mobile", 1, 2],
    ["Unassigned", 0, 1],
  ]);
  expect(data.byProject.map((p) => [p.key, p.open])).toEqual([["A", 3]]);
  expect(data.totals.open).toBe(3);
});
