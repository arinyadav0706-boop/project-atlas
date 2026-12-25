// Display formatting for the timesheet screen. Presentation only — the
// stored unit is always integer minutes (ADR-0030).

import { formatDuration } from "@/features/time-tracking/lib/duration";

// Date-only labels are built from fixed tables rather than toLocaleDateString:
// Node's and the browser's ICU data disagree on punctuation ("Mon 9 Nov" vs
// "Mon, 9 Nov"), and a server-rendered label that differs from the client's
// is a hydration error.
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function minutesLabel(minutes: number): string {
  return minutes === 0 ? "—" : formatDuration(minutes);
}

// For the cell editor: what the person sees when they start typing.
export function minutesInput(minutes: number): string {
  if (minutes === 0) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}` : `${h}:${String(m).padStart(2, "0")}`;
}

function parts(date: string): { weekday: string; day: number; month: string; year: number } {
  const d = new Date(`${date}T00:00:00.000Z`);
  return {
    weekday: WEEKDAYS[d.getUTCDay()]!,
    day: d.getUTCDate(),
    month: MONTHS[d.getUTCMonth()]!,
    year: d.getUTCFullYear(),
  };
}

export function dayHeading(date: string): { weekday: string; day: string } {
  const p = parts(date);
  return { weekday: p.weekday, day: `${p.day} ${p.month}` };
}

export function dayLong(date: string): string {
  const p = parts(date);
  return `${p.weekday}, ${p.day} ${p.month}`;
}

export function periodLabel(start: string, end: string): string {
  const s = parts(start);
  const e = parts(end);
  return `${s.weekday}, ${s.day} ${s.month} – ${e.weekday}, ${e.day} ${e.month} ${e.year}`;
}

// The two labels below use the VIEWER's clock, so they are only rendered in
// the browser (see useIsClient); the server never formats them.
// "Mon, 23 Nov, 11:00" in the viewer's own clock, plus how far away it is.
export function deadlineLabel(dueAtIso: string, now: Date = new Date()): { when: string; relative: string; overdue: boolean } {
  const due = new Date(dueAtIso);
  const when = `${due.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}, ${due.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
  const ms = due.getTime() - now.getTime();
  const days = Math.round(Math.abs(ms) / 86_400_000);
  const hours = Math.round(Math.abs(ms) / 3_600_000);
  const span = days >= 1 ? `${days} day${days === 1 ? "" : "s"}` : `${hours} hour${hours === 1 ? "" : "s"}`;
  return ms >= 0 ? { when, relative: `due in ${span}`, overdue: false } : { when, relative: `overdue by ${span}`, overdue: true };
}

export function percent(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—";
}

export function dateTimeLabel(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}, ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}

// ── Approvals inbox and Team (Stitch 29) ─────────────────────────────────────

/** "40h", "12h 30m"; an empty week reads "0h" beside its expected hours. */
export function hoursLabel(minutes: number): string {
  return minutes === 0 ? "0h" : formatDuration(minutes);
}

/** A Team day cell: "8:00", "8:30"; nothing logged is "—". */
export function clockLabel(minutes: number): string {
  if (minutes === 0) return "—";
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

/** A week group's heading: "Mon 9 – Sun 15 Nov 2026", or "Mon 30 Nov – Sun 6 Dec 2026". */
export function weekRangeLabel(start: string, end: string): string {
  const s = parts(start);
  const e = parts(end);
  const head = s.month === e.month ? `${s.weekday} ${s.day}` : `${s.weekday} ${s.day} ${s.month}`;
  return `${head} – ${e.weekday} ${e.day} ${e.month} ${e.year}`;
}

/** The Decided list's WEEK column: "9–15 Nov", or "30 Nov–6 Dec". */
export function weekShortLabel(start: string, end: string): string {
  const s = parts(start);
  const e = parts(end);
  return s.month === e.month ? `${s.day}–${e.day} ${e.month}` : `${s.day} ${s.month}–${e.day} ${e.month}`;
}

/** A Team column head: "MON 9". */
export function dayColumnLabel(date: string): string {
  const p = parts(date);
  return `${p.weekday.toUpperCase()} ${p.day}`;
}

/**
 * "Mon 16 Nov, 10:40" in the viewer's own timezone. Built by hand for the same
 * reason as `parts`; call it only once mounted (useIsClient), since the server
 * can't know the viewer's timezone.
 */
export function stampLabel(iso: string): string {
  const d = new Date(iso);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}, ${hh}:${mm}`;
}

/** The end of a week from its start, for labels: the period is always seven days. */
export function weekEndOf(start: string): string {
  const d = new Date(`${start}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 6);
  return d.toISOString().slice(0, 10);
}

/** "Mon 23 Nov 2026": a policy's effective date (Stitch 30e/30g). */
export function dateLabel(date: string): string {
  const p = parts(date);
  return `${p.weekday} ${p.day} ${p.month} ${p.year}`;
}
