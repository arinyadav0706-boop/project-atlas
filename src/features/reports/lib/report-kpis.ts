import type {
  BurndownData,
  CycleTimeData,
  StatusBreakdownData,
  VelocityData,
} from "@/features/reports/types/report.types";

// The Reports KPI strip (11_reports BR-7): every tile is read from a report
// already on the page, never computed on its own, so a tile and its card can
// never disagree. Pure, so the arithmetic is tested.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function parts(iso: string): { y: number; m: number; d: number; wd: number } {
  const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return { y: date.getUTCFullYear(), m: date.getUTCMonth(), d: date.getUTCDate(), wd: date.getUTCDay() };
}

/** "Nov 10–21", or "Nov 28 – Dec 9" across months. UTC days, as stored. */
export function sprintRange(start: string, end: string): string {
  const a = parts(start);
  const b = parts(end);
  if (a.m === b.m && a.y === b.y) return `${MONTHS[a.m]} ${a.d}–${b.d}`;
  return `${MONTHS[a.m]} ${a.d} – ${MONTHS[b.m]} ${b.d}`;
}

/** "Mon Dec 7" — how 16b names a start date. */
export function weekdayDate(iso: string): string {
  const p = parts(iso);
  return `${DAYS[p.wd]} ${MONTHS[p.m]} ${p.d}`;
}

export type ProgressUnit = "points" | "issues";

export interface SprintProgress {
  sprintName: string | null;
  /** 0–100, or null when there is nothing to measure yet. */
  percent: number | null;
  done: number;
  scope: number;
  unit: ProgressUnit;
  /** Set when the sprint hasn't started: its start date, for "Starts Mon Dec 7". */
  startsOn: string | null;
}

/** The scope on the last drawn day: what is in the sprint then (ADR-0091), else the series' scope. */
function lastScope(data: BurndownData): { scope: number; remaining: number | null } {
  const drawn = data.series?.points.filter((p) => p.remaining !== null) ?? [];
  const last = drawn[drawn.length - 1];
  return { scope: last?.scope ?? data.series?.scope ?? 0, remaining: last?.remaining ?? null };
}

/**
 * Progress on the burndown's last drawn day, against what is in the sprint
 * that day — work added mid-sprint is work to do. Points by default;
 * `fallback` (the same sprint in issues) is used when no issue has points.
 */
export function sprintProgress(points: BurndownData, fallback?: BurndownData): SprintProgress {
  const source = points.series && lastScope(points).scope === 0 && fallback?.series ? fallback : points;
  const unit: ProgressUnit = source.unit === "issues" ? "issues" : "points";
  const base = {
    sprintName: points.sprintName,
    unit,
    startsOn: points.reasonCode === "NOT_STARTED" ? points.startDate : null,
  };
  const { scope, remaining } = lastScope(source);
  if (!source.series || remaining === null || scope === 0) {
    return { ...base, percent: null, done: 0, scope };
  }
  const done = Math.max(scope - remaining, 0);
  return { ...base, percent: Math.round((done / scope) * 100), done, scope };
}

/** Mean of the bars the velocity card shows, to the nearest point. */
/** Points committed and carried over across the bars that recorded scope (ADR-0091). */
export function velocityCommitment(data: VelocityData): {
  committed: number;
  completed: number;
  carriedOver: number;
  sprints: number;
} | null {
  const tracked = data.sprints.filter((s) => s.committedPoints !== null);
  if (tracked.length === 0) return null;
  return {
    committed: tracked.reduce((sum, s) => sum + (s.committedPoints ?? 0), 0),
    completed: tracked.reduce((sum, s) => sum + s.points, 0),
    carriedOver: tracked.reduce((sum, s) => sum + (s.carriedOverPoints ?? 0), 0),
    sprints: tracked.length,
  };
}

export function averageVelocity(data: VelocityData): { points: number | null; sprints: number } {
  const n = data.sprints.length;
  if (n === 0) return { points: null, sprints: 0 };
  const sum = data.sprints.reduce((s, x) => s + x.points, 0);
  return { points: Math.round(sum / n), sprints: n };
}

export function openIssues(data: StatusBreakdownData): { open: number; total: number; done: number } {
  const done = data.segments.find((s) => s.status === "DONE")?.count ?? 0;
  return { open: data.total - done, total: data.total, done };
}

export function cycleTimeText(data: CycleTimeData): string | null {
  return data.averageDays === null ? null : `${data.averageDays} ${data.averageDays === 1 ? "day" : "days"}`;
}

/**
 * "overdue by 132 days" for an ACTIVE sprint past its end date (12_Metrics §6),
 * null otherwise. `today` is the organization's today (ADR-0095); its UTC date
 * is the day counted from, as in the `day.ts` shape.
 */
export function overdueText(data: Pick<BurndownData, "sprintStatus" | "endDate">, today: Date): string | null {
  if (data.sprintStatus !== "ACTIVE" || !data.endDate) return null;
  const end = Date.parse(`${data.endDate.slice(0, 10)}T00:00:00.000Z`);
  const from = Date.parse(`${today.toISOString().slice(0, 10)}T00:00:00.000Z`);
  const days = Math.round((from - end) / 86_400_000);
  return days > 0 ? `overdue by ${days} ${days === 1 ? "day" : "days"}` : null;
}

/** The header chip: "Sprint 24 · Nov 10–21" or "Sprint 1 · planned · starts Mon Dec 7". */
export function sprintChip(data: BurndownData, today: Date): string | null {
  if (!data.sprintName) return null;
  if (data.sprintStatus === "PLANNED") {
    return data.startDate
      ? `${data.sprintName} · planned · starts ${weekdayDate(data.startDate)}`
      : `${data.sprintName} · planned`;
  }
  const late = overdueText(data, today);
  if (data.startDate && data.endDate) {
    return [data.sprintName, sprintRange(data.startDate, data.endDate), late].filter(Boolean).join(" · ");
  }
  return data.sprintName;
}
