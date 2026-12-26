import { describe, expect, it } from "vitest";
import { parsePeriod, periodWindows } from "./home-period";

// Wednesday 2026-12-16, 10:00 UTC.
const NOW = new Date("2026-12-16T10:00:00.000Z");
const iso = (d: Date) => d.toISOString();

describe("parsePeriod", () => {
  it("accepts the three periods and falls back to week", () => {
    expect(parsePeriod("sprint")).toBe("sprint");
    expect(parsePeriod("30d")).toBe("30d");
    expect(parsePeriod("year")).toBe("week");
    expect(parsePeriod(undefined)).toBe("week");
  });
});

describe("periodWindows (02_home BR-18)", () => {
  it("week: due to the end of Sunday, completed since Monday against last week to the same moment", () => {
    const w = periodWindows("week", NOW, null);
    // Monday to Sunday only: overdue work from earlier weeks is not "due this week".
    expect(iso(w.dueFrom)).toBe("2026-12-14T00:00:00.000Z");
    expect(iso(w.dueBefore)).toBe("2026-12-21T00:00:00.000Z");
    expect(iso(w.completedFrom)).toBe("2026-12-14T00:00:00.000Z");
    expect(iso(w.previousFrom)).toBe("2026-12-07T00:00:00.000Z");
    expect(iso(w.previousTo)).toBe("2026-12-09T10:00:00.000Z");
    expect(w.days).toEqual(["2026-12-14", "2026-12-15", "2026-12-16"]);
  });

  it("week on a Monday has one day and a Sunday is still this week", () => {
    expect(periodWindows("week", new Date("2026-12-14T08:00:00Z"), null).days).toEqual(["2026-12-14"]);
    expect(iso(periodWindows("week", new Date("2026-12-20T23:00:00Z"), null).dueBefore)).toBe("2026-12-21T00:00:00.000Z");
  });

  it("sprint: due by the end of its last day, completed since it began, against the same span before", () => {
    const sprint = { startDate: new Date("2026-12-10T00:00:00Z"), endDate: new Date("2026-12-23T00:00:00Z") };
    const w = periodWindows("sprint", NOW, sprint);
    expect(iso(w.dueFrom)).toBe("2026-12-10T00:00:00.000Z");
    expect(iso(w.dueBefore)).toBe("2026-12-24T00:00:00.000Z");
    expect(iso(w.completedFrom)).toBe("2026-12-10T00:00:00.000Z");
    expect(iso(w.previousTo)).toBe("2026-12-10T00:00:00.000Z");
    expect(iso(w.previousFrom)).toBe("2026-12-03T14:00:00.000Z");
    expect(w.days).toHaveLength(7);
  });

  it("sprint without a sprint behaves as week", () => {
    expect(periodWindows("sprint", NOW, null)).toEqual(periodWindows("week", NOW, null));
  });

  it("30 days: thirty days of sparkline, due in the next 30 days", () => {
    const w = periodWindows("30d", NOW, null);
    expect(w.days).toHaveLength(30);
    expect(w.days.at(-1)).toBe("2026-12-16");
    expect(iso(w.dueFrom)).toBe("2026-12-16T00:00:00.000Z");
    expect(iso(w.dueBefore)).toBe("2027-01-16T00:00:00.000Z");
    // Whole days, the sparkline's first day, so the Issues list can name them.
    expect(iso(w.completedFrom)).toBe("2026-11-17T00:00:00.000Z");
    expect(w.days[0]).toBe("2026-11-17");
    expect(w.previousTo).toEqual(w.completedFrom);
    expect(iso(w.previousFrom)).toBe("2026-10-18T00:00:00.000Z");
  });
});
