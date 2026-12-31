// Throughput: issues finished per week (12_Metrics §13, ADR-0092). Bars by
// 05_UI/03 §5: a zero baseline, gridlines, a value on every bar (a genuine
// zero reads "0"), and a dashed average. The week still running is drawn
// lighter and labelled "so far", and never sets the average. Pure and tested.
import type { BarSeriesOption, EChartsOption } from "../echarts-core";
import { CONTAIN_AXIS_LABELS } from "../grid-bounds";
import { fade, type ChartTheme } from "../chart-theme";
import { velocityBarFill } from "./velocity-option";

export interface ThroughputWeek {
  /** "Dec 7": the week's Monday. */
  label: string;
  completed: number;
  /** The current week, still filling up. */
  partial: boolean;
}

// Room on the right for the average callout, outside the plot, as velocity
// does it: inside, it landed on a bar's value.
const AVERAGE_GUTTER = 84;

/** Mean of the whole weeks, or null when there are none. */
export function throughputAverage(weeks: ThroughputWeek[]): number | null {
  const whole = weeks.filter((w) => !w.partial);
  if (whole.length === 0) return null;
  return whole.reduce((sum, w) => sum + w.completed, 0) / whole.length;
}

/** "12.5/wk", "12/wk". */
export function formatPerWeek(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return `${rounded}/wk`;
}

/**
 * `compact` is for narrow cards: labels angle and the average callout gives
 * its gutter back (the card states the average in text). More than 12 weeks
 * angle too, or 26 Mondays run into each other.
 */
export function throughputOption(
  weeks: ThroughputWeek[],
  theme: ChartTheme,
  { compact = false }: { compact?: boolean } = {},
): EChartsOption {
  const average = throughputAverage(weeks);
  const showsAverage = average !== null && average > 0;
  const crowded = compact || weeks.length > 12;
  // The latest whole week is the full colour; the running one recedes.
  const latestWhole = weeks.findLastIndex((w) => !w.partial);
  const fill = (params: { dataIndex: number }) => {
    const week = weeks[params.dataIndex];
    return week?.partial
      ? fade(theme.accent, 0.28)
      : velocityBarFill(theme, params.dataIndex === latestWhole);
  };

  return {
    animationDuration: 500,
    animationEasing: "cubicOut",
    grid: {
      left: 4,
      right: showsAverage && !compact ? AVERAGE_GUTTER : 12,
      top: 28,
      bottom: 2,
      ...CONTAIN_AXIS_LABELS,
    },
    xAxis: {
      type: "category",
      data: weeks.map((w) => w.label),
      axisLabel: {
        color: theme.muted,
        fontSize: 11,
        // Every week keeps its label; ECharts would silently drop alternates.
        interval: 0,
        rotate: crowded ? 40 : 0,
        formatter: (value: string, index: number) => (weeks[index]?.partial ? `${value}\n{soFar|so far}` : value),
        rich: { soFar: { color: theme.muted, fontSize: 10 } },
      },
      axisLine: { lineStyle: { color: theme.border } },
      axisTick: { show: false },
    },
    yAxis: {
      type: "value",
      // Zero always, so a quiet quarter can't look as busy as a full one.
      min: 0,
      minInterval: 1,
      axisLabel: { color: theme.muted, fontSize: 11 },
      splitLine: { lineStyle: { color: fade(theme.border, 0.6) } },
    },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow", shadowStyle: { color: fade(theme.accent, 0.06) } },
      backgroundColor: theme.foreground,
      borderWidth: 0,
      padding: [6, 10],
      textStyle: { color: theme.surface, fontSize: 11, fontWeight: 500 },
      formatter: (params: unknown) => {
        const rows = Array.isArray(params) ? params : [params];
        const week = weeks[(rows[0] as { dataIndex?: number } | undefined)?.dataIndex ?? -1];
        if (!week) return "";
        const noun = week.completed === 1 ? "issue" : "issues";
        return `Week of ${week.label} · ${week.completed} ${noun} finished${week.partial ? " so far" : ""}`;
      },
    },
    series: [
      {
        type: "bar",
        name: "Issues finished",
        // Each bar states its hover fill, so a bar can never vanish on hover and
        // ECharts gets a colour, not a callback (see velocity-option, UX-33).
        data: weeks.map((w, dataIndex) => ({
          value: w.completed,
          emphasis: { itemStyle: { color: fill({ dataIndex }) } },
        })),
        itemStyle: { color: fill, borderRadius: [6, 6, 0, 0] },
        emphasis: { itemStyle: { shadowBlur: 10, shadowColor: fade(theme.accent, 0.35) } },
        barMaxWidth: 36,
        label: {
          show: true,
          position: "top",
          color: fade(theme.foreground, 0.85),
          fontSize: crowded ? 10 : 12,
          fontWeight: 600,
          backgroundColor: theme.surface,
          padding: [1, 3],
          borderRadius: 3,
        },
        ...(showsAverage
          ? {
              markLine: {
                silent: true,
                symbol: "none",
                // Behind the bars and their values.
                z: 1,
                lineStyle: { color: theme.review, type: "dashed", width: 1.5 },
                label: {
                  show: !compact,
                  formatter: `avg ${formatPerWeek(average!)}`,
                  color: theme.surface,
                  fontSize: 11,
                  fontWeight: 600,
                  position: "end",
                  backgroundColor: theme.review,
                  borderRadius: 999,
                  padding: [3, 8],
                },
                data: [{ yAxis: average }],
              },
            }
          : {}),
      },
    ] satisfies BarSeriesOption[],
  };
}

/** Screen-reader text; the canvas exposes nothing on its own. */
export function throughputSummary(weeks: ThroughputWeek[]): string {
  const average = throughputAverage(weeks);
  return (
    `Bar chart of issues finished per week across ${weeks.length} ${weeks.length === 1 ? "week" : "weeks"}: ` +
    weeks.map((w) => `week of ${w.label} ${w.completed}${w.partial ? " so far" : ""}`).join(", ") +
    (average !== null ? `. Average ${formatPerWeek(average)} over whole weeks.` : ".")
  );
}
