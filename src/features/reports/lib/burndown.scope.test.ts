import { describe, expect, it } from "vitest";
import {
  buildBurndown,
  buildScopeBurndown,
  drawnPoints,
  type MembershipChange,
  type ScopeIssue,
  type ScopeRow,
  type StatusTransition,
} from "./burndown";

// Burndown v2 (ADR-0091): committed scope at start, membership replayed, and a
// completed sprint that ends at what it carried over rather than at zero.

const utc = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const at = (iso: string) => new Date(iso);
const days = <T extends { start?: true }>(points: T[]) => points.filter((p) => !p.start);

const S = "sprint-1";
// Mon 7 Dec → Fri 11 Dec, five days.
const SPRINT = { startDate: utc("2026-12-07"), endDate: utc("2026-12-11") };
const TAKEN = at("2026-12-07T09:00:00Z");
const AFTER = utc("2027-01-15");

const issue = (id: string, over: Partial<ScopeIssue> = {}): ScopeIssue => ({
  id,
  status: "TODO",
  storyPoints: 1,
  estimateMinutes: null,
  createdAt: utc("2026-11-01"),
  deletedAt: null,
  sprintId: S,
  ...over,
});

const row = (issueId: string, storyPoints: number, over: Partial<ScopeRow> = {}): ScopeRow => ({
  issueId,
  committed: true,
  storyPoints,
  estimateMinutes: null,
  outcome: null,
  ...over,
});

const done = (issueId: string, when: string): StatusTransition => ({ issueId, from: "TODO", to: "DONE", at: at(when) });
const moved = (issueId: string, from: string | null, to: string | null, when: string): MembershipChange => ({
  issueId,
  from,
  to,
  at: at(when),
});

describe("the audit's sprint S1: 13 committed, 3 done, 10 carried over", () => {
  const completedAt = at("2026-12-11T17:00:00Z");
  const rows = [
    row("a", 3, { outcome: "DONE" }),
    row("b", 5, { outcome: "CARRIED_OVER" }),
    row("c", 5, { outcome: "CARRIED_OVER" }),
  ];
  const issues = [
    issue("a", { status: "DONE", storyPoints: 3 }),
    // Back in the backlog after the close.
    issue("b", { storyPoints: 5, sprintId: null }),
    issue("c", { storyPoints: 5, sprintId: null }),
  ];
  // The close's own moves, written just after the sprint flipped.
  const changes = [
    moved("b", S, null, "2026-12-11T17:00:00.050Z"),
    moved("c", S, null, "2026-12-11T17:00:00.050Z"),
  ];
  const series = buildScopeBurndown(
    S,
    { takenAt: TAKEN, rows },
    issues,
    [done("a", "2026-12-09T10:00:00Z")],
    changes,
    { ...SPRINT, completedAt },
    "points",
    AFTER,
  );

  it("starts from the committed scope", () => {
    expect(series.committed).toBe(13);
    expect(series.points[0]).toMatchObject({ start: true, remaining: 13, ideal: 13, scope: 13 });
  });

  it("ends at the carried-over amount, not at zero", () => {
    expect(series.carriedOver).toBe(10);
    expect(series.points.at(-1)).toMatchObject({ day: "2026-12-11", remaining: 10, scope: 13 });
    expect(days(series.points).map((p) => p.remaining)).toEqual([13, 13, 10, 10, 10]);
  });

  it("does not read the close's carry-over moves as scope removed", () => {
    expect(series.removed).toBe(0);
    expect(series.added).toBe(0);
  });

  it("v1 over the same sprint is the defect: it burns 3 → 0", () => {
    const v1 = buildBurndown([issue("a", { status: "DONE", storyPoints: 3 })], [done("a", "2026-12-09T10:00:00Z")], SPRINT, "points", AFTER);
    expect(v1.scope).toBe(3);
    expect(v1.points.at(-1)!.remaining).toBe(0);
  });
});

describe("scope that changes mid-sprint", () => {
  const rows = [row("a", 5), row("b", 3)];

  it("steps up on the day an issue is moved in, and remaining = committed + added − removed − done", () => {
    const series = buildScopeBurndown(
      S,
      { takenAt: TAKEN, rows },
      [issue("a", { storyPoints: 5, status: "DONE" }), issue("b", { storyPoints: 3, sprintId: null }), issue("x", { storyPoints: 8 })],
      [done("a", "2026-12-10T12:00:00Z")],
      [moved("x", null, S, "2026-12-08T11:00:00Z"), moved("b", S, null, "2026-12-09T15:00:00Z")],
      { ...SPRINT, active: true },
      "points",
      at("2026-12-11T12:00:00Z"),
    );
    const d = days(series.points);
    expect(d.map((p) => p.scope)).toEqual([8, 16, 13, 13, 13]);
    expect(d.map((p) => [p.added, p.removed])).toEqual([[0, 0], [8, 0], [0, 3], [0, 0], [0, 0]]);
    expect(d.map((p) => p.remaining)).toEqual([8, 16, 13, 8, 8]);
    expect(series).toMatchObject({ committed: 8, added: 8, removed: 3, carriedOver: null });
    // The identity, on the last drawn day: 8 + 8 − 3 − 5 = 8.
    expect(series.committed + series.added - series.removed - 5).toBe(d.at(-1)!.remaining);
    // The ideal runs from what was committed, not from today's scope.
    expect(series.points[0]!.ideal).toBe(8);
  });

  it("counts an issue created straight into the sprint as added that day", () => {
    const series = buildScopeBurndown(
      S,
      { takenAt: TAKEN, rows: [row("a", 2)] },
      [issue("a", { storyPoints: 2 }), issue("new", { storyPoints: 4, createdAt: at("2026-12-09T08:00:00Z") })],
      [],
      [],
      SPRINT,
      "points",
      AFTER,
    );
    expect(days(series.points).map((p) => p.added)).toEqual([0, 0, 4, 0, 0]);
    expect(series.added).toBe(4);
  });

  it("treats an issue deleted mid-sprint as removed that day", () => {
    const series = buildScopeBurndown(
      S,
      { takenAt: TAKEN, rows: [row("a", 2), row("gone", 3)] },
      [issue("a", { storyPoints: 2 }), issue("gone", { storyPoints: 3, deletedAt: at("2026-12-08T10:00:00Z") })],
      [],
      [],
      SPRINT,
      "points",
      AFTER,
    );
    expect(days(series.points).map((p) => p.scope)).toEqual([5, 2, 2, 2, 2]);
    expect(series.removed).toBe(3);
  });

  it("sizes committed issues as they were at the start, even if re-estimated since", () => {
    const series = buildScopeBurndown(
      S,
      { takenAt: TAKEN, rows: [row("a", 3)] },
      [issue("a", { storyPoints: 8 })],
      [],
      [],
      SPRINT,
      "points",
      AFTER,
    );
    expect(series.committed).toBe(3);
    expect(days(series.points).every((p) => p.remaining === 3)).toBe(true);
  });

  it("ignores moves made before the scope was recorded (planning, not scope change)", () => {
    const series = buildScopeBurndown(
      S,
      { takenAt: TAKEN, rows: [row("a", 2)] },
      [issue("a", { storyPoints: 2 })],
      [],
      [moved("a", null, S, "2026-12-01T10:00:00Z")],
      SPRINT,
      "points",
      AFTER,
    );
    expect(series.added).toBe(0);
  });
});

describe("a snapshot taken late (ADR-0091 §5)", () => {
  it("holds the recorded scope on the days before it and replays moves only after", () => {
    const takenAt = at("2026-12-09T12:00:00Z");
    const series = buildScopeBurndown(
      S,
      { takenAt, rows: [row("a", 2), row("b", 3)] },
      [issue("a", { storyPoints: 2 }), issue("b", { storyPoints: 3, sprintId: null })],
      [],
      [moved("b", null, S, "2026-12-08T10:00:00Z"), moved("b", S, null, "2026-12-10T10:00:00Z")],
      { ...SPRINT, active: true },
      "points",
      at("2026-12-11T12:00:00Z"),
    );
    expect(days(series.points).map((p) => p.scope)).toEqual([5, 5, 5, 2, 2]);
    expect(series.removed).toBe(3);
  });
});

describe("the ideal (ADR-0091 §4)", () => {
  it("reaches zero at the end of a one-day sprint", () => {
    const oneDay = { startDate: at("2026-12-07T09:00:00Z"), endDate: at("2026-12-07T17:00:00Z") };
    const series = buildScopeBurndown(
      S,
      { takenAt: at("2026-12-07T09:00:00Z"), rows: [row("a", 4)] },
      [issue("a", { storyPoints: 4 })],
      [],
      [],
      oneDay,
      "points",
      AFTER,
    );
    expect(series.points.map((p) => p.ideal)).toEqual([4, 0]);
    expect(series.points[0]!.start).toBe(true);
  });

  it("reaches zero at the end of a one-day sprint in v1 too", () => {
    const oneDay = { startDate: at("2026-12-07T09:00:00Z"), endDate: at("2026-12-07T17:00:00Z") };
    const series = buildBurndown([issue("a", { storyPoints: 4 })], [], oneDay, "points", AFTER);
    expect(series.points.map((p) => p.ideal)).toEqual([4, 0]);
  });

  it("is a straight line from committed at the start to zero at the end of the last planned day", () => {
    const series = buildScopeBurndown(S, { takenAt: TAKEN, rows: [row("a", 10)] }, [issue("a", { storyPoints: 10 })], [], [], SPRINT, "points", AFTER);
    expect(series.points.map((p) => p.ideal)).toEqual([10, 8, 6, 4, 2, 0]);
  });
});

describe("where the line stops", () => {
  const rows = [row("a", 2, { outcome: "CARRIED_OVER" })];
  const issues = [issue("a", { storyPoints: 2, sprintId: null })];

  it("a sprint completed early stops on its completion day", () => {
    const series = buildScopeBurndown(S, { takenAt: TAKEN, rows }, issues, [], [], { ...SPRINT, completedAt: at("2026-12-09T15:00:00Z") }, "points", AFTER);
    expect(drawnPoints(days(series.points)).map((p) => p.day)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09"]);
    expect(days(series.points)).toHaveLength(5);
    expect(drawnPoints(series.points).at(-1)!.remaining).toBe(2);
  });

  it("a sprint completed late runs on to its completion day with the ideal at zero", () => {
    const series = buildScopeBurndown(S, { takenAt: TAKEN, rows }, issues, [], [], { ...SPRINT, completedAt: at("2026-12-14T15:00:00Z") }, "points", AFTER);
    expect(days(series.points).at(-1)).toMatchObject({ day: "2026-12-14", remaining: 2, ideal: 0 });
  });

  it("an active sprint past its end runs on to today (overdue)", () => {
    const series = buildScopeBurndown(
      S,
      { takenAt: TAKEN, rows: [row("a", 2)] },
      [issue("a", { storyPoints: 2 })],
      [],
      [],
      { ...SPRINT, active: true },
      "points",
      at("2026-12-16T10:00:00Z"),
    );
    expect(days(series.points).at(-1)).toMatchObject({ day: "2026-12-16", remaining: 2, ideal: 0 });
    expect(days(series.points)).toHaveLength(10);
  });

  it("a sprint not yet started draws nothing", () => {
    const series = buildScopeBurndown(S, { takenAt: TAKEN, rows: [row("a", 2)] }, [issue("a")], [], [], SPRINT, "points", utc("2026-12-01"));
    expect(drawnPoints(series.points)).toHaveLength(0);
    expect(series.flatReason).toBeNull();
  });
});

describe("units and counters", () => {
  it("counts every issue once in the issues unit, added ones included", () => {
    const series = buildScopeBurndown(
      S,
      { takenAt: TAKEN, rows: [row("a", 0), row("b", 0)] },
      [issue("a"), issue("b"), issue("x", { sprintId: S })],
      [],
      [moved("x", null, S, "2026-12-08T10:00:00Z")],
      SPRINT,
      "issues",
      AFTER,
    );
    expect(series.committed).toBe(2);
    expect(series.added).toBe(1);
    expect(series.issueCount).toBe(3);
  });

  it("counts unsized issues by their frozen size", () => {
    const series = buildScopeBurndown(
      S,
      { takenAt: TAKEN, rows: [{ ...row("a", 0), storyPoints: null }] },
      [issue("a", { storyPoints: 5 })],
      [],
      [],
      SPRINT,
      "points",
      AFTER,
    );
    expect(series.unsized).toBe(1);
    expect(series.flatReason).toBe("NO_SIZE");
  });
});
