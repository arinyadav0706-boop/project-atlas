// Cycle-time trend: the median and the 85th percentile of the issues finished
// each week (12_Metrics §5, ADR-0092). Lines by 05_UI/03 §5: dots on every
// reading, a zero-based axis, and a gap, never a zero, for a week with
// nothing measured. The legend is DOM, on the card. Pure and tested.
import type { EChartsOption } from "../echarts-core";
import { CONTAIN_AXIS_LABELS } from "../grid-bounds";
import { fade, type ChartTheme } from "../chart-theme";

export interface CycleTrendWeek {
  /** "Dec 7": the week's Monday. */
  label: string;
  medianDays: number | null;
  p85Days: number | null;
  sampleSize: number;
  partial: boolean;
}

export function formatDays(value: number): string {
  return `${value} ${value === 1 ? "day" : "days"}`;
}

/** Above this many weeks the point labels collide; the table carries them. */
export const CYCLE_LABELS_UP_TO = 12;

export function cycleTrendOption(weeks: CycleTrendWeek[], theme: ChartTheme): EChartsOption {
  const labelled = weeks.length <= CYCLE_LABELS_UP_TO;
  const line = (name: string, color: string, values: (number | null)[], dashed: boolean, position: "top" | "bottom") => ({
    type: "line" as const,
    name,
    data: values,
    // A week with nothing measured is a gap: joining across it would draw a
    // trend through weeks that have no reading.
    connectNulls: false,
    symbol: "circle",
    symbolSize: 7,
    lineStyle: { color, width: 2, type: dashed ? ("dashed" as const) : ("solid" as const) },
    itemStyle: { color, borderColor: theme.surface, borderWidth: 1.5 },
    emphasis: { focus: "series" as const },
    label: {
      show: labelled,
      position,
      color: fade(theme.foreground, 0.8),
      fontSize: 10,
      fontWeight: 600,
      formatter: (p: { value: unknown }) => (typeof p.value === "number" ? String(p.value) : ""),
    },
  });

  return {
    animationDuration: 500,
    animationEasing: "cubicOut",
    grid: { left: 4, right: 12, top: 24, bottom: 2, ...CONTAIN_AXIS_LABELS },
    xAxis: {
      type: "category",
      data: weeks.map((w) => w.label),
      boundaryGap: true,
      axisLabel: {
        color: theme.muted,
        fontSize: 11,
        interval: 0,
        rotate: weeks.length > 12 ? 40 : 0,
        formatter: (value: string, index: number) => (weeks[index]?.partial ? `${value}\n{soFar|so far}` : value),
        rich: { soFar: { color: theme.muted, fontSize: 10 } },
      },
      axisLine: { lineStyle: { color: theme.border } },
      axisTick: { show: false },
    },
    yAxis: {
      type: "value",
      min: 0,
      axisLabel: { color: theme.muted, fontSize: 11, formatter: "{value} d" },
      splitLine: { lineStyle: { color: fade(theme.border, 0.6) } },
    },
    tooltip: {
      trigger: "axis",
      backgroundColor: theme.foreground,
      borderWidth: 0,
      padding: [6, 10],
      textStyle: { color: theme.surface, fontSize: 11, fontWeight: 500 },
      formatter: (params: unknown) => {
        const rows = Array.isArray(params) ? params : [params];
        const week = weeks[(rows[0] as { dataIndex?: number } | undefined)?.dataIndex ?? -1];
        if (!week) return "";
        if (week.medianDays === null) return `Week of ${week.label} · nothing measured`;
        return (
          `Week of ${week.label} · median ${formatDays(week.medianDays)} · ` +
          `85% within ${formatDays(week.p85Days ?? week.medianDays)} · ${week.sampleSize} measured`
        );
      },
    },
    series: [
      line("Median", theme.accent, weeks.map((w) => w.medianDays), false, "bottom"),
      line("85th percentile", theme.review, weeks.map((w) => w.p85Days), true, "top"),
    ],
  };
}

export function cycleTrendSummary(weeks: CycleTrendWeek[]): string {
  return (
    `Line chart of cycle time per week across ${weeks.length} ${weeks.length === 1 ? "week" : "weeks"}: ` +
    weeks
      .map((w) =>
        w.medianDays === null
          ? `week of ${w.label} nothing measured`
          : `week of ${w.label} median ${formatDays(w.medianDays)}, 85th percentile ${formatDays(w.p85Days ?? w.medianDays)}, ${w.sampleSize} measured`,
      )
      .join("; ") +
    "."
  );
}
