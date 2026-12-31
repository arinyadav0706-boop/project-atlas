import { describe, expect, it } from "vitest";
import { throughputAverage, throughputOption, throughputSummary, type ThroughputWeek } from "./throughput-option";
import { FALLBACK_CHART_THEME } from "../chart-theme";

// The option object IS the chart (see velocity-option.test.ts): asserting on it
// keeps 05_UI/03's bar rules enforced for throughput.

const theme = FALLBACK_CHART_THEME;
const weeks: ThroughputWeek[] = [
  { label: "Dec 7", completed: 10, partial: false },
  { label: "Dec 14", completed: 0, partial: false },
  { label: "Dec 21", completed: 3, partial: true },
];

/* eslint-disable @typescript-eslint/no-explicit-any */
const asAny = (v: unknown) => v as any;

describe("throughputOption", () => {
  it("pins the axis to zero and draws gridlines (rules 1, 2)", () => {
    const option = asAny(throughputOption(weeks, theme));
    expect(option.yAxis.min).toBe(0);
    expect(option.yAxis.minInterval).toBe(1);
    expect(option.yAxis.splitLine).toBeDefined();
  });

  it("plots one bar per week with a value on every bar, a zero included (rules 3, 6)", () => {
    const option = asAny(throughputOption(weeks, theme));
    expect(option.series[0].data.map((d: { value: number }) => d.value)).toEqual([10, 0, 3]);
    // UX-33: each bar's hover fill is a colour, the same as its resting fill.
    option.series[0].data.forEach((d: { emphasis: { itemStyle: { color: unknown } } }, i: number) => {
      expect(typeof d.emphasis.itemStyle.color).not.toBe("function");
      expect(d.emphasis.itemStyle.color).toEqual(option.series[0].itemStyle.color({ dataIndex: i }));
    });
    expect(option.series[0].emphasis.itemStyle.color).toBeUndefined();
    expect(option.series[0].label.show).toBe(true);
  });

  it("averages whole weeks only, as a dashed line", () => {
    expect(throughputAverage(weeks)).toBe(5);
    const line = asAny(throughputOption(weeks, theme)).series[0].markLine;
    expect(line.data).toEqual([{ yAxis: 5 }]);
    expect(line.lineStyle.type).toBe("dashed");
    expect(line.label.formatter).toBe("avg 5/wk");
  });

  it("has no average line before a whole week exists", () => {
    const option = asAny(throughputOption([{ label: "Dec 21", completed: 3, partial: true }], theme));
    expect(option.series[0].markLine).toBeUndefined();
  });

  it("labels the running week 'so far'", () => {
    const option = asAny(throughputOption(weeks, theme));
    expect(option.xAxis.axisLabel.formatter("Dec 21", 2)).toContain("so far");
    expect(option.xAxis.axisLabel.formatter("Dec 7", 0)).toBe("Dec 7");
  });

  it("angles the labels of more than 12 weeks so they don't collide", () => {
    const many = Array.from({ length: 26 }, (_, i) => ({ label: `W${i}`, completed: i, partial: i === 25 }));
    expect(asAny(throughputOption(many, theme)).xAxis.axisLabel.rotate).toBeGreaterThan(0);
    expect(asAny(throughputOption(weeks, theme)).xAxis.axisLabel.rotate).toBe(0);
  });

  it("summarises every week for a screen reader", () => {
    expect(throughputSummary(weeks)).toBe(
      "Bar chart of issues finished per week across 3 weeks: week of Dec 7 10, week of Dec 14 0, week of Dec 21 3 so far. Average 5/wk over whole weeks.",
    );
  });
});
