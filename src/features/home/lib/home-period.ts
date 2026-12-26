import { MS_PER_DAY, addDays, startOfDay, startOfWeek, toDayString } from "@/shared/lib/day";
import { zonedDayStart, zonedToday } from "@/shared/lib/org-day";

// Home's period switch (02_home BR-18, ADR-0067 §3). Pure, on the
// organization's days (ADR-0095), so the Due card and the Issues filter it
// links to (`due=THIS_WEEK`) count the same days.

export const HOME_PERIODS = ["week", "sprint", "30d"] as const;
export type HomePeriod = (typeof HOME_PERIODS)[number];

export function parsePeriod(value: unknown): HomePeriod {
  return HOME_PERIODS.find((p) => p === value) ?? "week";
}

export interface PeriodWindows {
  /**
   * Open issues due in [dueFrom, dueBefore) count as due. Overdue work before
   * the window is its own figure (12_Metrics, decided 2026-12-26). DAYS
   * (midnight UTC of the date), compared with due dates.
   */
  dueFrom: Date;
  dueBefore: Date;
  /** Completed: [from, now]. An INSTANT — the moment the org day began. */
  completedFrom: Date;
  /** The window Completed is compared with: [previousFrom, previousTo). Instants. */
  previousFrom: Date;
  previousTo: Date;
  /** Org days of the Completed window, oldest first — the sparkline's x-axis. */
  days: string[];
}

/**
 * The windows for `period` at `now`, on the organization's clock (ADR-0095):
 * "this week" is the org's Monday to Sunday, and Completed counts from the
 * moment the org's Monday began, not UTC's. "sprint" without a sprint falls
 * back to "week": the switch disables that option, so this only guards a
 * hand-typed URL.
 */
export function periodWindows(
  period: HomePeriod,
  now: Date,
  sprint: { startDate: Date; endDate: Date } | null,
  timeZone: string,
): PeriodWindows {
  const today = zonedToday(timeZone, now);
  const at = (day: Date) => zonedDayStart(day, timeZone);
  if (period === "sprint" && sprint) {
    const from = startOfDay(sprint.startDate);
    const began = at(from);
    const span = Math.max(now.getTime() - began.getTime(), 0);
    return {
      dueFrom: from,
      dueBefore: addDays(startOfDay(sprint.endDate), 1),
      completedFrom: began,
      // The same length of time, ending where the sprint began.
      previousFrom: new Date(began.getTime() - span),
      previousTo: began,
      days: dayRange(from, today),
    };
  }
  if (period === "30d") {
    // Thirty whole org days ending today, the sparkline's own days.
    const from = addDays(today, -29);
    return {
      // Today and the 30 days after it.
      dueFrom: today,
      dueBefore: addDays(today, 31),
      completedFrom: at(from),
      previousFrom: at(addDays(from, -30)),
      previousTo: at(from),
      days: dayRange(from, today),
    };
  }
  const monday = startOfWeek(today);
  const elapsed = now.getTime() - at(today).getTime();
  return {
    // Monday to the end of Sunday (12_Metrics "Due this week").
    dueFrom: monday,
    dueBefore: addDays(monday, 7),
    completedFrom: at(monday),
    // Last week, Monday up to the same weekday and time.
    previousFrom: at(addDays(monday, -7)),
    previousTo: new Date(at(addDays(today, -7)).getTime() + elapsed),
    days: dayRange(monday, today),
  };
}

function dayRange(from: Date, to: Date): string[] {
  const days: string[] = [];
  for (let t = startOfDay(from).getTime(); t <= startOfDay(to).getTime(); t += MS_PER_DAY) {
    days.push(toDayString(new Date(t)));
  }
  return days;
}
