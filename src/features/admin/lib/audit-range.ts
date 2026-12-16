// The Audit log's From–To filter (ADR-0081 §4).
//
// A person picks days, and a day is the viewer's day: "the 17th" in Mumbai
// starts at 18:30 UTC on the 16th. So a `YYYY-MM-DD` is read in the viewer's
// zone, and `to` covers its whole day. A full date-time is taken as given, as
// the API always did.

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** True for a zone `Intl` knows. */
export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** How far `tz` is ahead of UTC at `instant`, in ms. */
function offsetAt(instant: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The instant `day` (YYYY-MM-DD) begins in `tz`. */
export function startOfDayIn(day: string, tz: string): Date {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const utcMidnight = Date.UTC(y, m - 1, d);
  // Twice: the offset at the first guess can differ across a DST change.
  let guess = utcMidnight - offsetAt(new Date(utcMidnight), tz);
  guess = utcMidnight - offsetAt(new Date(guess), tz);
  return new Date(guess);
}

/** `YYYY-MM-DD` plus one calendar day. */
function nextDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

export interface AuditRange {
  /** Inclusive. */
  from?: Date;
  /** Inclusive — a date-time `to`. */
  to?: Date;
  /** Exclusive — the start of the day after a day `to`. */
  before?: Date;
}

/** Turns the query's `from`/`to` (a day or a date-time) into instants. */
export function auditRange(input: { from?: string; to?: string; tz?: string }): AuditRange {
  const tz = input.tz && isTimeZone(input.tz) ? input.tz : "UTC";
  const range: AuditRange = {};
  if (input.from) {
    range.from = DAY.test(input.from) ? startOfDayIn(input.from, tz) : new Date(input.from);
  }
  if (input.to) {
    if (DAY.test(input.to)) range.before = startOfDayIn(nextDay(input.to), tz);
    else range.to = new Date(input.to);
  }
  return range;
}
