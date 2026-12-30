import type { BarSeriesOption, EChartsOption, LineSeriesOption } from "@/shared/components/charts/echarts-core";
import { CONTAIN_AXIS_LABELS } from "@/shared/components/charts/grid-bounds";
import type { ChartTheme } from "@/shared/components/charts/chart-theme";
import type { SeriesPoint } from "@/features/timesheets/lib/time-report";
import { hoursLabel } from "@/features/timesheets/lib/format";

// Stitch 31's "Logged by day" (36 §5, 03_Data_Visualisation): billable
// (`brand`) stacked under non-billable (`cat-cyan`), a dashed neutral
// Expected line, an explicit zero on days nothing was logged. Types only from
// echarts-core, so this file adds nothing to the page until the chart loads.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function axisLabel(date: string, bucket: "day" | "week", first: boolean): string {
  const [, m, d] = date.split("-").map(Number) as [number, number, number];
  // A day axis names the month once, where it starts; a week axis always does.
  if (bucket === "week" || first || d === 1) return `${d} ${MONTHS[m - 1]}`;
  return String(d);
}

const toHours = (minutes: number) => Math.round((minutes / 60) * 100) / 100;

export function loggedByDayOption(
  points: SeriesPoint[],
  bucket: "day" | "week",
  theme: ChartTheme,
): EChartsOption {
  const cyan = theme.palette[5] ?? theme.review;
  return {
    grid: { left: 4, right: 8, top: 12, bottom: 4, ...CONTAIN_AXIS_LABELS },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      backgroundColor: theme.surface,
      borderColor: theme.border,
      textStyle: { color: theme.foreground, fontSize: 12 },
      formatter: (raw: unknown) => {
        const rows = Array.isArray(raw) ? (raw as { dataIndex: number }[]) : [];
        const p = points[rows[0]?.dataIndex ?? 0];
        if (!p) return "";
        const head = bucket === "week" ? `Week of ${axisLabel(p.date, "week", true)}` : axisLabel(p.date, "week", true);
        return [
          `<b>${head}</b>`,
          `Billable ${hoursLabel(p.billableMinutes)}`,
          `Non-billable ${hoursLabel(p.nonBillableMinutes)}`,
          `Expected ${hoursLabel(p.expectedMinutes)}`,
        ].join("<br/>");
      },
    },
    xAxis: {
      type: "category",
      data: points.map((p, i) => axisLabel(p.date, bucket, i === 0)),
      axisLine: { lineStyle: { color: theme.border } },
      axisTick: { show: false },
      axisLabel: { color: theme.muted, fontSize: 11, interval: points.length > 31 ? "auto" : 0 },
    },
    yAxis: {
      type: "value",
      splitLine: { lineStyle: { color: theme.border } },
      axisLabel: { color: theme.muted, fontSize: 11, formatter: "{value}h" },
    },
    series: [
      {
        name: "Billable",
        type: "bar",
        stack: "logged",
        barMaxWidth: 22,
        itemStyle: { color: theme.accent },
        data: points.map((p) => toHours(p.billableMinutes)),
      },
      {
        name: "Non-billable",
        type: "bar",
        stack: "logged",
        barMaxWidth: 22,
        itemStyle: { color: cyan, borderRadius: [3, 3, 0, 0] },
        data: points.map((p) => toHours(p.nonBillableMinutes)),
      },
      {
        name: "Expected",
        type: "line",
        symbol: "none",
        // A day with no expected time (a weekend, the future) breaks the line
        // rather than diving to zero (Stitch 31).
        connectNulls: false,
        lineStyle: { color: theme.muted, type: "dashed", width: 1.5 },
        data: points.map((p) => (p.expectedMinutes > 0 ? toHours(p.expectedMinutes) : null)),
        z: 3,
      },
    ] satisfies (BarSeriesOption | LineSeriesOption)[],
  };
}

/** Screen-reader text (03_Data_Visualisation §4). */
export function loggedByDaySummary(points: SeriesPoint[], bucket: "day" | "week"): string {
  const total = points.reduce((n, p) => n + p.billableMinutes + p.nonBillableMinutes, 0);
  const billable = points.reduce((n, p) => n + p.billableMinutes, 0);
  const peak = points.reduce<SeriesPoint | null>(
    (best, p) =>
      !best || p.billableMinutes + p.nonBillableMinutes > best.billableMinutes + best.nonBillableMinutes ? p : best,
    null,
  );
  const unit = bucket === "week" ? "weeks" : "days";
  if (!peak || total === 0) return `Logged by ${bucket}: nothing logged across ${points.length} ${unit}.`;
  return `Logged by ${bucket} across ${points.length} ${unit}: ${hoursLabel(total)} in all, ${hoursLabel(billable)} billable. Most on ${axisLabel(peak.date, "week", true)}: ${hoursLabel(peak.billableMinutes + peak.nonBillableMinutes)}.`;
}
