import { MS_PER_DAY, addDays, startOfDay, startOfWeek, toDayString } from "@/shared/lib/day";

// Home's period switch (02_home BR-18, ADR-0067 §3). Pure, UTC days, so the
// Due card and the Issues filter it links to (`due=THIS_WEEK`) count the
// same days.

export const HOME_PERIODS = ["week", "sprint", "30d"] as const;
export type HomePeriod = (typeof HOME_PERIODS)[number];

export function parsePeriod(value: unknown): HomePeriod {
  return HOME_PERIODS.find((p) => p === value) ?? "week";
}

export interface PeriodWindows {
  /**
   * Open issues due in [dueFrom, dueBefore) count as due. Overdue work before
   * the window is its own figure (12_Metrics, decided 2026-12-26).
   */
  dueFrom: Date;
  dueBefore: Date;
  /** Completed: [from, now]. */
  completedFrom: Date;
  /** The window Completed is compared with: [previousFrom, previousTo). */
  previousFrom: Date;
  previousTo: Date;
  /** UTC days of the Completed window, oldest first — the sparkline's x-axis. */
  days: string[];
}

/**
 * The windows for `period` at `now`. "sprint" without a sprint falls back to
 * "week": the switch disables that option, so this only guards a hand-typed URL.
 */
export function periodWindows(
  period: HomePeriod,
  now: Date,
  sprint: { startDate: Date; endDate: Date } | null,
): PeriodWindows {
  const today = startOfDay(now);
  const elapsed = now.getTime() - today.getTime();
  if (period === "sprint" && sprint) {
    const from = startOfDay(sprint.startDate);
    const span = Math.max(now.getTime() - from.getTime(), 0);
    return {
      dueFrom: from,
      dueBefore: addDays(startOfDay(sprint.endDate), 1),
      completedFrom: from,
      // The same length of time, ending where the sprint began.
      previousFrom: new Date(from.getTime() - span),
      previousTo: from,
      days: dayRange(from, today),
    };
  }
  if (period === "30d") {
    const from = new Date(now.getTime() - 30 * MS_PER_DAY);
    return {
      // Today and the 30 days after it.
      dueFrom: today,
      dueBefore: addDays(today, 31),
      completedFrom: from,
      previousFrom: new Date(from.getTime() - 30 * MS_PER_DAY),
      previousTo: from,
      days: dayRange(addDays(today, -29), today),
    };
  }
  const monday = startOfWeek(today);
  const lastMonday = addDays(monday, -7);
  return {
    // Monday to the end of Sunday (12_Metrics "Due this week").
    dueFrom: monday,
    dueBefore: addDays(monday, 7),
    completedFrom: monday,
    // Last week, Monday up to the same weekday and time.
    previousFrom: lastMonday,
    previousTo: new Date(addDays(today, -7).getTime() + elapsed),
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
