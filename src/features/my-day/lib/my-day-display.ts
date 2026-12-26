import { shiftDay } from "@/shared/lib/org-day";

// Labels for My Day (40_my_day UI). Days are calendar dates, so they are
// formatted in UTC: "2026-12-27" is the 27th wherever the reader is.

const fmt = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });

/** "Sun, 27 Dec". */
export function dayLabel(day: string): string {
  return `${fmt(day, { weekday: "short" })}, ${fmt(day, { day: "numeric" })} ${fmt(day, { month: "short" })}`;
}

/** "from yesterday", "from Friday" within a week, else "from 18 Dec". */
export function carryFromLabel(fromDate: string, today: string): string {
  if (fromDate === shiftDay(today, -1)) return "from yesterday";
  if (fromDate >= shiftDay(today, -6)) return `from ${fmt(fromDate, { weekday: "long" })}`;
  return `from ${fmt(fromDate, { day: "numeric" })} ${fmt(fromDate, { month: "short" })}`;
}

/** "Carry over 3 from yesterday?" */
export function carryOverPrompt(count: number, fromDate: string, today: string): string {
  return `Carry over ${count} from ${carryFromLabel(fromDate, today).slice(5)}?`;
}

/** "3 of 5 done". */
export function progressLabel(done: number, total: number): string {
  return `${done} of ${total} done`;
}

/** A due date as "Dec 27", or "Today" for today's. */
export function dueLabel(dueDate: string, today: string): string {
  if (dueDate === today) return "Today";
  return `${fmt(dueDate, { month: "short" })} ${fmt(dueDate, { day: "numeric" })}`;
}
