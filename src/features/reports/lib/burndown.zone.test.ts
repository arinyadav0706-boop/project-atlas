import { describe, expect, it } from "vitest";
import { buildBurndown, buildScopeBurndown, type BurndownIssue, type ScopeIssue, type StatusTransition } from "./burndown";

// TZ-3: a burndown day is the organization's calendar day (ADR-0095), so a
// completion counts on the day it fell on in the org's zone — the day Home's
// Completed and Delivery give it.

const utc = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const days = <T extends { start?: true }>(points: T[]) => points.filter((p) => !p.start);
const IST = "Asia/Kolkata";
const NY = "America/New_York";

const issue = (id: string, over: Partial<BurndownIssue> = {}): BurndownIssue => ({
  id,
  status: "DONE",
  storyPoints: 2,
  estimateMinutes: null,
  ...over,
});
const done = (issueId: string, at: string): StatusTransition => ({ issueId, from: "TODO", to: "DONE", at: new Date(at) });
const AFTER = utc("2027-02-01");

describe("burndown days in Asia/Kolkata", () => {
  // Mon 7 Dec → Fri 11 Dec.
  const SPRINT = { startDate: utc("2026-12-07"), endDate: utc("2026-12-11") };
  // 20:00Z on the 8th is 01:30 on the 9th in Kolkata.
  const issues = [issue("a"), issue("b", { status: "TODO" })];
  const history = [done("a", "2026-12-08T20:00:00Z")];

  it("counts a completion between midnight and 05:30 on its own IST day", () => {
    const series = buildBurndown(issues, history, SPRINT, "points", AFTER, IST);
    expect(days(series.points).map((p) => p.remaining)).toEqual([4, 4, 2, 2, 2]);
  });

  it("counts it on the UTC day for an organization on UTC", () => {
    const series = buildBurndown(issues, history, SPRINT, "points", AFTER, "UTC");
    expect(days(series.points).map((p) => p.remaining)).toEqual([4, 2, 2, 2, 2]);
    // The default is UTC, the zone of an organization without a policy.
    expect(buildBurndown(issues, history, SPRINT, "points", AFTER).points).toEqual(series.points);
  });

  it("samples the start point at the start of the first IST day", () => {
    // Done at 21:00Z on the 6th: 02:30 on the 7th in Kolkata, so not done
    // when the sprint began there; on UTC it was done the evening before.
    const early = [done("a", "2026-12-06T21:00:00Z")];
    expect(buildBurndown(issues, early, SPRINT, "points", AFTER, IST).points[0]).toMatchObject({ start: true, remaining: 4 });
    expect(buildBurndown(issues, early, SPRINT, "points", AFTER, "UTC").points[0]).toMatchObject({ start: true, remaining: 2 });
  });

  it("ends a sprint completed after IST midnight on the IST day", () => {
    // 19:00Z on the 11th is 00:30 on the 12th in Kolkata: one day late there.
    const window = { ...SPRINT, completedAt: new Date("2026-12-11T19:00:00Z") };
    expect(days(buildBurndown(issues, history, window, "points", AFTER, IST).points).at(-1)?.day).toBe("2026-12-12");
    expect(days(buildBurndown(issues, history, window, "points", AFTER, "UTC").points).at(-1)?.day).toBe("2026-12-11");
  });

  it("places a mid-sprint addition on its IST day in v2", () => {
    const S = "s";
    const scopeIssue = (id: string, over: Partial<ScopeIssue> = {}): ScopeIssue => ({
      ...issue(id, { status: "TODO" }),
      createdAt: utc("2026-11-01"),
      deletedAt: null,
      sprintId: S,
      ...over,
    });
    const run = (zone: string) =>
      buildScopeBurndown(
        S,
        { takenAt: new Date("2026-12-07T04:00:00Z"), rows: [{ issueId: "a", committed: true, storyPoints: 2, estimateMinutes: null, outcome: null }] },
        [scopeIssue("a"), scopeIssue("b")],
        [],
        // 19:00Z on the 8th is 00:30 on the 9th in Kolkata.
        [{ issueId: "b", from: null, to: S, at: new Date("2026-12-08T19:00:00Z") }],
        SPRINT,
        "points",
        AFTER,
        zone,
      );
    expect(days(run(IST).points).map((p) => p.scope)).toEqual([2, 2, 4, 4, 4]);
    expect(days(run("UTC").points).map((p) => p.scope)).toEqual([2, 4, 4, 4, 4]);
  });
});

describe("burndown days across a DST change (America/New_York, 8 March 2026)", () => {
  // Fri 6 Mar → Tue 10 Mar; clocks go forward at 02:00 on Sunday the 8th.
  const SPRINT = { startDate: utc("2026-03-06"), endDate: utc("2026-03-10") };

  it("ends the 23-hour day at 04:00Z, not at a fixed-offset 05:00Z", () => {
    // 03:59Z on the 9th is 23:59 EDT on the 8th; 04:30Z is 00:30 EDT on the 9th.
    const series = buildBurndown(
      [issue("a"), issue("b")],
      [done("a", "2026-03-09T03:59:00Z"), done("b", "2026-03-09T04:30:00Z")],
      SPRINT,
      "points",
      AFTER,
      NY,
    );
    expect(days(series.points).map((p) => p.remaining)).toEqual([4, 4, 2, 0, 0]);
  });

  it("keeps the evening before the change on its EST day", () => {
    // 04:30Z on the 7th is 23:30 EST on the 6th.
    const series = buildBurndown([issue("a")], [done("a", "2026-03-07T04:30:00Z")], SPRINT, "points", AFTER, NY);
    expect(days(series.points).map((p) => p.remaining)).toEqual([0, 0, 0, 0, 0]);
    expect(buildBurndown([issue("a")], [done("a", "2026-03-07T04:30:00Z")], SPRINT, "points", AFTER, "UTC").points.map((p) => p.remaining)).toEqual([2, 2, 0, 0, 0, 0]);
  });
});
