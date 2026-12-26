// Pure timesheet rules (37_timesheets BR-10, BR-13–16, BR-24). No I/O: the
// service gathers the inputs, these decide, and unit tests pin each rule.

import { addDays, weekday, type IsoDate } from "@/features/timesheets/lib/period";

// ── Billable (BR-10) ─────────────────────────────────────────────────────────

export interface BillableInputs {
  override: boolean | null;
  issueDefault: boolean | null;
  activityDefault: boolean | null;
  projectDefault: boolean | null;
  clientDefault: boolean | null;
  policyDefault: boolean;
}

// Row override → issue or activity → project → client → policy. A row is an
// issue or an activity, never both, so at most one of those two is set.
export function resolveBillable(i: BillableInputs): boolean {
  return (
    i.override ??
    i.issueDefault ??
    i.activityDefault ??
    i.projectDefault ??
    i.clientDefault ??
    i.policyDefault
  );
}

// ── Expected minutes per day (BR-13, BR-14) ─────────────────────────────────

export type DayKind = "WORKING" | "WEEKEND" | "HOLIDAY" | "LEAVE";

export interface DayPlan {
  date: IsoDate;
  kind: DayKind;
  label: string | null;
  expectedMinutes: number;
}

export interface ExpectedInputs {
  days: IsoDate[];
  weekStartDay: number;
  workingMinutesPerDay: number;
  workingDaysPerWeek: number;
  hrConnected: boolean;
  holidays: ReadonlyMap<IsoDate, string>;
  // Approved leave per day, in minutes.
  leave: ReadonlyMap<IsoDate, { minutes: number; type: string }>;
}

// The first `workingDaysPerWeek` days of each week (counted from the policy's
// week start) are working days — the Workload basis (ADR-0034). Holidays and
// leave reduce them only when HR is connected; until then they are not even
// shown, because a holiday nobody synced is a holiday we cannot vouch for.
export function planDays(i: ExpectedInputs): DayPlan[] {
  return i.days.map((date) => {
    const dayIndex = (weekday(date) - i.weekStartDay + 7) % 7;
    if (dayIndex >= i.workingDaysPerWeek) {
      return { date, kind: "WEEKEND", label: null, expectedMinutes: 0 };
    }
    if (i.hrConnected) {
      const holiday = i.holidays.get(date);
      if (holiday !== undefined) return { date, kind: "HOLIDAY", label: holiday, expectedMinutes: 0 };
      const leave = i.leave.get(date);
      if (leave) {
        return {
          date,
          kind: "LEAVE",
          label: leave.type,
          expectedMinutes: Math.max(0, i.workingMinutesPerDay - leave.minutes),
        };
      }
    }
    return { date, kind: "WORKING", label: null, expectedMinutes: i.workingMinutesPerDay };
  });
}

// BR-15: a flag, never a block. Null threshold = the organization's day.
/**
 * Expected time, one definition for every surface (36 BR-8, audit T-1): the
 * week's figure — frozen at submit when it was submitted (37 BR-16) — and the
 * part of it due by today, which is what logged time can fairly be compared
 * with mid-week. A past period's to-date is its whole figure.
 */
export function expectedFigures(
  plan: readonly DayPlan[],
  today: IsoDate,
  frozenAtSubmit: number | null,
): { weekMinutes: number; toDateMinutes: number } {
  const planned = plan.reduce((s, p) => s + p.expectedMinutes, 0);
  const weekMinutes = frozenAtSubmit ?? planned;
  const last = plan.at(-1)?.date;
  if (last !== undefined && last <= today) return { weekMinutes, toDateMinutes: weekMinutes };
  const toDate = plan.filter((p) => p.date <= today).reduce((s, p) => s + p.expectedMinutes, 0);
  return { weekMinutes, toDateMinutes: Math.min(toDate, weekMinutes) };
}

/** Minutes over the day's overtime threshold (37 BR-19); 0 when not over. */
export function overtimeMinutes(
  dayTotal: number,
  overtimeDailyMinutes: number | null,
  workingMinutesPerDay: number,
): number {
  return Math.max(0, dayTotal - (overtimeDailyMinutes ?? workingMinutesPerDay));
}

export function isOvertime(
  dayTotal: number,
  overtimeDailyMinutes: number | null,
  workingMinutesPerDay: number,
): boolean {
  return dayTotal > (overtimeDailyMinutes ?? workingMinutesPerDay);
}

// ── Submit problems (BR-24) ──────────────────────────────────────────────────

export type ProblemCode =
  | "NOTE_REQUIRED"
  | "PROJECT_REQUIRED"
  | "CLIENT_REQUIRED"
  | "DAY_OVER_24H"
  | "EMPTY_WEEK";

export interface Problem {
  code: ProblemCode;
  message: string;
  rowId: string | null;
  date: IsoDate | null;
}

export interface ProblemRow {
  id: string;
  label: string;
  isActivity: boolean;
  billable: boolean;
  activityNotesRequired: boolean;
  requiresProject: boolean;
  requiresClient: boolean;
  hasProject: boolean;
  hasClient: boolean;
  cells: { date: IsoDate; minutes: number; notes: (string | null)[] }[];
}

export interface ProblemInputs {
  rows: ProblemRow[];
  notesRequired: "NONE" | "BILLABLE" | "ALL";
  // On once the organization has an active client (39 BR-17, ADR-0084 §4.4).
  enforceClientRequirement: boolean;
}

const DAY_LIMIT = 1440;

// Built from fixed tables, not toLocaleDateString: ICU data differs between
// machines (CI on Linux printed "Tue 17 Nov" where macOS printed "Tue, 17
// Nov"), and these messages are compared in tests and shown to people.
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function shortDate(date: IsoDate): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export function findProblems(i: ProblemInputs): Problem[] {
  const out: Problem[] = [];
  const dayTotals = new Map<IsoDate, number>();
  let total = 0;

  for (const row of i.rows) {
    const rowMinutes = row.cells.reduce((s, c) => s + c.minutes, 0);
    total += rowMinutes;
    for (const c of row.cells) dayTotals.set(c.date, (dayTotals.get(c.date) ?? 0) + c.minutes);

    if (row.isActivity && rowMinutes > 0) {
      if (row.requiresProject && !row.hasProject) {
        out.push({
          code: "PROJECT_REQUIRED",
          message: `${row.label} → select a project for this activity`,
          rowId: row.id,
          date: null,
        });
      }
      if (i.enforceClientRequirement && row.requiresClient && !row.hasClient) {
        out.push({
          code: "CLIENT_REQUIRED",
          message: `${row.label} → select a client for this activity`,
          rowId: row.id,
          date: null,
        });
      }
    }

    const noteNeeded =
      row.activityNotesRequired ||
      i.notesRequired === "ALL" ||
      (i.notesRequired === "BILLABLE" && row.billable);
    if (noteNeeded) {
      for (const c of row.cells) {
        if (c.minutes > 0 && c.notes.some((n) => !n || !n.trim())) {
          out.push({
            code: "NOTE_REQUIRED",
            message: `${row.label} → ${shortDate(c.date)}`,
            rowId: row.id,
            date: c.date,
          });
        }
      }
    }
  }

  for (const [date, minutes] of [...dayTotals].sort(([a], [b]) => a.localeCompare(b))) {
    if (minutes > DAY_LIMIT) {
      out.push({ code: "DAY_OVER_24H", message: `${shortDate(date)} totals more than 24h`, rowId: null, date });
    }
  }

  if (total === 0) {
    out.push({ code: "EMPTY_WEEK", message: "Nothing is logged this week", rowId: null, date: null });
  }
  return out;
}

export function periodEndFor(periodStart: IsoDate): IsoDate {
  return addDays(periodStart, 6);
}
