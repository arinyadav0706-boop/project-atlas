import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/home/repositories/home-layout.repository", () => ({
  HomeLayoutRepository: { find: vi.fn(), save: vi.fn(), reset: vi.fn() },
}));

import { HomeLayoutRepository } from "@/features/home/repositories/home-layout.repository";
import { HomeLayoutService } from "@/features/home/services/home-layout.service";
import { HOME_ROWS } from "@/features/home/lib/home-layout";

const repo = vi.mocked(HomeLayoutRepository);
const actor = { userId: "u1", orgRole: "MEMBER" as const, organizationId: "org-1" };

beforeEach(() => vi.resetAllMocks());

describe("HomeLayoutService", () => {
  it("gives the default when nothing is saved", async () => {
    repo.find.mockResolvedValue(null);
    expect(await HomeLayoutService.get({ ...actor, userId: "fresh" })).toEqual({
      rows: [...HOME_ROWS],
      hidden: [],
      customized: false,
    });
  });

  it("reads a saved layout forgivingly", async () => {
    const rows = ["work", "summary", "sprint", "team", "projects", "activity"];
    repo.find.mockResolvedValue({ rows: [...rows, "focus"], hidden: ["myWeek", "gone"] });
    const layout = await HomeLayoutService.get({ ...actor, userId: "saved" });
    // Saved before My Day and Team load: their rows come back in their
    // default places (ADR-0093 §6, ADR-0100).
    expect(layout.rows).toEqual(["work", "summary", "day", "load", "sprint", "team", "projects", "activity"]);
    expect(layout).toMatchObject({ hidden: ["myWeek"], customized: true });
  });

  it("saves only the caller's own layout", async () => {
    const rows = [...HOME_ROWS].reverse();
    const result = await HomeLayoutService.save(actor, { rows, hidden: ["approvals"] });
    expect(repo.save).toHaveBeenCalledWith("u1", { rows, hidden: ["approvals"] });
    expect(result).toEqual({ rows, hidden: ["approvals"], customized: true });
  });

  it("treats saving the default as a reset", async () => {
    const result = await HomeLayoutService.save(actor, { rows: [...HOME_ROWS], hidden: [] });
    expect(repo.save).not.toHaveBeenCalled();
    expect(repo.reset).toHaveBeenCalledWith("u1");
    expect(result.customized).toBe(false);
  });
});
