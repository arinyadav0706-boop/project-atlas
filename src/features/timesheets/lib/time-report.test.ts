import { describe, expect, it } from "vitest";
import {
  CSV_BOM,
  buildSeries,
  csvCell,
  csvHours,
  csvLine,
  csvPercent,
  expectedPerDay,
  fileSlug,
  percentLabel,
  periodButtonLabel,
  presetOf,
  presetRange,
  rangeDays,
  rangeLabel,
  ratio,
  reportFileName,
  stepRange,
  summaryColumns,
  teamWeekColumns,
  teamWeekFileName,
  bigHoursLabel,
  workingDayCount,
} from "@/features/timesheets/lib/time-report";
import { loggedByDayOption, loggedByDaySummary } from "@/features/timesheets/lib/logged-by-day-option";
import { FALLBACK_CHART_THEME } from "@/shared/components/charts/chart-theme";
import { daysBetween } from "@/features/timesheets/lib/period";

// 36_time_reports v2 / 12_Metrics §10 — the arithmetic and the CSV encoding.

const MON = 1;
const SUN = 0;

describe("expected per day (BR-7)", () => {
  const policies = [{ effectiveFrom: "2000-01-03", weekStartDay: MON }];

  it("counts the first N days of each week, up to and including today", () => {
    const days = daysBetween("2026-11-16", "2026-11-22"); // Mon–Sun
    const perDay = expectedPerDay(days, "2026-11-17", policies, 480, 5);
    expect([...perDay.values()]).toEqual([480, 480, 0, 0, 0, 0, 0]);
    expect(workingDayCount(perDay)).toBe(2);
  });

  it("a whole past month: 22 working days in October 2026", () => {
    const perDay = expectedPerDay(daysBetween("2026-10-01", "2026-10-31"), "2026-12-25", policies, 480, 5);
    expect(workingDayCount(perDay)).toBe(22);
    expect([...perDay.values()].reduce((a, b) => a + b, 0)).toBe(22 * 480);
  });

  it("follows the policy in force on each day when the week start changes mid-period", () => {
    const changed = [
      { effectiveFrom: "2000-01-03", weekStartDay: MON },
      { effectiveFrom: "2026-11-08", weekStartDay: SUN }, // a Sunday
    ];
    const days = daysBetween("2026-11-02", "2026-11-14");
    const perDay = expectedPerDay(days, "2026-12-25", changed, 480, 5);
    // Mon 2–Fri 6 under Monday weeks; then Sun 8–Thu 12 under Sunday weeks.
    expect(days.filter((d) => (perDay.get(d) ?? 0) > 0)).toEqual([
      "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06",
      "2026-11-08", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12",
    ]);
  });

  it("nothing before the first policy, and leave / holidays only once HR is connected", () => {
    const days = daysBetween("1999-12-27", "1999-12-31");
    expect(workingDayCount(expectedPerDay(days, "2026-01-01", policies, 480, 5))).toBe(0);

    const week = daysBetween("2026-11-02", "2026-11-06");
    const hr = {
      hrConnected: true,
      holidays: new Map([["2026-11-03", "Diwali"]]),
      leave: new Map([["2026-11-04", { minutes: 240, type: "CASUAL" }]]),
    };
    expect([...expectedPerDay(week, "2026-12-25", policies, 480, 5, hr).values()]).toEqual([480, 0, 240, 480, 480]);
    expect([...expectedPerDay(week, "2026-12-25", policies, 480, 5, { ...hr, hrConnected: false }).values()]).toEqual([
      480, 480, 480, 480, 480,
    ]);
  });
});

describe("periods (BR-1)", () => {
  it("presets resolve to dates and are recognised again", () => {
    expect(presetRange("this_week", "2026-11-17", MON)).toEqual({ from: "2026-11-16", to: "2026-11-22" });
    expect(presetRange("last_week", "2026-11-17", MON)).toEqual({ from: "2026-11-09", to: "2026-11-15" });
    expect(presetRange("this_month", "2026-11-17", MON)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(presetRange("last_month", "2026-01-10", MON)).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(presetOf("2026-10-01", "2026-10-31", "2026-11-17", MON)).toBe("last_month");
    expect(presetOf("2026-10-02", "2026-10-31", "2026-11-17", MON)).toBeNull();
  });

  it("steppers move by the same length; whole months move by a month", () => {
    expect(stepRange("2026-10-01", "2026-10-31", -1)).toEqual({ from: "2026-09-01", to: "2026-09-30" });
    expect(stepRange("2026-02-01", "2026-02-28", 1)).toEqual({ from: "2026-03-01", to: "2026-03-31" });
    expect(stepRange("2026-11-16", "2026-11-22", 1)).toEqual({ from: "2026-11-23", to: "2026-11-29" });
    expect(rangeDays("2026-01-01", "2027-01-01")).toBe(366);
  });

  it("labels", () => {
    expect(rangeLabel("2026-10-01", "2026-10-31")).toBe("1 – 31 Oct 2026");
    expect(rangeLabel("2026-09-28", "2026-10-04")).toBe("28 Sep – 4 Oct 2026");
    expect(rangeLabel("2026-12-28", "2027-01-03")).toBe("28 Dec 2026 – 3 Jan 2027");
    expect(periodButtonLabel("2026-10-01", "2026-10-31", "2026-11-17", MON)).toBe("Last month · 1 – 31 Oct 2026");
  });
});

describe("series and ratios (BR-6, BR-8)", () => {
  it("every day has a point (explicit zeros); weeks above 62 days", () => {
    const logged = new Map([["2026-10-05", { billable: 60, total: 90 }]]);
    const s = buildSeries("2026-10-01", "2026-10-07", logged, new Map([["2026-10-05", 480]]), MON);
    expect(s.bucket).toBe("day");
    expect(s.points).toHaveLength(7);
    expect(s.points[4]).toEqual({ date: "2026-10-05", billableMinutes: 60, nonBillableMinutes: 30, expectedMinutes: 480 });
    expect(s.points[0]).toEqual({ date: "2026-10-01", billableMinutes: 0, nonBillableMinutes: 0, expectedMinutes: 0 });

    const long = buildSeries("2026-01-01", "2026-03-31", logged, new Map(), MON);
    expect(long.bucket).toBe("week");
    expect(long.points[0]?.date).toBe("2025-12-29");
  });

  it("never divides by zero", () => {
    expect(ratio(10, 0)).toBeNull();
    expect(percentLabel(null)).toBe("—");
    expect(percentLabel(ratio(1056, 1056 - 60))).toBe("106%");
    expect(bigHoursLabel(295_410)).toBe("4,923h 30m");
    expect(bigHoursLabel(0)).toBe("0h");
  });

  it("the chart option stacks billable under non-billable and breaks the expected line on zero days", () => {
    const s = buildSeries("2026-10-01", "2026-10-04", new Map([["2026-10-02", { billable: 120, total: 180 }]]), new Map([["2026-10-02", 480]]), MON);
    const option = loggedByDayOption(s.points, s.bucket, FALLBACK_CHART_THEME);
    const series = option.series as { name: string; stack?: string; data: (number | null)[] }[];
    expect(series.map((x) => [x.name, x.stack ?? null])).toEqual([
      ["Billable", "logged"],
      ["Non-billable", "logged"],
      ["Expected", null],
    ]);
    expect(series[0]!.data).toEqual([0, 2, 0, 0]);
    expect(series[1]!.data).toEqual([0, 1, 0, 0]);
    expect(series[2]!.data).toEqual([null, 8, null, null]);
    expect(loggedByDaySummary(s.points, s.bucket)).toContain("3h in all, 2h billable");
  });
});

describe("CSV (BR-18)", () => {
  it("guards formula cells, quotes per RFC 4180 and ends lines with CRLF", () => {
    expect(csvCell("=SUM(A1:A9)")).toBe("'=SUM(A1:A9)");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-2")).toBe("'-2");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell("\tx")).toBe("'\tx");
    expect(csvCell("\rx")).toBe("\"'\rx\"");
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell(" padded")).toBe('" padded"');
    expect(csvCell(null)).toBe("");
    // Numbers are numbers, not formulas: a negative stays as it is.
    expect(csvCell(-3)).toBe("-3");
    expect(csvLine(["a", 1, true])).toBe("a,1,true\r\n");
    expect(CSV_BOM).toBe("﻿");
  });

  it("hours, percentages and filenames", () => {
    expect(csvHours(90)).toBe("1.50");
    expect(csvHours(1)).toBe("0.02");
    expect(csvPercent(0.9345)).toBe("93.5");
    expect(csvPercent(null)).toBe("");
    expect(fileSlug("Product & Design · includes Design")).toBe("product-design");
    expect(fileSlug("···")).toBe("time");
    expect(reportFileName("Product & Design · includes Design", "2026-10-01", "2026-10-31")).toBe(
      "eagles-time-product-design-2026-10-01-to-2026-10-31.csv",
    );
    expect(teamWeekFileName("Product & Design · includes Design", "2026-11-09")).toBe("eagles-team-week-product-design-2026-11-09.csv");
  });

  it("columns follow the grouping and the week", () => {
    expect(summaryColumns("client")[0]).toBe("Client");
    expect(summaryColumns("person")).toHaveLength(9);
    expect(teamWeekColumns(daysBetween("2026-11-09", "2026-11-15")).slice(6, 8)).toEqual(["Mon 2026-11-09 (h)", "Tue 2026-11-10 (h)"]);
  });
});
