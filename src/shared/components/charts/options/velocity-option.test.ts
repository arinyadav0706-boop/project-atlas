import { describe, expect, it } from "vitest";
import {
  velocityBarFill,
  velocityOption,
  velocityLine,
  velocitySummary,
  type VelocitySprint,
} from "./velocity-option";
import { FALLBACK_CHART_THEME, fade } from "../chart-theme";

// The option object IS the chart. Asserting on it is how the display rules in
// docs/05_UI/03_Data_Visualisation.md stay enforced now that ECharts owns the
// rendering — the same rules the in-house kit's geometry tests protected.

const theme = FALLBACK_CHART_THEME;
const sprints: VelocitySprint[] = [
  { name: "VWP Sprint 1", points: 34, issues: 12 },
  { name: "VWP Sprint 2", points: 21, issues: 9 },
  { name: "VWP Sprint 3", points: 0, issues: 0 },
];

// ECharts option fields are loosely typed unions; these narrow for assertions.
/* eslint-disable @typescript-eslint/no-explicit-any */
const asAny = (v: unknown) => v as any;

describe("velocityOption — axis rules", () => {
  it("pins the value axis to zero so a flat series cannot look full (rule 1)", () => {
    const option = asAny(velocityOption(sprints, theme));
    expect(option.yAxis.min).toBe(0);
  });

  it("keeps the same zero baseline for a low series as for a high one", () => {
    const low = asAny(velocityOption([{ name: "S1", points: 5, issues: 1 }], theme));
    const high = asAny(velocityOption([{ name: "S1", points: 500, issues: 1 }], theme));
    expect(low.yAxis.min).toBe(0);
    expect(high.yAxis.min).toBe(0);
  });

  it("draws gridlines rather than leaving bars floating (rule 2)", () => {
    const option = asAny(velocityOption(sprints, theme));
    // A step lighter than the baseline, as Stitch 16 draws them.
    expect(option.yAxis.splitLine.lineStyle.color).toBe(fade(theme.border, 0.6));
  });
});

const values = (data: { value: number }[]) => data.map((d) => d.value);

describe("velocityOption — the data itself", () => {
  it("plots one bar per sprint, in the order given", () => {
    const option = asAny(velocityOption(sprints, theme));
    expect(values(option.series[0].data)).toEqual([34, 21, 0]);
    expect(option.xAxis.data).toEqual(sprints.map((s) => s.name));
  });

  it("shows a value label on every bar, so nothing is tooltip-only (rule 3)", () => {
    const option = asAny(velocityOption(sprints, theme));
    expect(option.series[0].label.show).toBe(true);
  });

  it("tags the latest sprint and names it in bold (Stitch 16)", () => {
    const option = asAny(velocityOption(sprints, theme));
    expect(option.series[0].label.formatter({ dataIndex: 2, value: 0 })).toContain("{tag|Latest}");
    expect(option.series[0].label.formatter({ dataIndex: 0, value: 34 })).toBe("34");
    expect(option.xAxis.axisLabel.formatter("VWP Sprint 3", 2)).toBe("{latest|VWP Sprint 3}");
    expect(option.xAxis.axisLabel.formatter("VWP Sprint 1", 0)).toBe("VWP Sprint 1");
  });

  it("keeps issue counts in reach: the tooltip states them", () => {
    const option = asAny(velocityOption(sprints, theme));
    expect(option.tooltip.formatter([{ dataIndex: 0 }])).toBe("VWP Sprint 1 · 34 pts · 12 issues");
  });

  it("labels a genuine zero sprint as 0 rather than hiding it", () => {
    const option = asAny(velocityOption(sprints, theme));
    expect(option.series[0].data[2].value).toBe(0);
    expect(option.series[0].label.formatter({ dataIndex: 1, value: 0 })).toBe("0");
  });
});

describe("velocityOption — the average line (rule: velocity shows a trend)", () => {
  it("adds a dashed average line at the mean", () => {
    const option = asAny(velocityOption(sprints, theme));
    const markLine = option.series[0].markLine;
    expect(markLine).toBeDefined();
    // (34 + 21 + 0) / 3
    expect(markLine.data[0].yAxis).toBeCloseTo(18.333, 3);
    expect(markLine.lineStyle.type).toBe("dashed");
    expect(markLine.label.formatter).toBe("avg 18 pts");
  });

  it("omits the line when every sprint scored zero — an average of 0 is noise", () => {
    const option = asAny(
      velocityOption([{ name: "S1", points: 0, issues: 0 }], theme),
    );
    expect(option.series[0].markLine).toBeUndefined();
  });
});

describe("velocityOption — theming (no hex anywhere)", () => {
  it("takes every colour from the supplied theme", () => {
    const custom = { ...theme, accent: "hsl(1 2% 3%)", border: "hsl(4 5% 6%)" };
    const option = asAny(velocityOption(sprints, custom));
    expect(option.series[0].itemStyle.color({ dataIndex: 2 }).colorStops[0].color).toBe("hsl(1 2% 3%)");
    expect(option.yAxis.splitLine.lineStyle.color).toBe("hsl(4 5% 6%)");
  });

  it("serialises with no hard-coded hex colour", () => {
    const json = JSON.stringify(velocityOption(sprints, theme));
    expect(json).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
});

// Regression: with no explicit emphasis, ECharts derives the hover fill by
// lifting the base colour — and produces *no fill* when that colour will not
// parse, so the hovered bar vanished. See chart-theme.test.ts for the root
// cause; this asserts the belt-and-braces half of the fix.
describe("velocityOption — hover can never blank a bar", () => {
  // Each bar carries its own hover fill: ECharts resolves a colour callback for
  // the resting style only, never inside `emphasis` (UX-33).
  const hover = (option: ReturnType<typeof asAny>, i: number) => option.series[0].data[i].emphasis.itemStyle.color;

  it("states the emphasis fill explicitly instead of letting ECharts derive it", () => {
    const option = asAny(velocityOption(sprints, theme));
    expect(hover(option, 2)).toEqual(velocityBarFill(theme, true));
  });

  it("keeps the emphasis fill identical to the resting fill, as a value not a callback", () => {
    const option = asAny(velocityOption(sprints, theme));
    expect(option.series[0].emphasis.itemStyle.color).toBeUndefined();
    sprints.forEach((_, i) => {
      expect(typeof hover(option, i)).not.toBe("function");
      expect(hover(option, i)).toEqual(option.series[0].itemStyle.color({ dataIndex: i }));
    });
    expect(hover(option, 0)).toEqual(velocityBarFill(theme, false));
  });

  it("follows a custom theme into emphasis too", () => {
    const custom = { ...theme, accent: "hsl(9, 8%, 7%)" };
    const option = asAny(velocityOption(sprints, custom));
    expect(hover(option, 2).colorStops[0].color).toBe("hsl(9, 8%, 7%)");
  });
});


describe("velocityOption — the average label is readable", () => {
  it("sits on a filled violet pill rather than bare over the plot area", () => {
    const label = asAny(velocityOption(sprints, theme)).series[0].markLine.label;
    expect(label.backgroundColor).toBe(theme.review);
    expect(label.color).toBe(theme.surface);
    // Whole points, matching the KPI tile.
    expect(label.formatter).toBe("avg 18 pts");
  });

  // Regression: lineStyle.opacity on a markLine applies to the whole element,
  // label included. At 0.45 the callout rendered half-faded and unreadable.
  it("sets no opacity on the markLine, which would fade the label with it", () => {
    const markLine = asAny(velocityOption(sprints, theme)).series[0].markLine;
    expect(markLine.lineStyle.opacity).toBeUndefined();
  });

  it("places the callout outside the plot so it cannot cover a bar's value", () => {
    const option = asAny(velocityOption(sprints, theme));
    expect(option.series[0].markLine.label.position).toBe("end");
    expect(option.grid.right).toBeGreaterThan(60);
  });

  it("gives the gutter back when there is no average line to place", () => {
    const zeros = sprints.map((s) => ({ ...s, points: 0 }));
    expect(asAny(velocityOption(zeros, theme)).grid.right).toBeLessThan(20);
  });

  it("backs bar value labels so the dashed line cannot strike through one", () => {
    const label = asAny(velocityOption(sprints, theme)).series[0].label;
    expect(label.backgroundColor).toBe(theme.surface);
  });

  it("still omits the line entirely when the average is zero (rule 4)", () => {
    const zeros = sprints.map((s) => ({ ...s, points: 0 }));
    expect(asAny(velocityOption(zeros, theme)).series[0].markLine).toBeUndefined();
  });
});

describe("velocitySummary — the accessible text", () => {
  it("states every sprint, its points and its issue count", () => {
    const summary = velocitySummary(sprints);
    expect(summary).toContain("VWP Sprint 1 34 points from 12 issues");
    expect(summary).toContain("Average 18.3 points");
  });

  it("handles a single sprint without saying 'sprints'", () => {
    expect(velocitySummary([{ name: "S1", points: 5, issues: 2 }])).toContain("1 sprint:");
  });

  it("compact (phone) angles the sprint names and drops the average gutter and callout", () => {
    const sprints = [
      { name: "VWP Sprint 1", points: 260, issues: 9 },
      { name: "VWP Sprint 2", points: 220, issues: 8 },
    ];
    const wide = asAny(velocityOption(sprints, theme));
    const compact = asAny(velocityOption(sprints, theme, { compact: true }));
    expect(wide.xAxis.axisLabel.rotate).toBe(0);
    expect(compact.xAxis.axisLabel.rotate).toBe(35);
    expect(compact.xAxis.axisLabel.interval).toBe(0);
    expect(compact.grid.right).toBe(12);
    expect(wide.grid.right).toBeGreaterThan(12);
    expect(compact.series[0].markLine.label.show).toBe(false);
    expect(compact.series[0].markLine.data).toEqual(wide.series[0].markLine.data);
  });
});

describe("velocityOption — committed vs completed (ADR-0091)", () => {
  const tracked: VelocitySprint[] = [
    { name: "S0", points: 5, issues: 1, committed: null, carriedOver: null },
    { name: "S1", points: 3, issues: 1, committed: 13, carriedOver: 10 },
  ];

  it("draws committed as a ghost bar behind each completed bar", () => {
    const option = asAny(velocityOption(tracked, theme));
    expect(option.series[1].name).toBe("Committed");
    expect(option.series[1].data).toEqual([null, 13]);
    expect(option.series[1].barGap).toBe("-100%");
    expect(option.series[1].z).toBeLessThan(option.series[0].z ?? 2);
  });

  it("draws no committed series when no sprint recorded scope", () => {
    expect(asAny(velocityOption(sprints, theme)).series).toHaveLength(1);
  });

  it("states committed, completed and carry-over in the tooltip and the summary", () => {
    expect(velocityLine(tracked[1]!)).toBe("S1 · 3 of 13 pts committed · 10 carried over · 1 issue");
    expect(velocityLine(tracked[0]!)).toBe("S0 · 5 pts · 1 issue");
    expect(velocitySummary(tracked)).toContain("S1 3 of 13 committed points from 1 issues, 10 carried over");
  });
});
