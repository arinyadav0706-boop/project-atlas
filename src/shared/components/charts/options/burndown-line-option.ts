// Sprint burndown: remaining work against an ideal reference line (ADR-0037).
// The kit's first `line` chart, built to §5 of the visualisation doc — an
// ideal/actual pair, dots on every data point, a today marker, and a real
// zero-based axis. Pure and unit-tested.
import type { EChartsOption } from "../echarts-core";
import { fade, toneColor, type ChartTheme } from "../chart-theme";

export type BurndownAxisUnit = "points" | "issues" | "hours";

export interface BurndownDatum {
  /** UTC day, YYYY-MM-DD. */
  day: string;
  /** Null after today: the line stops, the ideal runs on (ADR-0066). */
  remaining: number | null;
  ideal: number;
}

/** Days with a reading: today and before. */
export function drawnDays(data: BurndownDatum[]): (BurndownDatum & { remaining: number })[] {
  return data.filter((d): d is BurndownDatum & { remaining: number } => d.remaining !== null);
}

const SHORT_MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

/** "2026-08-03" → "Aug 3". Parsed as UTC so the label never shifts a day. */
export function burndownDayLabel(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  return `${SHORT_MONTHS[m - 1]} ${d}`;
}

/** Axis and tooltip formatting per unit. Hours arrive as minutes. */
export function formatBurndownValue(value: number, unit: BurndownAxisUnit): string {
  if (unit === "hours") {
    const hours = value / 60;
    return `${Number.isInteger(hours) ? hours : hours.toFixed(1)}h`;
  }
  if (unit === "points") return `${Math.round(value * 10) / 10} pts`;
  return `${value}`;
}

export function burndownUnitLabel(unit: BurndownAxisUnit): string {
  if (unit === "hours") return "Remaining hours";
  if (unit === "points") return "Remaining story points";
  return "Remaining issues";
}

export function burndownSummary(all: BurndownDatum[], unit: BurndownAxisUnit): string {
  const data = drawnDays(all);
  if (data.length === 0) return "No days to plot.";
  const first = data[0]!;
  const last = data[data.length - 1]!;
  const done = first.remaining - last.remaining;
  return (
    `${burndownUnitLabel(unit)} from ${formatBurndownValue(first.remaining, unit)} on ` +
    `${burndownDayLabel(first.day)} to ${formatBurndownValue(last.remaining, unit)} on ` +
    `${burndownDayLabel(last.day)}; ${formatBurndownValue(Math.max(done, 0), unit)} burned down ` +
    `across ${data.length} ${data.length === 1 ? "day" : "days"}.`
  );
}

/** "20 pts left", "7 issues left", "12h left" — the today marker's words. */
export function burndownRemainingLabel(value: number, unit: BurndownAxisUnit): string {
  if (unit === "issues") return `${value} ${value === 1 ? "issue" : "issues"}`;
  return formatBurndownValue(value, unit);
}

/** The ideal is a reference, so it reads rounded: "ideal 31", not "ideal 30.6 pts". */
function idealLabel(value: number, unit: BurndownAxisUnit): string {
  return unit === "hours" ? formatBurndownValue(value, unit) : String(Math.round(value));
}

// Stitch 16: a gradient area under Remaining, a dashed ideal to the sprint's
// end, a "Today · 20 pts left" marker, and a dark one-line tooltip. The line
// carries no per-day dots; hovering a day shows its point and its numbers.
export function burndownLineOption(
  data: BurndownDatum[],
  unit: BurndownAxisUnit,
  theme: ChartTheme,
  todayIso?: string,
): EChartsOption {
  const accent = toneColor(theme, "accent");
  // The ideal is a reference, not a second dataset competing for attention.
  const idealColor = theme.neutral;
  const todayIndex = todayIso ? data.findIndex((d) => d.day === todayIso) : -1;
  const today = todayIndex >= 0 ? data[todayIndex] : undefined;

  return {
    animationDuration: 700,
    animationEasing: "cubicOut",
    grid: { left: 4, right: 16, top: 34, bottom: 2, containLabel: true },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: data.map((d) => burndownDayLabel(d.day)),
      axisLabel: {
        color: theme.muted,
        fontSize: 11,
        // A 4-week sprint is 28 labels; let ECharts thin them rather than
        // overlap, but never drop the first one.
        showMinLabel: true,
        formatter: (value: string, index: number) =>
          index === todayIndex ? `{today|${value}}` : value,
        rich: { today: { color: theme.foreground, fontWeight: 600, fontSize: 11 } },
      },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    yAxis: {
      type: "value",
      // Zero-baseline, never truncated to exaggerate the drop (§4 rule 1).
      min: 0,
      axisLabel: {
        color: theme.muted,
        fontSize: 11,
        formatter: (value: number) =>
          unit === "hours" ? formatBurndownValue(value, unit) : String(value),
      },
      // Stitch draws gridlines a step lighter (#F1F3F5) than the baseline.
      splitLine: { lineStyle: { color: fade(theme.border, 0.6) } },
    },
    tooltip: {
      trigger: "axis",
      backgroundColor: theme.foreground,
      borderWidth: 0,
      padding: [6, 10],
      textStyle: { color: theme.surface, fontSize: 11, fontWeight: 500 },
      axisPointer: { type: "line", lineStyle: { color: theme.muted, type: "dashed" } },
      formatter: (params: unknown) => {
        const rows = params as { dataIndex?: number }[];
        const d = data[rows?.[0]?.dataIndex ?? -1];
        if (!d) return "";
        const day = burndownDayLabel(d.day);
        const ideal = `ideal ${idealLabel(d.ideal, unit)}`;
        return d.remaining === null
          ? `${day} · ${ideal}`
          : `${day} · ${burndownRemainingLabel(d.remaining, unit)} remaining · ${ideal}`;
      },
    },
    series: [
      {
        name: "Ideal",
        type: "line",
        data: data.map((d) => d.ideal),
        symbol: "none",
        lineStyle: { color: idealColor, type: "dashed", width: 1.5 },
        itemStyle: { color: idealColor },
        emphasis: { disabled: true },
        // Behind the real line: the reference must never obscure the fact.
        z: 1,
      },
      {
        name: "Remaining",
        type: "line",
        // Null after today, so the line stops there (ADR-0066).
        data: data.map((d, i) =>
          i === todayIndex && d.remaining !== null
            ? {
                value: d.remaining,
                symbol: "circle",
                symbolSize: 9,
                itemStyle: { color: theme.surface, borderColor: accent, borderWidth: 2.5 },
              }
            : d.remaining,
        ),
        smooth: 0.3,
        // Monotone along x: smoothing must never bulge above a real reading.
        smoothMonotone: "x",
        symbol: "circle",
        symbolSize: 8,
        showSymbol: false,
        lineStyle: { color: accent, width: 2.5 },
        // Explicit, so hover cannot render the marker unfilled (ADR-0036 rule 6).
        itemStyle: { color: theme.surface, borderColor: accent, borderWidth: 2 },
        emphasis: { itemStyle: { color: theme.surface, borderColor: accent, borderWidth: 2 } },
        areaStyle: {
          color: {
            type: "linear",
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: fade(accent, 0.4) },
              { offset: 1, color: fade(accent, 0) },
            ],
          },
        },
        z: 2,
        markLine:
          today && today.remaining !== null
            ? {
                silent: true,
                symbol: "none",
                // Stitch's Today marker is the soft ink (#2E3440), not black.
                lineStyle: { color: fade(theme.foreground, 0.85), type: "dashed", width: 1.5 },
                label: {
                  show: true,
                  formatter: `Today · ${burndownRemainingLabel(today.remaining, unit)} left`,
                  position: "end",
                  color: theme.surface,
                  backgroundColor: fade(theme.foreground, 0.85),
                  borderRadius: 999,
                  padding: [3, 9],
                  fontSize: 11,
                  fontWeight: 500,
                  // ECharts rotates a vertical markLine's label to run along
                  // the line, which reads as sideways text.
                  rotate: 0,
                },
                data: [{ xAxis: todayIndex }],
              }
            : undefined,
      },
    ],
  };
}
