// Pure ECharts option builder for Velocity (ADR-0036 rule 3). No DOM, no
// React — so every display rule it enforces is unit-testable:
//   * zero-based axis (never scaled to the tallest bar)
//   * value labels on the bars, not only in a tooltip
//   * issue counts under the axis, readable on touch
//   * a dashed average line
import type { BarSeriesOption, EChartsOption } from "../echarts-core";
import { CONTAIN_AXIS_LABELS } from "../grid-bounds";
import { fade, type ChartTheme } from "../chart-theme";
import { mean } from "../geometry";

export interface VelocitySprint {
  id?: string;
  name: string;
  /** Completed. */
  points: number;
  issues: number;
  /** Committed at start and carried over at close; null when not recorded (ADR-0091). */
  committed?: number | null;
  carriedOver?: number | null;
}

// Room reserved on the right for the average callout, which sits OUTSIDE the
// plot area. Inside, it landed on top of a bar's value label (the Stitch 16
// "avg 54 pts" over Sprint 18's 48 — a known slip in the design).
const AVERAGE_GUTTER = 84;

/** Bar fill: a top-down gradient; earlier sprints recede, the latest is full. */
export function velocityBarFill(theme: ChartTheme, latest: boolean) {
  const top = latest ? theme.accent : fade(theme.accent, 0.72);
  const bottom = fade(theme.accent, latest ? 0.78 : 0.5);
  return {
    type: "linear" as const,
    x: 0,
    y: 0,
    x2: 0,
    y2: 1,
    colorStops: [
      { offset: 0, color: top },
      { offset: 1, color: bottom },
    ],
  };
}

// Stitch 16: gradient bars, value labels, the latest sprint in full colour and
// tagged "Latest", the average as a dashed violet line with a pill label.
/**
 * `compact` is for phone widths: sprint names are angled so they don't run
 * into each other, and the average callout gives its 84px gutter back to the
 * bars (the card states the average in text instead).
 */
export function velocityOption(
  sprints: VelocitySprint[],
  theme: ChartTheme,
  { compact = false }: { compact?: boolean } = {},
): EChartsOption {
  const average = mean(sprints.map((s) => s.points));
  const showsAverage = average !== null && average > 0;
  const last = sprints.length - 1;
  const fill = (params: { dataIndex: number }) => velocityBarFill(theme, params.dataIndex === last);
  const showsCommitted = sprints.some((s) => s.committed !== null && s.committed !== undefined);

  return {
    animationDuration: 500,
    animationEasing: "cubicOut",
    animationDelay: (index: number) => index * 40,
    grid: {
      left: 4,
      right: showsAverage && !compact ? AVERAGE_GUTTER : 12,
      top: 40,
      bottom: 2,
      ...CONTAIN_AXIS_LABELS,
    },
    xAxis: {
      type: "category",
      data: sprints.map((s) => s.name),
      axisLabel: {
        color: theme.muted,
        fontSize: 11,
        // Every sprint gets a label. ECharts hides alternate category labels
        // when it thinks they will not fit, which silently drops half the
        // x-axis — a bar with no name underneath is unreadable.
        interval: 0,
        rotate: compact ? 35 : 0,
        formatter: (value: string, index: number) =>
          index === last ? `{latest|${value}}` : value,
        rich: { latest: { color: theme.foreground, fontWeight: 600, fontSize: 11 } },
      },
      axisLine: { lineStyle: { color: theme.border } },
      axisTick: { show: false },
    },
    yAxis: {
      type: "value",
      // The axis always starts at zero, so a flat series of 5s can never look
      // like a flat series of 34s.
      min: 0,
      axisLabel: { color: theme.muted, fontSize: 11 },
      // Stitch draws gridlines a step lighter (#F1F3F5) than the baseline.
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
        const first = rows[0] as { dataIndex?: number } | undefined;
        const sprint = sprints[first?.dataIndex ?? -1];
        if (!sprint) return "";
        return velocityLine(sprint);
      },
    },
    series: [
      {
        type: "bar",
        name: "Story points",
        // The hover fill rides on each bar: ECharts resolves a colour callback
        // for the resting style only, so a callback in `emphasis` reached the
        // renderer as a function, not a colour (UX-33).
        data: sprints.map((s, dataIndex) => ({
          value: s.points,
          emphasis: { itemStyle: { color: fill({ dataIndex }) } },
        })),
        itemStyle: { color: fill, borderRadius: [8, 8, 0, 0] },
        // Stated explicitly rather than left to ECharts' default, which derives
        // the hover fill by lifting the base colour — and silently yields no
        // fill at all if that colour will not parse. A bar must never be able
        // to disappear on hover.
        emphasis: {
          itemStyle: {
            shadowBlur: 10,
            shadowColor: fade(theme.accent, 0.35),
          },
        },
        barMaxWidth: 40,
        // Every bar carries its value, including a genuine zero — which is why
        // a 0-point sprint reads as "0" rather than an ambiguous sliver.
        label: {
          show: true,
          position: "top",
          // Stitch writes earlier sprints' values in the soft ink (#2E3440)
          // and only the latest in full black.
          color: fade(theme.foreground, 0.85),
          fontSize: 12,
          fontWeight: 600,
          // A value sitting close to the average would otherwise be struck
          // through by the dashed line.
          backgroundColor: theme.surface,
          padding: [1, 3],
          borderRadius: 3,
          formatter: (params: { dataIndex: number; value: unknown }) =>
            params.dataIndex === last
              ? `{tag|Latest}\n{latest|${String(params.value)}}`
              : String(params.value),
          rich: {
            latest: { color: theme.foreground, fontSize: 12, fontWeight: 600 },
            tag: {
              // Stitch 16: a filled tint pill, the darker blue for the word.
              // Opaque, so the dashed average line doesn't show through it.
              color: theme.accentInk,
              backgroundColor: theme.accentTint,
              borderWidth: 0,
              borderRadius: 999,
              padding: [2, 6],
              fontSize: 10,
              fontWeight: 600,
              lineHeight: 22,
            },
          },
        },
        ...(showsAverage
          ? {
              markLine: {
                silent: true,
                symbol: "none",
                // Behind the bars and their labels, so it never strikes
                // through a value or the "Latest" tag.
                z: 1,
                // No `opacity` here. In ECharts the markLine's lineStyle
                // opacity applies to the whole element *including its label*,
                // so 0.45 rendered the callout at 45% and it washed out.
                lineStyle: { color: theme.review, type: "dashed", width: 1.5 },
                label: {
                  show: !compact,
                  // Whole points, as the KPI tile states the same average.
                  formatter: `avg ${Math.round(average!)} pts`,
                  color: theme.surface,
                  fontSize: 11,
                  fontWeight: 600,
                  // Outside the plot, in the gutter reserved above.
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
      // Committed (ADR-0091): a ghost bar behind each completed bar, so the
      // gap between them is the sprint's carry-over and scope change.
      ...(showsCommitted
        ? [
            {
              type: "bar" as const,
              name: "Committed",
              data: sprints.map((s) => s.committed ?? null),
              barMaxWidth: 40,
              barGap: "-100%",
              z: 1,
              itemStyle: {
                color: fade(theme.accent, 0.12),
                borderColor: fade(theme.accent, 0.55),
                borderWidth: 1,
                borderType: "dashed" as const,
                borderRadius: [8, 8, 0, 0],
              },
              emphasis: { itemStyle: { color: fade(theme.accent, 0.12) } },
              silent: true,
            },
          ]
        : []),
    ] satisfies BarSeriesOption[],
  };
}

/** "Sprint 5 · 3 of 13 pts committed · 10 carried over · 2 issues", or the v1 line. */
export function velocityLine(sprint: VelocitySprint): string {
  const issues = `${sprint.issues} ${sprint.issues === 1 ? "issue" : "issues"}`;
  if (sprint.committed === null || sprint.committed === undefined) {
    return `${sprint.name} · ${sprint.points} pts · ${issues}`;
  }
  return (
    `${sprint.name} · ${sprint.points} of ${sprint.committed} pts committed` +
    `${sprint.carriedOver ? ` · ${sprint.carriedOver} carried over` : ""} · ${issues}`
  );
}

/** Screen-reader text; canvas exposes nothing on its own. */
export function velocitySummary(sprints: VelocitySprint[]): string {
  const average = mean(sprints.map((s) => s.points));
  return (
    `Bar chart of completed story points across ${sprints.length} ` +
    `${sprints.length === 1 ? "sprint" : "sprints"}: ` +
    sprints
      .map((s) =>
        s.committed === null || s.committed === undefined
          ? `${s.name} ${s.points} points from ${s.issues} issues`
          : `${s.name} ${s.points} of ${s.committed} committed points from ${s.issues} issues, ${s.carriedOver ?? 0} carried over`,
      )
      .join(", ") +
    (average !== null ? `. Average ${Math.round(average * 10) / 10} points.` : "")
  );
}
