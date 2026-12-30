// Pure ECharts option builder for the status breakdown donut (ADR-0036 rule 3).
import type { EChartsOption, PieSeriesOption } from "../echarts-core";
import { toneColor, type ChartTheme, type ChartTone } from "../chart-theme";
import { percentOf } from "../geometry";

export interface StatusSegment {
  status: string;
  label: string;
  count: number;
  tone: ChartTone;
}

// Stitch 16: a thick ring with rounded segment ends and small gaps. The total
// sits in the hole and the legend (counts and percentages) beside it as HTML,
// so both are plain text from the first frame (rule 3) — the ring is drawing.
export function statusDonutOption(
  segments: StatusSegment[],
  total: number,
  theme: ChartTheme,
): EChartsOption {
  // Zero-count statuses stay in the legend (so the workflow is complete) but
  // are dropped from the ring, where they would render nothing.
  const drawn = segments.filter((s) => s.count > 0);

  return {
    animationDuration: 700,
    animationEasing: "cubicOut",
    tooltip: {
      trigger: "item",
      backgroundColor: theme.foreground,
      borderWidth: 0,
      padding: [6, 10],
      textStyle: { color: theme.surface, fontSize: 11, fontWeight: 500 },
      formatter: (params: unknown) => {
        const p = params as { name?: string; value?: number };
        return `${p.name} · ${p.value} · ${percentOf(p.value ?? 0, total)}%`;
      },
    },
    series: [
      {
        type: "pie",
        // Donut, not pie: the hole carries the total.
        radius: ["56%", "93%"],
        center: ["50%", "50%"],
        // One segment alone is a full ring; a gap would read as a missing slice.
        padAngle: drawn.length > 1 ? 2 : 0,
        itemStyle: { borderRadius: 6 },
        label: { show: false },
        labelLine: { show: false },
        // Grow slightly on hover instead of recolouring. Each segment restates
        // its own fill so emphasis never falls back to ECharts' derived colour,
        // which yields nothing at all when the base colour will not parse.
        emphasis: { scale: true, scaleSize: 4 },
        data: drawn.map((s) => {
          const color = toneColor(theme, s.tone);
          return {
            name: s.label,
            value: s.count,
            itemStyle: { color },
            emphasis: { itemStyle: { color } },
          };
        }),
      },
    ] satisfies PieSeriesOption[],
  };
}

export function statusDonutSummary(segments: StatusSegment[], total: number): string {
  return (
    `Donut chart of ${total} issues by status: ` +
    segments
      .map((s) => `${s.label} ${s.count} (${percentOf(s.count, total)}%)`)
      .join(", ")
  );
}
