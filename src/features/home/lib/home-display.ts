import { daysBetween, toDayString } from "@/shared/lib/day";
import type { HomeSprintDto } from "@/features/home/types/home.types";

// Pure display maths for the Stitch 02 Home panels, kept out of the
// components so it can be tested without rendering.

/** "34h 30m", "8h", "45m", "0h": the timesheet's own way of writing time. */
export function hoursText(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return m === 0 ? "0h" : `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/**
 * The header's sprint words (BR-19), in calendar days: "Sprint 24, day 7 of
 * 10". My sprint is always ACTIVE, so past its end date it is "overdue by 2
 * days", not ended (12_Metrics §6, decided 2026-12-26).
 */
export function sprintLine(
  sprint: { name: string; startDate: Date | string; endDate: Date | string },
  now: Date,
): string {
  const start = toDayString(new Date(sprint.startDate));
  const end = toDayString(new Date(sprint.endDate));
  const today = toDayString(now);
  const days = daysBetween(start, end) + 1;
  if (today > end) {
    const ago = daysBetween(end, today);
    return `${sprint.name} · overdue by ${ago} ${ago === 1 ? "day" : "days"}`;
  }
  if (today < start) {
    const until = daysBetween(today, start);
    return `${sprint.name} · starts in ${until} ${until === 1 ? "day" : "days"}`;
  }
  return `${sprint.name}, day ${daysBetween(start, today) + 1} of ${days}`;
}

/**
 * A 36×18 sparkline path (Stitch 02's KPI cards). None when nothing happened:
 * a flat line on the floor of the card reads as an underline, not a trend.
 */
export function sparkPath(values: number[], width = 36, height = 18): string | null {
  if (values.length < 2 || values.every((v) => v === 0)) return null;
  const max = Math.max(...values, 1);
  const step = (width - 4) / (values.length - 1);
  return values
    .map((v, i) => {
      const x = 2 + i * step;
      const y = height - 3 - (v / max) * (height - 6);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

// The burn-up's drawing box, Stitch's own viewBox.
export const BURN_UP_BOX = { width: 540, height: 160, left: 30, right: 510, top: 20, bottom: 140 } as const;

export interface BurnUpGeometry {
  /** Gridline y positions, bottom first. */
  grid: number[];
  ideal: string;
  actual: string | null;
  area: string | null;
  previous: string | null;
  /** The scope per day as a step line; null while it never left the committed scope (RP-10). */
  scope: string | null;
  /** The last drawn point, as fractions of the box, for the HTML dot. */
  dot: { left: number; top: number } | null;
  /** Day labels to print, as fractions of the box width. */
  labels: { left: number; text: string; today: boolean; align: "start" | "center" | "end" }[];
}

const MAX_LABELS = 10;

const shareOf = (completed: number, scope: number) => (scope > 0 ? completed / scope : 0);

/**
 * Paths for the burn-up: the committed scope reached by the ideal line, the
 * scope per day when it moved, the actual line and area up to the last drawn
 * day, and the previous sprint by day number. The y range holds whichever is highest, so nothing leaves the box.
 */
export function burnUpGeometry(sprint: HomeSprintDto): BurnUpGeometry {
  const { left, right, top, bottom, width, height } = BURN_UP_BOX;
  const days = Math.max(sprint.points.length, 1);
  const drawn = sprint.points.flatMap((p) => (p.completed === null ? [] : [p.completed]));
  const scopes = sprint.points.flatMap((p) => (p.scope === null ? [] : [p.scope]));
  // The previous sprint as a share of each day's own scope, drawn against this
  // one's, so two sprints of different sizes compare like for like (BR-19, A-4).
  const previous = (sprint.previous?.completed ?? [])
    .slice(0, days)
    .map((v, i) => shareOf(v, sprint.previous!.scopes[i] ?? sprint.previous!.scope) * sprint.scope);
  // The ideal reaches the committed scope on the planned end, as the Reports
  // burndown's starts there, and stays on overdue days.
  const plannedLast = Math.min(Math.max(sprint.plannedDays, 1), days) - 1;
  const max = Math.max(sprint.committed, ...scopes, ...drawn, ...previous, 1);
  const x = (i: number) => (days === 1 ? (left + right) / 2 : left + (i * (right - left)) / (days - 1));
  const y = (v: number) => bottom - (v / max) * (bottom - top);
  const line = (values: number[]) =>
    values.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");

  const actual = drawn.length > 0 ? line(drawn) : null;
  // A step: scope added during a day is in by that day's end, as on Reports.
  const scope = scopes.some((v) => v !== sprint.committed)
    ? scopes
        .map((v, i) =>
          i === 0
            ? `M${x(0).toFixed(1)} ${y(v).toFixed(1)}`
            : `L${x(i).toFixed(1)} ${y(scopes[i - 1]!).toFixed(1)} L${x(i).toFixed(1)} ${y(v).toFixed(1)}`,
        )
        .join(" ")
    : null;
  const lastX = x(drawn.length - 1);
  const area = actual && drawn.length > 1 ? `${actual} L${lastX.toFixed(1)} ${bottom} L${x(0).toFixed(1)} ${bottom} Z` : null;

  // Today is the 1-based `day`; 0 means the sprint has not started.
  const todayIndex = sprint.day > 0 ? Math.min(sprint.day, days) - 1 : -1;
  const every = Math.ceil(days / MAX_LABELS);
  const labels = sprint.points.flatMap((_, i) => {
    const today = i === todayIndex;
    if (!today && i % every !== 0 && i !== days - 1) return [];
    // Leave room for the wider "today" label rather than overprint it.
    if (!today && todayIndex >= 0 && Math.abs(i - todayIndex) * MAX_LABELS < 2 * days) return [];
    const align = i === 0 ? "start" : i === days - 1 ? "end" : "center";
    return [{ left: x(i) / width, text: today ? `D${i + 1} (Today)` : `D${i + 1}`, today, align } as const];
  });

  return {
    grid: [0, 1, 2, 3].map((k) => bottom - (k * (bottom - top)) / 3),
    ideal:
      `M${x(0).toFixed(1)} ${bottom} L${x(plannedLast).toFixed(1)} ${y(sprint.committed).toFixed(1)}` +
      (plannedLast < days - 1 ? ` L${x(days - 1).toFixed(1)} ${y(sprint.committed).toFixed(1)}` : ""),
    actual,
    area,
    previous: previous.length > 1 ? line(previous) : null,
    scope,
    dot: drawn.length > 0 ? { left: lastX / width, top: y(drawn.at(-1)!) / height } : null,
    labels,
  };
}

/**
 * "▲ 8% vs <previous sprint>" at the same day number (BR-19, audit A-4): the
 * share of today's scope completed by today against the share of its day-N
 * scope the previous sprint had completed by its day N. Percentage points,
 * because two sprints' scopes differ and a raw difference of points mostly
 * measures that.
 */
export function versusPrevious(sprint: HomeSprintDto): { diff: number; name: string } | null {
  const before = sprint.previous;
  if (!before || before.completed.length === 0 || sprint.scope <= 0) return null;
  const drawn = sprint.points.filter((p) => p.completed !== null).length;
  if (drawn === 0) return null;
  const k = Math.min(drawn, before.completed.length) - 1;
  const beforeScope = before.scopes[k] ?? before.scope;
  if (beforeScope <= 0) return null;
  const diff = Math.round(shareOf(sprint.completed, sprint.scope) * 100 - shareOf(before.completed[k]!, beforeScope) * 100);
  return { diff, name: before.name };
}

/** Bar heights as a share of the tallest, so a bar of 0 is still a sliver. */
export function barShares(values: number[]): number[] {
  const max = Math.max(...values, 0);
  return values.map((v) => (max === 0 ? 0 : v / max));
}
