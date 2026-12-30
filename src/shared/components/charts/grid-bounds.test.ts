import { describe, expect, it } from "vitest";
import type { EChartsOption } from "./echarts-core";
import { FALLBACK_CHART_THEME as theme } from "./chart-theme";
import { CONTAIN_AXIS_LABELS } from "./grid-bounds";
import { burndownLineOption } from "./options/burndown-line-option";
import { capacityBarsOption } from "./options/capacity-bars-option";
import { categoryBarsOption } from "./options/category-bars-option";
import { cycleTrendOption } from "./options/cycle-trend-option";
import { throughputOption } from "./options/throughput-option";
import { velocityOption } from "./options/velocity-option";
import { loggedByDayOption } from "@/features/timesheets/lib/logged-by-day-option";

// UPG-11 swapped the deprecated `grid.containLabel: true` for its outerBounds
// equivalent. Before and after rendered byte-identical SVG; these pin the keys
// so the layout can't drift back to a half-converted grid (clamps missing).
const builders: Record<string, () => EChartsOption> = {
  burndown: () => burndownLineOption([{ day: "2026-12-01", remaining: 5, ideal: 5, start: true }], "points", theme),
  capacity: () => capacityBarsOption([{ key: "a", label: "Ada", weeks: 1, tone: "accent", caption: "1 wk" }], [], theme),
  category: () => categoryBarsOption([{ key: "a", label: "Ada", value: 3 }], theme),
  cycleTrend: () => cycleTrendOption([{ label: "Dec 7", medianDays: 3, p85Days: 8, sampleSize: 4, partial: false }], theme),
  throughput: () => throughputOption([{ label: "Dec 7", completed: 4, partial: false }], theme),
  velocity: () => velocityOption([{ name: "Sprint 1", points: 8, issues: 3 }], theme),
  loggedByDay: () =>
    loggedByDayOption([{ date: "2026-12-01", billableMinutes: 60, nonBillableMinutes: 0, expectedMinutes: 480 }], "day", theme),
};

describe("cartesian charts keep their axis labels inside the grid", () => {
  for (const [name, build] of Object.entries(builders)) {
    it(name, () => {
      const grid = build().grid as Record<string, unknown>;
      expect(grid).toMatchObject(CONTAIN_AXIS_LABELS);
      expect(grid).not.toHaveProperty("containLabel");
    });
  }
});
