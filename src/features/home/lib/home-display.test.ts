import { describe, expect, it } from "vitest";
import {
  barShares,
  burnUpGeometry,
  hoursText,
  sparkPath,
  sprintLine,
  versusPrevious,
} from "@/features/home/lib/home-display";
import type { HomeSprintDto } from "@/features/home/types/home.types";

function sprint(overrides: Partial<HomeSprintDto> = {}): HomeSprintDto {
  // Scope that never moved, unless a test says otherwise.
  const scope = overrides.scope ?? 62;
  const points = Array.from({ length: 10 }, (_, i) => ({
    day: `2026-11-${String(i + 2).padStart(2, "0")}`,
    scope: i < 7 ? scope : null,
    completed: i < 7 ? i * 6 : null,
  }));
  return {
    id: "s",
    name: "Sprint 24",
    projectId: "p",
    day: 7,
    days: 10,
    plannedDays: 10,
    overdueDays: 0,
    unit: "points",
    committed: scope,
    scope,
    completed: 36,
    unsized: 0,
    untrackedDone: 0,
    points,
    previous: null,
    completedByType: [],
    ...overrides,
  };
}

describe("hoursText", () => {
  it("writes hours and minutes the way the timesheet does", () => {
    expect(hoursText(0)).toBe("0h");
    expect(hoursText(45)).toBe("45m");
    expect(hoursText(480)).toBe("8h");
    expect(hoursText(2070)).toBe("34h 30m");
  });
});

describe("sprintLine", () => {
  const s = { name: "Sprint 24", startDate: "2026-11-02T00:00:00Z", endDate: "2026-11-11T00:00:00Z" };
  it("counts calendar days", () => {
    expect(sprintLine(s, new Date("2026-11-08T15:00:00Z"))).toBe("Sprint 24, day 7 of 10");
  });
  it("calls an active sprint past its end overdue, and says when one starts", () => {
    expect(sprintLine(s, new Date("2026-11-13T09:00:00Z"))).toBe("Sprint 24 · overdue by 2 days");
    expect(sprintLine(s, new Date("2026-11-01T09:00:00Z"))).toBe("Sprint 24 · starts in 1 day");
  });
});

describe("sparkPath", () => {
  it("needs two points and stays inside the box", () => {
    expect(sparkPath([3])).toBeNull();
    expect(sparkPath([0, 0, 0])).toBeNull();
    const path = sparkPath([0, 2, 4])!;
    expect(path.startsWith("M2.0 15.0")).toBe(true);
    expect(path.endsWith("L34.0 3.0")).toBe(true);
  });
});

describe("burnUpGeometry", () => {
  it("draws actual up to the last drawn day and puts the dot there", () => {
    const g = burnUpGeometry(sprint());
    expect(g.actual?.split(" L")).toHaveLength(7);
    expect(g.area?.endsWith("Z")).toBe(true);
    expect(g.dot?.left).toBeCloseTo((30 + (6 * 480) / 9) / 540);
    expect(g.ideal).toBe(`M30.0 140 L510.0 ${(140 - 120).toFixed(1)}`);
  });

  it("labels today and keeps clear of it", () => {
    const g = burnUpGeometry(sprint());
    const texts = g.labels.map((l) => l.text);
    expect(texts).toContain("D7 (Today)");
    expect(texts).not.toContain("D6");
    expect(texts).not.toContain("D8");
    expect(g.labels[0]).toMatchObject({ text: "D1", align: "start" });
    expect(g.labels.at(-1)).toMatchObject({ text: "D10", align: "end" });
  });

  it("runs on past the planned end of an overdue sprint, the ideal flat after it", () => {
    const points = Array.from({ length: 13 }, (_, i) => ({ day: `d${i}`, scope: 62, completed: i * 3 }));
    const g = burnUpGeometry(sprint({ points, days: 13, day: 13, plannedDays: 10, overdueDays: 3 }));
    expect(g.labels.at(-1)).toMatchObject({ text: "D13 (Today)", today: true });
    // Up to scope on day 10 (index 9 of 13), then level to today.
    const x9 = (30 + (9 * 480) / 12).toFixed(1);
    expect(g.ideal).toBe(`M30.0 140 L${x9} 20.0 L510.0 20.0`);
  });

  it("thins labels on a long sprint", () => {
    const points = Array.from({ length: 28 }, (_, i) => ({ day: `d${i}`, scope: i < 3 ? 62 : null, completed: i < 3 ? i : null }));
    const g = burnUpGeometry(sprint({ points, days: 28, day: 3 }));
    expect(g.labels.length).toBeLessThanOrEqual(11);
  });

  it("draws the previous sprint as a share of its own scope, against this one's", () => {
    const g = burnUpGeometry(sprint({ scope: 10, previous: { name: "Sprint 23", scope: 50, scopes: [50, 50], completed: [0, 50] } }));
    // All of its 50 points done reads as all of this sprint's 10, under the
    // actual line's 36 at the top of the box: 140 − 10/36 × 120.
    expect(g.previous).toBe("M30.0 140.0 L83.3 106.7");
  });

  it("reads the previous sprint's share against each day's own scope (RP-10)", () => {
    // Day 2: 20 of a scope grown to 40 is half, so half of this sprint's 10.
    const g = burnUpGeometry(sprint({ scope: 10, previous: { name: "Sprint 23", scope: 40, scopes: [20, 40], completed: [0, 20] } }));
    expect(g.previous).toBe(`M30.0 140.0 L83.3 ${(140 - (5 / 36) * 120).toFixed(1)}`);
  });

  it("draws no scope line while scope never left the committed scope", () => {
    expect(burnUpGeometry(sprint()).scope).toBeNull();
  });

  it("steps the scope line on the day scope moved, the ideal still ending at the committed scope (RP-10)", () => {
    const points = [
      { day: "d0", scope: 10, completed: 0 },
      { day: "d1", scope: 15, completed: 3 },
      { day: "d2", scope: 12, completed: 6 },
      { day: "d3", scope: null, completed: null },
    ];
    const g = burnUpGeometry(sprint({ points, days: 4, day: 3, plannedDays: 4, committed: 10, scope: 12, completed: 6 }));
    const x = (i: number) => (30 + (i * 480) / 3).toFixed(1);
    const y = (v: number) => (140 - (v / 15) * 120).toFixed(1);
    expect(g.scope).toBe(`M${x(0)} ${y(10)} L${x(1)} ${y(10)} L${x(1)} ${y(15)} L${x(2)} ${y(15)} L${x(2)} ${y(12)}`);
    expect(g.ideal).toBe(`M${x(0)} 140 L${x(3)} ${y(10)}`);
  });
});

describe("versusPrevious", () => {
  it("compares shares of scope at the same day number", () => {
    // 36 of 62 is 58%; Sprint 23 had 24 of 48 (50%) by day 7.
    const s = sprint({
      completed: 36,
      previous: { name: "Sprint 23", scope: 48, scopes: Array(8).fill(48), completed: [0, 4, 8, 12, 16, 20, 24, 30] },
    });
    expect(versusPrevious(s)).toEqual({ diff: 8, name: "Sprint 23" });
  });
  it("is not fooled by a bigger sprint: more points can still be less of the work", () => {
    // 36 of 62 (58%) against 40 of 50 (80%) by its last day.
    const s = sprint({ completed: 36, previous: { name: "Sprint 23", scope: 50, scopes: [50, 50], completed: [0, 40] } });
    expect(versusPrevious(s)?.diff).toBe(-22);
  });
  it("takes the previous sprint's scope on that day, not its final scope (RP-10)", () => {
    // By its day 2 it had 30 of a 60 in scope then (50%), though it ended at 50.
    const s = sprint({ completed: 36, previous: { name: "Sprint 23", scope: 50, scopes: [60, 60], completed: [0, 30] } });
    expect(versusPrevious(s)?.diff).toBe(8);
  });
  it("is null when the previous sprint had no scope", () => {
    expect(versusPrevious(sprint({ previous: { name: "Sprint 23", scope: 0, scopes: [0, 0], completed: [0, 0] } }))).toBeNull();
  });
  it("is null without a previous sprint", () => {
    expect(versusPrevious(sprint())).toBeNull();
  });
});

describe("barShares", () => {
  it("is a share of the tallest", () => {
    expect(barShares([2, 4, 0])).toEqual([0.5, 1, 0]);
    expect(barShares([0, 0])).toEqual([0, 0]);
  });
});
