// "Today" is the organization's day (ADR-0093 §2, the rule ADR-0095 makes
// app-wide): the calendar date in the organization's time zone, which is the
// timesheet policy's zone, or UTC without one. Pure; the zone itself is read
// by the caller's repository.
//
// A day travels as `YYYY-MM-DD` and is stored as a Postgres DATE (midnight UTC
// in a JS Date), so it never shifts with the server's or the reader's clock.

export type IsoDay = string;

export const FALLBACK_TIME_ZONE = "UTC";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar date in `YYYY-MM-DD` form ("2026-02-30" is not). */
export function isIsoDay(value: string): value is IsoDay {
  if (!ISO_DAY.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** A zone Intl knows; anything else falls back to UTC rather than throwing mid-request. */
export function safeTimeZone(timeZone: string | null | undefined): string {
  if (!timeZone) return FALLBACK_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return timeZone;
  } catch {
    return FALLBACK_TIME_ZONE;
  }
}

/** The calendar date in `timeZone` at `now`. */
export function orgDay(timeZone: string | null | undefined, now: Date = new Date()): IsoDay {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTimeZone(timeZone),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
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

function offsetMinutesAt(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
  return Math.round((asUtc - Math.floor(instant / 1000) * 1000) / 60_000);
}

/**
 * The instant local midnight starts `day` in `timeZone`. Two passes, so a day
 * that starts next to a DST change still lands on the right offset; a day is
 * therefore 23 or 25 hours long there, never "24 hours from midnight".
 */
export function dayStart(day: IsoDay, timeZone: string | null | undefined): Date {
  const zone = safeTimeZone(timeZone);
  const wall = dayToDate(day).getTime();
  let guess = wall - offsetMinutesAt(wall, zone) * 60_000;
  guess = wall - offsetMinutesAt(guess, zone) * 60_000;
  return new Date(guess);
}

/** `[start, end)` instants of `day` in `timeZone`. */
export function dayBounds(day: IsoDay, timeZone: string | null | undefined): { start: Date; end: Date } {
  return { start: dayStart(day, timeZone), end: dayStart(shiftDay(day, 1), timeZone) };
}
