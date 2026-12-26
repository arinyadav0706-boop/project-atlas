import { describe, expect, it } from "vitest";
import { cycleTrendOption, cycleTrendSummary, type CycleTrendWeek } from "./cycle-trend-option";
import { FALLBACK_CHART_THEME } from "../chart-theme";

const theme = FALLBACK_CHART_THEME;
const weeks: CycleTrendWeek[] = [
  { label: "Dec 7", medianDays: 3, p85Days: 8.5, sampleSize: 12, partial: false },
  { label: "Dec 14", medianDays: null, p85Days: null, sampleSize: 0, partial: false },
  { label: "Dec 21", medianDays: 1, p85Days: 2, sampleSize: 2, partial: true },
];

/* eslint-disable @typescript-eslint/no-explicit-any */
const asAny = (v: unknown) => v as any;

describe("cycleTrendOption", () => {
  it("draws the median and the 85th percentile, the second dashed", () => {
    const option = asAny(cycleTrendOption(weeks, theme));
    expect(option.series.map((s: { name: string }) => s.name)).toEqual(["Median", "85th percentile"]);
    expect(option.series[0].data).toEqual([3, null, 1]);
    expect(option.series[1].data).toEqual([8.5, null, 2]);
    expect(option.series[1].lineStyle.type).toBe("dashed");
  });

  it("leaves a gap, never a zero, for a week with nothing measured (rule 6)", () => {
    const option = asAny(cycleTrendOption(weeks, theme));
    expect(option.series[0].connectNulls).toBe(false);
    expect(option.series[0].label.formatter({ value: null })).toBe("");
  });

  it("starts the axis at zero, in days", () => {
    const option = asAny(cycleTrendOption(weeks, theme));
    expect(option.yAxis.min).toBe(0);
    expect(option.yAxis.axisLabel.formatter).toBe("{value} d");
  });

  it("labels points up to 12 weeks; beyond, the table carries the values", () => {
    expect(asAny(cycleTrendOption(weeks, theme)).series[0].label.show).toBe(true);
    const many = Array.from({ length: 26 }, (_, i) => ({ ...weeks[0]!, label: `W${i}` }));
    expect(asAny(cycleTrendOption(many, theme)).series[0].label.show).toBe(false);
  });

  it("tells a screen reader every week, the unmeasured ones included", () => {
    expect(cycleTrendSummary(weeks)).toContain("week of Dec 14 nothing measured");
    expect(cycleTrendSummary(weeks)).toContain("week of Dec 7 median 3 days, 85th percentile 8.5 days, 12 measured");
  });
});
