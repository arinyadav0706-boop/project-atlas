// Time reports' arithmetic and CSV encoding (36_time_reports v2, ADR-0085,
// 12_Metrics §10), kept pure so the rules are tested without a database.

import { addDays, daysBetween, fromIsoDate, periodStartFor, type IsoDate } from "@/features/timesheets/lib/period";
import { planDays } from "@/features/timesheets/lib/rules";

/** BR-1: a custom range longer than this is refused, never clamped. */
export const MAX_RANGE_DAYS = 366;
/** BR-19: an export over this many rows is refused before any byte is sent. */
export const EXPORT_ROW_CAP = 100_000;
/** The chart switches from days to weeks above this many days. */
export const DAY_BUCKET_MAX = 62;

export type Preset = "this_week" | "last_week" | "this_month" | "last_month";

export function rangeDays(from: IsoDate, to: IsoDate): number {
  return Math.round((fromIsoDate(to).getTime() - fromIsoDate(from).getTime()) / 86_400_000) + 1;
}

/** BR-1: presets resolve to dates; weeks follow the policy's week start. */
export function presetRange(preset: Preset, today: IsoDate, weekStartDay: number): { from: IsoDate; to: IsoDate } {
  if (preset === "this_week" || preset === "last_week") {
    const start = periodStartFor(today, weekStartDay);
    const from = preset === "this_week" ? start : addDays(start, -7);
    return { from, to: addDays(from, 6) };
  }
  const [y, m] = today.split("-").map(Number) as [number, number];
  const month = preset === "this_month" ? m : m - 1;
  const first = new Date(Date.UTC(y, month - 1, 1));
  const last = new Date(Date.UTC(y, month, 0));
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
}

/** Which preset a range is, for the period button's label; null for custom. */
export function presetOf(from: IsoDate, to: IsoDate, today: IsoDate, weekStartDay: number): Preset | null {
  for (const p of ["this_week", "last_week", "this_month", "last_month"] as const) {
    const r = presetRange(p, today, weekStartDay);
    if (r.from === from && r.to === to) return p;
  }
  return null;
}

/** ‹ › steppers: the same length of time before or after. Months step by month. */
export function stepRange(from: IsoDate, to: IsoDate, direction: -1 | 1): { from: IsoDate; to: IsoDate } {
  const wholeMonth = from.endsWith("-01") && addDays(to, 1).endsWith("-01");
  if (wholeMonth) {
    const [y, m] = from.split("-").map(Number) as [number, number];
    const first = new Date(Date.UTC(y, m - 1 + direction, 1));
    const last = new Date(Date.UTC(y, m + direction, 0));
    return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
  }
  const n = rangeDays(from, to);
  return { from: addDays(from, direction * n), to: addDays(to, direction * n) };
}

// ── Expected (BR-7, 12_Metrics §10) ─────────────────────────────────────────

export interface ExpectedPolicy {
  effectiveFrom: IsoDate;
  weekStartDay: number;
}

export interface Availability {
  hrConnected: boolean;
  holidays: ReadonlyMap<IsoDate, string>;
  leave: ReadonlyMap<IsoDate, { minutes: number; type: string }>;
}

const NO_HR: Availability = { hrConnected: false, holidays: new Map(), leave: new Map() };

/**
 * Expected minutes per day for one person (BR-7): 37 BR-13's `planDays` for
 * each day up to and including `through`, under the policy in force on that
 * day, so a week-start change mid-period is honoured. Future days add
 * nothing. Leave and holidays only count once HR is connected (37 BR-14).
 */
export function expectedPerDay(
  days: IsoDate[],
  through: IsoDate,
  policies: ExpectedPolicy[],
  workingMinutesPerDay: number,
  workingDaysPerWeek: number,
  availability: Availability = NO_HR,
): Map<IsoDate, number> {
  const out = new Map<IsoDate, number>();
  for (const date of days) {
    let policy: ExpectedPolicy | undefined;
    for (const p of policies) if (p.effectiveFrom <= date) policy = p;
    if (date > through || !policy) {
      out.set(date, 0);
      continue;
    }
    const [plan] = planDays({
      days: [date],
      weekStartDay: policy.weekStartDay,
      workingMinutesPerDay,
      workingDaysPerWeek,
      hrConnected: availability.hrConnected,
      holidays: availability.holidays,
      leave: availability.leave,
    });
    out.set(date, plan?.expectedMinutes ?? 0);
  }
  return out;
}

export function workingDayCount(perDay: Map<IsoDate, number>): number {
  let n = 0;
  for (const v of perDay.values()) if (v > 0) n += 1;
  return n;
}

// ── Chart series ─────────────────────────────────────────────────────────────

export interface SeriesPoint {
  date: IsoDate;
  billableMinutes: number;
  nonBillableMinutes: number;
  expectedMinutes: number;
}

/**
 * Logged by day, or by week above 62 days. Every day of the range has a
 * point, so a non-working day is an explicit zero rather than a gap
 * (03_Data_Visualisation rule 6).
 */
export function buildSeries(
  from: IsoDate,
  to: IsoDate,
  logged: ReadonlyMap<IsoDate, { billable: number; total: number }>,
  expectedByDay: ReadonlyMap<IsoDate, number>,
  weekStartDay: number,
): { bucket: "day" | "week"; points: SeriesPoint[] } {
  const days = daysBetween(from, to);
  const bucket = days.length > DAY_BUCKET_MAX ? "week" : "day";
  const points = new Map<IsoDate, SeriesPoint>();
  for (const date of days) {
    const key = bucket === "day" ? date : periodStartFor(date, weekStartDay);
    const point = points.get(key) ?? { date: key, billableMinutes: 0, nonBillableMinutes: 0, expectedMinutes: 0 };
    const l = logged.get(date);
    if (l) {
      point.billableMinutes += l.billable;
      point.nonBillableMinutes += l.total - l.billable;
    }
    point.expectedMinutes += expectedByDay.get(date) ?? 0;
    points.set(key, point);
  }
  return { bucket, points: [...points.values()] };
}

// ── Ratios (BR-6, BR-8) ──────────────────────────────────────────────────────

/** part ÷ whole, or null when the whole is 0 — never a division by zero. */
export function ratio(part: number, whole: number): number | null {
  return whole > 0 ? part / whole : null;
}

/** "93%", or "—" for a ratio that can't be taken. */
export function percentLabel(value: number | null, digits = 0): string {
  if (value === null) return "—";
  const p = value * 100;
  return `${digits ? p.toFixed(digits) : Math.round(p)}%`;
}

/** "4,923h 30m" — report totals run into thousands of hours. */
export function bigHoursLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0 && m === 0) return "0h";
  const hours = h.toLocaleString("en-US");
  return m > 0 ? (h > 0 ? `${hours}h ${m}m` : `${m}m`) : `${hours}h`;
}

// ── CSV (BR-18) ──────────────────────────────────────────────────────────────

export const CSV_BOM = "\uFEFF";

/**
 * One RFC 4180 cell. A value a spreadsheet would run as a formula (starting
 * with =, +, -, @, a tab or a carriage return) is prefixed with a quote, so a
 * note like "=HYPERLINK(...)" opens as text.
 */
export function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  let s = typeof value === "string" ? value : String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function csvLine(cells: (string | number | boolean | null | undefined)[]): string {
  return `${cells.map(csvCell).join(",")}\r\n`;
}

/** Hours as decimals with two places: 90 minutes → "1.50". */
export function csvHours(minutes: number): string {
  return (minutes / 60).toFixed(2);
}

/** A percentage cell: "93.4", or empty when it can't be taken. */
export function csvPercent(value: number | null): string {
  return value === null ? "" : (value * 100).toFixed(1);
}

/** "Product & Design · includes Design" → "product-design". */
export function fileSlug(label: string): string {
  const base = label.split("·")[0] ?? label;
  const slug = base
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "time";
}

export function reportFileName(scopeLabel: string, from: IsoDate, to: IsoDate): string {
  return `eagles-time-${fileSlug(scopeLabel)}-${from}-to-${to}.csv`;
}

export function teamWeekFileName(scopeLabel: string, periodStart: IsoDate): string {
  return `eagles-team-week-${fileSlug(scopeLabel)}-${periodStart}.csv`;
}

// ── Labels shared by the screen, the dialog and the files ───────────────────

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dmy(date: IsoDate): { d: number; m: string; y: number } {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return { d, m: MONTH_SHORT[m - 1]!, y };
}

/** "1 – 31 Oct 2026", "28 Sep – 4 Oct 2026", "28 Dec 2026 – 3 Jan 2027". */
export function rangeLabel(from: IsoDate, to: IsoDate): string {
  const a = dmy(from);
  const b = dmy(to);
  if (from === to) return `${b.d} ${b.m} ${b.y}`;
  if (a.y !== b.y) return `${a.d} ${a.m} ${a.y} – ${b.d} ${b.m} ${b.y}`;
  if (a.m !== b.m) return `${a.d} ${a.m} – ${b.d} ${b.m} ${b.y}`;
  return `${a.d} – ${b.d} ${b.m} ${b.y}`;
}

export const PRESET_LABEL: Record<Preset, string> = {
  this_week: "This week",
  last_week: "Last week",
  this_month: "This month",
  last_month: "Last month",
};

/** "Last month · 1 – 31 Oct 2026", or just the dates for a custom range. */
export function periodButtonLabel(from: IsoDate, to: IsoDate, today: IsoDate, weekStartDay: number): string {
  const preset = presetOf(from, to, today, weekStartDay);
  return preset ? `${PRESET_LABEL[preset]} · ${rangeLabel(from, to)}` : rangeLabel(from, to);
}

export type SummaryGroup = "person" | "project" | "activity" | "client";

export const DETAIL_COLUMNS = [
  "Date",
  "Person",
  "Email",
  "Team",
  "Project",
  "Issue",
  "Issue title",
  "Activity",
  "Category",
  "Client",
  "Hours",
  "Billable",
  "Note",
  "Week status",
];

/** BR-15: the Summary file is the table on screen. */
export function summaryColumns(groupBy: SummaryGroup): string[] {
  if (groupBy === "person") {
    return ["Person", "Email", "Team", "Logged (h)", "Expected (h)", "Vs expected (%)", "Billable (h)", "Billable (%)", "Days logged"];
  }
  const first = { project: ["Project", "Client"], activity: ["Activity", "Category"], client: ["Client", "Projects"] }[groupBy];
  return [...first, "Logged (h)", "Share (%)", "Billable (h)", "Billable (%)", "People"];
}

/** BR-16, for a period's days: "Mon 2026-11-09 (h)". */
export function teamWeekColumns(days: IsoDate[]): string[] {
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return [
    "Person",
    "Email",
    "Team",
    "Status",
    "Late",
    "Overdue",
    ...days.map((d) => `${names[fromIsoDate(d).getUTCDay()]} ${d} (h)`),
    "Logged (h)",
    "Expected (h)",
  ];
}
