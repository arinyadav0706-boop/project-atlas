import { describe, expect, it } from "vitest";
import { velocitySprint, type ScopeOutcomeGroup, type VelocitySprintRow } from "./velocity";

// Velocity from the scope rows (12_Metrics §3, ADR-0091).

const sprint = (over: Partial<VelocitySprintRow> = {}): VelocitySprintRow => ({
  id: "s1",
  name: "S1",
  completedAt: new Date("2026-12-20T10:00:00Z"),
  scopeSnapshotAt: new Date("2026-12-07T09:00:00Z"),
  scopeSnapshotLate: false,
  points: 99,
  issues: 9,
  ...over,
});

const group = (over: Partial<ScopeOutcomeGroup>): ScopeOutcomeGroup => ({
  sprintId: "s1",
  committed: true,
  outcome: "DONE",
  points: 0,
  issues: 0,
  ...over,
});

describe("velocitySprint", () => {
  it("reports the audit's S1 as 13 committed, 3 completed, 10 carried over", () => {
    const result = velocitySprint(sprint(), [
      group({ outcome: "DONE", points: 3, issues: 1 }),
      group({ outcome: "CARRIED_OVER", points: 10, issues: 2 }),
    ]);
    expect(result).toMatchObject({
      points: 3,
      issues: 1,
      committedPoints: 13,
      committedIssues: 3,
      carriedOverPoints: 10,
      carriedOverIssues: 2,
      addedPoints: 0,
      removedPoints: 0,
      scopeTracking: "AT_START",
      completedAt: "2026-12-20T10:00:00.000Z",
    });
  });

  it("counts added and removed scope, and completed work whatever its origin", () => {
    const result = velocitySprint(sprint(), [
      group({ outcome: "DONE", points: 5, issues: 1 }),
      group({ outcome: "REMOVED", points: 2, issues: 1 }),
      group({ committed: false, outcome: "DONE", points: 3, issues: 1 }),
      group({ committed: false, outcome: "CARRIED_OVER", points: 1, issues: 1 }),
    ]);
    expect(result).toMatchObject({
      points: 8,
      committedPoints: 7,
      addedPoints: 4,
      removedPoints: 2,
      carriedOverPoints: 1,
    });
    // committed + added − removed = completed + carried over.
    expect(7 + 4 - 2).toBe(8 + 1);
  });

  it("keeps the v1 figure for a sprint without recorded scope", () => {
    const result = velocitySprint(sprint({ scopeSnapshotAt: null, completedAt: null }), []);
    expect(result).toMatchObject({ points: 99, issues: 9, committedPoints: null, scopeTracking: "NONE", completedAt: null });
  });

  it("keeps the v1 figure when scope was recorded but no outcome was", () => {
    expect(velocitySprint(sprint(), [group({ outcome: null, points: 4 })]).scopeTracking).toBe("NONE");
  });

  it("says when the scope was recorded late", () => {
    expect(velocitySprint(sprint({ scopeSnapshotLate: true }), [group({ points: 1 })]).scopeTracking).toBe("LATE");
  });

  it("ignores other sprints' rows", () => {
    expect(velocitySprint(sprint(), [group({ points: 1 }), group({ sprintId: "s2", points: 50 })]).committedPoints).toBe(1);
  });
});
