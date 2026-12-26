// The charting surface every feature imports from (ADR-0036).
//
// Nothing outside `echarts-core.ts` may import `echarts` directly — that rule
// is what keeps the bundle from silently absorbing the whole library, and it is
// enforced by ESLint (no-restricted-imports), exactly as Prisma is confined to
// repositories.
export { Chart, ChartEmpty } from "./chart";
export type { ChartCanvasProps } from "./chart-canvas";
export {
  resolveChartTheme,
  toneColor,
  fade,
  FALLBACK_CHART_THEME,
  type ChartTheme,
  type ChartTone,
} from "./chart-theme";
export { mean, percentOf, shortSeriesLabel } from "./geometry";

// Option builders — one per chart, pure and unit-tested.
export {
  velocityOption,
  velocitySummary,
  type VelocitySprint,
} from "./options/velocity-option";
export {
  statusDonutOption,
  statusDonutSummary,
  type StatusSegment,
} from "./options/status-donut-option";
export {
  ringDonutOption,
  ringDonutSummary,
  type RingCenter,
  type RingSegment,
} from "./options/ring-donut-option";
export {
  capacityBarsOption,
  capacityBarsSummary,
  capacityBarsHeight,
  type CapacityBar,
  type CapacityReference,
} from "./options/capacity-bars-option";
export {
  categoryBarsOption,
  categoryBarsSummary,
  categoryBarsHeight,
  type CategoryBar,
} from "./options/category-bars-option";
export {
  burndownLineOption,
  burndownSummary,
  burndownRemainingLabel,
  drawnDays,
  burndownDayLabel,
  burndownUnitLabel,
  formatBurndownValue,
  type BurndownAxisUnit,
  type BurndownDatum,
} from "./options/burndown-line-option";
export {
  sankeyLayout,
  type SankeyBox,
  type SankeyLink,
  type SankeyNode,
} from "./options/sankey-layout";
export {
  throughputOption,
  throughputSummary,
  throughputAverage,
  formatPerWeek,
  type ThroughputWeek,
} from "./options/throughput-option";
export {
  cycleTrendOption,
  cycleTrendSummary,
  formatDays,
  CYCLE_LABELS_UP_TO,
  type CycleTrendWeek,
} from "./options/cycle-trend-option";
