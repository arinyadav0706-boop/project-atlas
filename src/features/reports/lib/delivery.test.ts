import { describe, expect, it } from "vitest";
import {
  averageThroughput,
  cycleDurationMs,
  cycleTimeOf,
  cycleTimeStats,
  deliveryIssuesHref,
  deliveryWeeks,
  rollup,
  teamKeyId,
  teamKeyOf,
  totalOf,
  weekIndexOf,
  weeklyDelivery,
  weeksWindow,
  type RollupCell,
} from "./delivery";

const DAY = 86_400_000;
const at = (iso: string) => new Date(iso);

describe("deliveryWeeks (12_Metrics §13: the organization's Monday-start weeks)", () => {
  it("ends with the week containing today, oldest first, Monday to Sunday", () => {
    // Today is Sunday 27 Dec 2026 on the organization's clock.
    const weeks = deliveryWeeks(at("2026-12-27T00:00:00Z"), 3);
    expect(weeks).toEqual([
      { start: "2026-12-07", end: "2026-12-13", partial: false },
      { start: "2026-12-14", end: "2026-12-20", partial: false },
      { start: "2026-12-21", end: "2026-12-27", partial: true },
    ]);
  });

  it("starts a new week on Monday", () => {
    expect(deliveryWeeks(at("2026-12-28T00:00:00Z"), 1)[0]).toMatchObject({ start: "2026-12-28", end: "2027-01-03" });
  });

  it("covers [first Monday, day after the last Sunday) as instants", () => {
    const window = weeksWindow(deliveryWeeks(at("2026-12-23T00:00:00Z"), 2), "UTC")!;
    expect(window.from.toISOString()).toBe("2026-12-14T00:00:00.000Z");
    expect(window.to.toISOString()).toBe("2026-12-28T00:00:00.000Z");
  });

  it("puts Sunday 23:59 in its week and Monday 00:00 in the next", () => {
    const weeks = deliveryWeeks(at("2026-12-23T10:00:00Z"), 2);
    expect(weekIndexOf(at("2026-12-20T23:59:59Z"), weeks, "UTC")).toBe(0);
    expect(weekIndexOf(at("2026-12-21T00:00:00Z"), weeks, "UTC")).toBe(1);
    expect(weekIndexOf(at("2026-12-13T23:59:59Z"), weeks, "UTC")).toBe(-1);
  });

  it("reads the week's instants in the organization's zone (ADR-0095)", () => {
    const weeks = deliveryWeeks(at("2026-12-23T00:00:00Z"), 2);
    const window = weeksWindow(weeks, "Asia/Kolkata")!;
    // Monday 00:00 IST is Sunday 18:30 UTC.
    expect(window.from.toISOString()).toBe("2026-12-13T18:30:00.000Z");
    expect(window.to.toISOString()).toBe("2026-12-27T18:30:00.000Z");
    // Monday 21 Dec 01:00 IST belongs to that Monday's week, not the one before.
    expect(weekIndexOf(at("2026-12-20T19:30:00Z"), weeks, "Asia/Kolkata")).toBe(1);
    expect(weekIndexOf(at("2026-12-20T19:30:00Z"), weeks, "UTC")).toBe(0);
  });
});

describe("cycleTimeStats (12_Metrics §5)", () => {
  it("is null throughout for an empty sample, never zero", () => {
    expect(cycleTimeStats([])).toEqual({ sampleSize: 0, meanDays: null, medianDays: null, p85Days: null });
  });

  it("gives mean, median and the nearest-rank 85th percentile in days to 1 dp", () => {
    // 1..10 days: mean 5.5, median 5.5, p85 = rank ceil(8.5) = 9th = 9 days.
    const stats = cycleTimeStats(Array.from({ length: 10 }, (_, i) => (i + 1) * DAY));
    expect(stats).toEqual({ sampleSize: 10, meanDays: 5.5, medianDays: 5.5, p85Days: 9 });
  });

  it("takes the one value of a single-issue sample for every figure", () => {
    expect(cycleTimeStats([1.25 * DAY])).toEqual({ sampleSize: 1, meanDays: 1.3, medianDays: 1.3, p85Days: 1.3 });
  });

  it("is not thrown by input order", () => {
    expect(cycleTimeStats([9 * DAY, 1 * DAY, 2 * DAY]).medianDays).toBe(2);
  });
});

describe("cycle duration (first In Progress → Resolved at)", () => {
  it("measures a reopened-and-redone issue to its latest finish (audit scenario A)", () => {
    const now = Date.now();
    // In Progress 60 days ago, Done 50 days ago, reopened, Done again 5 days ago.
    const issue = { startedAt: new Date(now - 60 * DAY), resolvedAt: new Date(now - 5 * DAY) };
    expect(cycleDurationMs(issue)).toBe(55 * DAY);
  });

  it("can't measure an issue with no recorded start, or a start not before its end", () => {
    expect(cycleDurationMs({ startedAt: null, resolvedAt: at("2026-12-01") })).toBeNull();
    expect(cycleDurationMs({ startedAt: at("2026-12-02"), resolvedAt: at("2026-12-01") })).toBeNull();
  });

  it("counts every finished issue as done, measured or not", () => {
    const result = cycleTimeOf([
      { startedAt: at("2026-12-01"), resolvedAt: at("2026-12-03") },
      { startedAt: null, resolvedAt: at("2026-12-03") },
    ]);
    expect(result).toMatchObject({ doneCount: 2, sampleSize: 1, medianDays: 2 });
  });
});

describe("weeklyDelivery", () => {
  const weeks = deliveryWeeks(at("2026-12-23T10:00:00Z"), 2);

  it("buckets throughput and cycle time by the week of Resolved at", () => {
    const result = weeklyDelivery(
      [
        { startedAt: at("2026-12-10T00:00:00Z"), resolvedAt: at("2026-12-15T00:00:00Z") }, // 5 d, week 1
        { startedAt: null, resolvedAt: at("2026-12-16T00:00:00Z") }, // week 1, unmeasured
        { startedAt: at("2026-12-20T00:00:00Z"), resolvedAt: at("2026-12-22T00:00:00Z") }, // 2 d, week 2
      ],
      weeks,
      "UTC",
    );
    expect(result.map((w) => [w.start, w.completed, w.sampleSize, w.medianDays])).toEqual([
      ["2026-12-14", 2, 1, 5],
      ["2026-12-21", 1, 1, 2],
    ]);
  });

  it("leaves a week with nothing finished at zero, with no cycle figures", () => {
    const result = weeklyDelivery([], weeks, "UTC");
    expect(result[0]).toMatchObject({ completed: 0, sampleSize: 0, medianDays: null, p85Days: null });
  });

  it("averages whole weeks only, so the running week can't drag it down", () => {
    const result = weeklyDelivery(
      [{ startedAt: null, resolvedAt: at("2026-12-15T00:00:00Z") }, { startedAt: null, resolvedAt: at("2026-12-16T00:00:00Z") }],
      weeks,
      "UTC",
    );
    expect(averageThroughput(result)).toBe(2);
    expect(averageThroughput(weeklyDelivery([], deliveryWeeks(at("2026-12-23T00:00:00Z"), 1), "UTC"))).toBeNull();
  });
});

describe("rollup", () => {
  const cells: RollupCell[] = [
    { projectId: "p1", team: teamKeyOf(true, "t1"), status: "TODO", count: 3 },
    { projectId: "p1", team: teamKeyOf(true, null), status: "IN_PROGRESS", count: 2 },
    { projectId: "p2", team: teamKeyOf(false, null), status: "IN_REVIEW", count: 1 },
    { projectId: "p2", team: teamKeyOf(true, "t1"), status: "DONE", count: 4 },
  ];

  it("sums open by status and done separately", () => {
    const byProject = rollup(cells, (c) => c.projectId);
    expect(byProject.get("p1")).toEqual({ TODO: 3, IN_PROGRESS: 2, IN_REVIEW: 0, open: 5, done: 0 });
    expect(byProject.get("p2")).toEqual({ TODO: 0, IN_PROGRESS: 0, IN_REVIEW: 1, open: 1, done: 4 });
  });

  it("gives the same totals by project and by team", () => {
    const byProject = totalOf(rollup(cells, (c) => c.projectId).values());
    const byTeam = rollup(cells, (c) => teamKeyId(c.team));
    expect([...byTeam.keys()].sort()).toEqual(["NO_TEAM", "UNASSIGNED", "t1"]);
    expect(totalOf(byTeam.values())).toEqual(byProject);
  });
});

describe("deliveryIssuesHref (a number opens what it counts)", () => {
  const all = { projectId: null, teamId: null };

  it("opens a week's finished issues across projects in the Issues workspace", () => {
    expect(deliveryIssuesHref(all, { kind: "completed", from: "2026-12-14", to: "2026-12-20" })).toBe(
      "/issues?completedFrom=2026-12-14&completedTo=2026-12-20&scope=all",
    );
  });

  it("opens a project's own list, flat, when one project is in scope", () => {
    expect(
      deliveryIssuesHref({ projectId: "p1", teamId: "t1" }, { kind: "completed", from: "2026-12-14", to: "2026-12-20" }),
    ).toBe("/projects/p1/issues?completedFrom=2026-12-14&completedTo=2026-12-20&teamId=t1&group=none");
  });

  it("narrows a project row to that project and keeps the page's team", () => {
    expect(deliveryIssuesHref({ projectId: null, teamId: "t1" }, { kind: "status", status: "IN_REVIEW" }, { projectId: "p2" })).toBe(
      "/projects/p2/issues?status=IN_REVIEW&teamId=t1",
    );
  });

  it("opens a team row's or the Unassigned row's open issues", () => {
    expect(deliveryIssuesHref(all, { kind: "open" }, { team: { kind: "TEAM", teamId: "t9" } })).toBe("/issues?openOnly=true&teamId=t9&scope=all");
    expect(deliveryIssuesHref(all, { kind: "open" }, { team: { kind: "UNASSIGNED" } })).toBe("/issues?openOnly=true&unassigned=true&scope=all");
  });

  it("opens No team as the list's noTeam (RP-22)", () => {
    expect(deliveryIssuesHref(all, { kind: "open" }, { team: { kind: "NO_TEAM" } })).toBe("/issues?openOnly=true&noTeam=true&scope=all");
  });
});
