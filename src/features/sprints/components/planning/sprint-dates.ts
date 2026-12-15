// Sprint dates as the Backlog shows and edits them (Stitch 08/09). A plain
// module: no React, so the card, the dialogs and tests share it.

const DAY_MS = 24 * 60 * 60 * 1000;
const SHORT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

/** "9 Nov – 18 Nov", or "No dates". */
export function sprintRange(startIso: string | null, endIso: string | null): string {
  if (startIso && endIso) return `${SHORT.format(new Date(startIso))} – ${SHORT.format(new Date(endIso))}`;
  if (startIso) return `Starts ${SHORT.format(new Date(startIso))}`;
  if (endIso) return `Ends ${SHORT.format(new Date(endIso))}`;
  return "No dates";
}

function midnight(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Whole days from today to the end day; negative once it has passed. */
export function daysUntil(endIso: string, now: Date = new Date()): number {
  return Math.round((midnight(new Date(endIso)).getTime() - midnight(now).getTime()) / DAY_MS);
}

/** "3 days left", "Ends today", "2 days over" — an active sprint's clock. */
export function timeLeft(endIso: string, now: Date = new Date()): { text: string; over: boolean } {
  const days = daysUntil(endIso, now);
  if (days > 1) return { text: `${days} days left`, over: false };
  if (days === 1) return { text: "1 day left", over: false };
  if (days === 0) return { text: "Ends today", over: false };
  return { text: `${-days} ${days === -1 ? "day" : "days"} over`, over: true };
}

/** A date input's value ("2026-11-19") for an ISO time, in local time. */
export function toDayInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local midnight of a date input's day, as ISO for the API. */
export function fromDayInput(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y!, m! - 1, d!).toISOString();
}

/** The end day of an n-week sprint: 19 Nov + 2 weeks ends on 2 Dec (Stitch 09a). */
export function endAfterWeeks(startDay: string, weeks: number): string {
  const [y, m, d] = startDay.split("-").map(Number);
  return toDayInput(new Date(y!, m! - 1, d! + weeks * 7 - 1).toISOString());
}

/** The chip a pair of days matches: 1, 2 or 3 weeks, else Custom (null). */
export function weeksBetween(startDay: string, endDay: string): number | null {
  if (!startDay || !endDay) return null;
  for (const weeks of [1, 2, 3]) if (endAfterWeeks(startDay, weeks) === endDay) return weeks;
  return null;
}

export function todayInput(now: Date = new Date()): string {
  return toDayInput(now.toISOString());
}
