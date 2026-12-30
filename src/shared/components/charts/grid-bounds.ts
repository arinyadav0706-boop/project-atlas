import type { GridComponentOption } from "./echarts-core";

// Keeps the axis labels inside the grid box, as `grid.containLabel: true` did
// before ECharts 6 deprecated it. ECharts documents containLabel as this mode
// plus this contain; the clamps are 0 because containLabel never clamped,
// whereas outerBounds by default stops shrinking the grid at 25% of its size.
// With all four the grid is laid out by the same call as before. The one other
// difference is for an axis `name`, which ECharts 6 would now move clear of the
// labels; our charts name no axes (UPG-11).
export const CONTAIN_AXIS_LABELS = {
  outerBoundsMode: "same",
  outerBoundsContain: "axisLabel",
  outerBoundsClampWidth: 0,
  outerBoundsClampHeight: 0,
} as const satisfies GridComponentOption;
