// The ONLY module in EAGLES allowed to import from `echarts` (ADR-0036 rule 1),
// enforced by an ESLint no-restricted-imports rule — exactly as Prisma is
// confined to *.repository.ts.
//
// Why it matters: `import * as echarts from "echarts"` pulls the entire library
// (every chart type, every component, the whole map/GL surface) into the client
// bundle — roughly a megabyte. Registering only what we use keeps tree-shaking
// effective. Adding a new chart type means adding it HERE, deliberately.
import * as echarts from "echarts/core";
import { BarChart, LineChart, PieChart } from "echarts/charts";
import {
  GridComponent,
  TooltipComponent,
  MarkLineComponent,
  AriaComponent,
  TitleComponent,
} from "echarts/components";
import { LabelLayout } from "echarts/features";
import { CanvasRenderer } from "echarts/renderers";

echarts.use([
  // Only what a chart draws today: velocity/capacity (bar), burndown (line),
  // status and ring donuts (pie). Legends are DOM, not ECharts. The ADR-0035
  // heat grid adds HeatmapChart and VisualMapComponent when it is built;
  // registering them early cost every chart page their weight (PERF-16).
  BarChart,
  LineChart,
  PieChart,
  // Components.
  GridComponent,
  TooltipComponent,
  MarkLineComponent, // the dashed average line on velocity
  // Both donuts put their headline figure in the hole via `title`. Without
  // this, ECharts logs "Component title is used but not imported" to the
  // console and silently draws an empty ring — which is exactly what the
  // status donut on Reports has been doing.
  TitleComponent,
  AriaComponent, // canvas has no DOM; this is what a screen reader gets
  LabelLayout,
  CanvasRenderer,
]);

export { echarts };
export type { EChartsOption } from "echarts";
// Per-series types, so a builder can pin each series to its own type rather than
// the union of every series ECharts knows. Against the union, `itemStyle`,
// `label` and `emphasis` resolve to custom series' deprecated copies and
// `@typescript-eslint/no-deprecated` flags them (UPG-11).
export type { BarSeriesOption, GridComponentOption, LineSeriesOption, PieSeriesOption } from "echarts";

// ECharts' own colour parser. Exported so `chart-theme.ts` can be tested
// against the exact code path ECharts uses internally rather than a
// re-implementation of it — see the note on `normalizeColor`.
export const echartsColor = echarts.color;
