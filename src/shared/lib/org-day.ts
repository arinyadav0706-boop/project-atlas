// What "today" means in EAGLES: the date on the organization's clock
// (ADR-0095). The organization's clock is the time zone of the timesheet
// policy in force, UTC when there is none.
//
// Before this, "today" was the UTC date on the server, the browser's date on
// Calendar and Timeline, and the policy's date on timesheets. In India the
// three disagreed for five and a half hours every night: an issue work log
// for today was refused as "in the future" while the timesheet accepted it.
//
// A day keeps the shape `shared/lib/day.ts` gives it — midnight UTC of the
// calendar date — so it still compares with due dates, start dates and work
// dates, which are stored as calendar dates and never shift. Only the choice
// of WHICH day is today, and the instant an org day begins (for comparing
// with timestamps such as a completion), come from here.
//
// Pure and isomorphic: the server reads the zone with `org-day.server.ts`,
// the browser gets it from the app layout through `useOrgToday`. The one
// helper for every feature (HOME-23: My Day's own copy was folded in here).

import { MS_PER_DAY, startOfDay, startOfWeek } from "@/shared/lib/day";

export const DEFAULT_ORG_TIME_ZONE = "UTC";

/** `YYYY-MM-DD`. */
export type IsoDay = string;

const dayFormats = new Map<string, Intl.DateTimeFormat>();
const clockFormats = new Map<string, Intl.DateTimeFormat>();

function dayFormat(timeZone: string): Intl.DateTimeFormat {
  let f = dayFormats.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    dayFormats.set(timeZone, f);
  }
  return f;
}

/** True when the runtime knows this IANA zone. */
export function isTimeZone(timeZone: string): boolean {
  try {
    dayFormat(timeZone);
    return true;
  } catch {
    return false;
  }
}

/**
 * A stored zone the runtime doesn't know must not take a page down: the day
 * falls back to UTC, which is what an organization without a policy gets.
 */
export function safeTimeZone(timeZone: string | null | undefined): string {
  return timeZone && isTimeZone(timeZone) ? timeZone : DEFAULT_ORG_TIME_ZONE;
}
const safeZone = safeTimeZone;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar date in `YYYY-MM-DD` form ("2026-02-30" is not). */
export function isIsoDay(value: string): value is IsoDay {
  if (!ISO_DAY.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** `day` moved by whole calendar days. */
export function shiftDay(day: IsoDay, days: number): IsoDay {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The DATE column's value for a day. */
export function dayToDate(day: IsoDay): Date {
  return new Date(`${day}T00:00:00Z`);
}

/** A DATE column's value back to its day. */
export function dateToDay(date: Date): IsoDay {
  return date.toISOString().slice(0, 10);
}

/** The calendar date `now` falls on in `timeZone`. */
export function zonedDayString(timeZone: string | null | undefined, now: Date = new Date()): IsoDay {
  return dayFormat(safeZone(timeZone)).format(now);
}

/** Today in `timeZone`, as that date's midnight UTC (the `day.ts` shape). */
export function zonedToday(timeZone: string | null | undefined, now: Date = new Date()): Date {
  return new Date(`${zonedDayString(timeZone, now)}T00:00:00.000Z`);
}

/**
 * A `YYYY-MM-DD` the service resolved (an issue filter's `today`) as a day.
 * Absent falls back to the UTC date, the pre-ADR-0095 behaviour, so a caller
 * that forgot to resolve the org day is wrong by hours, never by a crash.
 */
export function dayFromIso(iso: IsoDay | undefined): Date {
  return iso ? new Date(`${iso}T00:00:00.000Z`) : startOfDay(new Date());
}

/** The Monday on or before today in `timeZone` (12_Metrics: weeks run Monday–Sunday). */
export function zonedWeekStart(timeZone: string | null | undefined, now: Date = new Date()): Date {
  return startOfWeek(zonedToday(timeZone, now));
}

function offsetMinutesAt(instant: number, timeZone: string): number {
  let f = clockFormats.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    clockFormats.set(timeZone, f);
  }
  const parts = f.formatToParts(new Date(instant));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - Math.floor(instant / 1000) * 1000) / 60_000);
}

/**
 * The instant `day` begins in `timeZone`: 2026-12-28 in IST is
 * 2026-12-27T18:30Z. For comparing an org day with a timestamp (a completion,
 * a status change); a due date is a day and is compared with days.
 */
export function zonedDayStart(day: Date | IsoDay, timeZone: string | null | undefined): Date {
  const zone = safeZone(timeZone);
  const wall = typeof day === "string" ? Date.parse(`${day}T00:00:00.000Z`) : Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
  // Two passes, so a day that begins just after a DST change lands on the
  // right hour.
  let guess = wall - offsetMinutesAt(wall, zone) * 60_000;
  guess = wall - offsetMinutesAt(guess, zone) * 60_000;
  // Where DST skips midnight itself (America/Havana, 8 March 2026: 00:00 is
  // 01:00), the day has no 00:00 and the guess lands at 23:00 the day
  // before. The day then begins at the transition: the first instant whose
  // date is `day`, found to the second within the next three hours.
  const target = new Date(wall).toISOString().slice(0, 10);
  const dateAt = (instant: number) => dayFormat(zone).format(new Date(instant));
  if (dateAt(guess) >= target) return new Date(guess);
  let before = Math.floor(guess / 1000);
  let on = before + 3 * 3600;
  if (dateAt(on * 1000) < target) return new Date(guess);
  while (on - before > 1) {
    const mid = Math.floor((before + on) / 2);
    if (dateAt(mid * 1000) >= target) on = mid;
    else before = mid;
  }
  return new Date(on * 1000);
}

/** The instant the org day after `day` begins — the end of `day`, exclusive. */
export function zonedDayEnd(day: Date | IsoDay, timeZone: string | null | undefined): Date {
  const d = typeof day === "string" ? Date.parse(`${day}T00:00:00.000Z`) : day.getTime();
  return zonedDayStart(new Date(d + MS_PER_DAY), timeZone);
}

/** `[start, end)` instants of `day` in `timeZone`; 23 or 25 hours on a DST day. */
export function zonedDayBounds(day: IsoDay, timeZone: string | null | undefined): { start: Date; end: Date } {
  return { start: zonedDayStart(day, timeZone), end: zonedDayEnd(day, timeZone) };
}

/**
 * The zone of the policy in force at `now`. Policies are effective-dated
 * (37_timesheets BR-1), and a scheduled change must not move today before it
 * starts, so a policy counts once its first day has begun on its own clock.
 * `policies` in any order; cancelled ones already left out by the caller.
 */
export function zoneInForce(
  policies: readonly { effectiveFrom: Date; timezone: string }[],
  now: Date = new Date(),
): string {
  let best: { effectiveFrom: Date; timezone: string } | null = null;
  for (const p of policies) {
    const from = p.effectiveFrom.toISOString().slice(0, 10);
    if (from > zonedDayString(p.timezone, now)) continue;
    if (!best || p.effectiveFrom > best.effectiveFrom) best = p;
  }
  return safeZone(best?.timezone);
}
