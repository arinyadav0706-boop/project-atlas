import { describe, expect, it } from "vitest";
import type { BurndownData, VelocitySprint } from "@/features/reports/types/report.types";
import {
  averageVelocity,
  openIssues,
  sprintChip,
  sprintProgress,
  sprintRange,
  velocityCommitment,
  weekdayDate,
} from "./report-kpis";

const NO_SCOPE = { committed: null, added: null, removed: null, carriedOver: null };

const bar = (points: number, over: Partial<VelocitySprint> = {}): VelocitySprint => ({
  id: `s${points}`,
  name: "s",
  completedAt: null,
  points,
  issues: 1,
  committedPoints: null,
  committedIssues: null,
  carriedOverPoints: null,
  carriedOverIssues: null,
  addedPoints: null,
  removedPoints: null,
  scopeTracking: "NONE",
  ...over,
});

const burndown = (over: Partial<BurndownData> = {}): BurndownData => ({
  unit: "points",
  sprints: [],
  selectedSprintId: "s",
  sprintName: "Sprint 24",
  sprintStatus: "ACTIVE",
  startDate: "2026-11-10",
  endDate: "2026-11-21",
  series: {
    scope: 62,
    points: [
      { day: "2026-11-10", remaining: 62, ideal: 62 },
      { day: "2026-11-17", remaining: 20, ideal: 23 },
      { day: "2026-11-18", remaining: null, ideal: 17 },
    ],
    ...NO_SCOPE,
  },
  scopeTracking: "NONE",
  scopeRecordedOn: null,
  reason: null,
  reasonCode: null,
  issueCount: 30,
  unsized: 2,
  untrackedDone: 1,
  flatReason: null,
  ...over,
});

describe("dates", () => {
  it("writes a sprint's range compactly, across months too", () => {
    expect(sprintRange("2026-11-10", "2026-11-21")).toBe("Nov 10–21");
    expect(sprintRange("2026-11-28", "2026-12-09")).toBe("Nov 28 – Dec 9");
  });

  it("names a start day as 16b does", () => {
    expect(weekdayDate("2026-12-07")).toBe("Mon Dec 7");
  });
});

describe("sprintProgress", () => {
  it("reads the last drawn day, not the planned end (Stitch 16: 42 of 62)", () => {
    expect(sprintProgress(burndown())).toMatchObject({ percent: 68, done: 42, scope: 62, unit: "points" });
  });

  it("falls back to issues when no issue in the sprint has points", () => {
    const pointsless = burndown({ series: { scope: 0, points: [{ day: "2026-11-10", remaining: 0, ideal: 0 }], ...NO_SCOPE } });
    const issues = burndown({
      unit: "issues",
      series: { scope: 10, points: [{ day: "2026-11-10", remaining: 4, ideal: 10 }], ...NO_SCOPE },
    });
    expect(sprintProgress(pointsless, issues)).toMatchObject({ percent: 60, done: 6, unit: "issues" });
  });

  it("measures against what is in the sprint that day when scope is tracked (ADR-0091)", () => {
    // 13 committed, 5 added: 18 in the sprint, 8 left → 10 of 18 done.
    const tracked = burndown({
      series: {
        scope: 13,
        points: [
          { day: "2026-11-10", remaining: 13, ideal: 13, start: true, scope: 13 },
          { day: "2026-11-11", remaining: 8, ideal: 10, scope: 18, added: 5, removed: 0 },
        ],
        committed: 13,
        added: 5,
        removed: 0,
        carriedOver: null,
      },
      scopeTracking: "AT_START",
    });
    expect(sprintProgress(tracked)).toMatchObject({ done: 10, scope: 18, percent: 56 });
  });

  it("has no percent before the sprint starts, and says when it starts", () => {
    const planned = burndown({
      series: null,
      sprintStatus: "PLANNED",
      reasonCode: "NOT_STARTED",
      startDate: "2026-12-07",
    });
    expect(sprintProgress(planned)).toMatchObject({ percent: null, startsOn: "2026-12-07" });
  });
});

describe("the other tiles", () => {
  it("averages the velocity bars shown", () => {
    expect(averageVelocity({ sprints: [48, 52, 55, 51, 58, 60].map((p) => bar(p)) })).toEqual({
      points: 54,
      sprints: 6,
    });
    expect(averageVelocity({ sprints: [] })).toEqual({ points: null, sprints: 0 });
  });

  it("totals committed, completed and carried over across the sprints that recorded scope", () => {
    const sprints = [
      bar(5),
      bar(3, { committedPoints: 13, carriedOverPoints: 10, scopeTracking: "AT_START" }),
      bar(8, { committedPoints: 8, carriedOverPoints: 0, scopeTracking: "LATE" }),
    ];
    expect(velocityCommitment({ sprints })).toEqual({ committed: 21, completed: 11, carriedOver: 10, sprints: 2 });
    expect(velocityCommitment({ sprints: [bar(5)] })).toBeNull();
  });

  it("counts open issues as every live issue not Done", () => {
    const data = {
      total: 148,
      segments: [
        { status: "TODO", label: "", count: 46 },
        { status: "DONE", label: "", count: 50 },
      ],
    };
    expect(openIssues(data)).toEqual({ open: 98, total: 148, done: 50 });
  });

  it("writes the header chip for an active and a planned sprint", () => {
    expect(sprintChip(burndown(), new Date("2026-11-15T12:00:00Z"))).toBe("Sprint 24 · Nov 10–21");
    expect(sprintChip(burndown(), new Date("2026-11-22T08:00:00Z"))).toBe("Sprint 24 · Nov 10–21 · overdue by 1 day");
    expect(sprintChip(burndown({ sprintStatus: "COMPLETED" }), new Date("2026-12-26T08:00:00Z"))).toBe(
      "Sprint 24 · Nov 10–21",
    );
    const today = new Date("2026-12-01T00:00:00Z");
    expect(sprintChip(burndown({ sprintName: "Sprint 1", sprintStatus: "PLANNED", startDate: "2026-12-07" }), today)).toBe(
      "Sprint 1 · planned · starts Mon Dec 7",
    );
    expect(sprintChip(burndown({ sprintName: null }), today)).toBeNull();
  });
});
