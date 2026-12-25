import { addDays, periodStartFor, type IsoDate } from "@/features/timesheets/lib/period";
import { minutesLabel } from "@/features/timesheets/lib/format";
import type {
  PolicyChangeLineDto,
  PolicyHistoryState,
  PolicyValuesDto,
} from "@/features/timesheets/types/timesheet-admin.types";

// Pure rules for the effective-dated policy (39 BR-18..BR-25, ADR-0084 §5).

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export interface DatedPolicy {
  id: string;
  effectiveFrom: IsoDate;
}

/** The policy in force on `today`: the last live row starting on or before it. */
export function inForce<T extends DatedPolicy>(live: T[], today: IsoDate): T | null {
  let found: T | null = null;
  for (const p of [...live].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))) {
    if (p.effectiveFrom <= today) found = p;
  }
  return found;
}

/** The one live row after today, if any (BR-19: at most one). */
export function scheduled<T extends DatedPolicy>(live: T[], today: IsoDate): T | null {
  return live.filter((p) => p.effectiveFrom > today).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))[0] ?? null;
}

/**
 * A change saved today starts the next period under the policy in force
 * (BR-19), never inside the current one.
 */
export function nextEffectiveFrom(current: { effectiveFrom: IsoDate; weekStartDay: number }, today: IsoDate): IsoDate {
  const start = periodStartFor(today, current.weekStartDay);
  return addDays(start < current.effectiveFrom ? current.effectiveFrom : start, 7);
}

/**
 * The one period of a different length a new week start produces (BR-23,
 * ADR-0059 Q16): it runs from the change to the day before the first new
 * week start. Null when the change starts on a new week start.
 */
export function transitionPeriod(effectiveFrom: IsoDate, newWeekStartDay: number): { start: IsoDate; end: IsoDate; days: number } | null {
  const start = periodStartFor(effectiveFrom, newWeekStartDay);
  if (start === effectiveFrom) return null;
  const end = addDays(start, 6);
  const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${effectiveFrom}T00:00:00Z`)) / 86_400_000) + 1;
  return { start: effectiveFrom, end, days };
}

const NOTES: Record<PolicyValuesDto["notesRequired"], string> = {
  NONE: "None",
  BILLABLE: "Billable lines",
  ALL: "All lines",
};
const RELATIONS: Record<PolicyValuesDto["approverRelations"][number], string> = {
  REPORTING: "Reporting manager",
  FUNCTIONAL: "Functional manager",
  PROJECT: "Project lead",
};

const onOff = (v: boolean) => (v ? "On" : "Off");

/** Each field as the Policy tab and the history read it. */
export function describe(field: keyof PolicyValuesDto, v: PolicyValuesDto, workingMinutesPerDay: number): string {
  switch (field) {
    case "timezone":
      return v.timezone;
    case "weekStartDay":
      return WEEKDAYS[v.weekStartDay] ?? "";
    case "dueWeekday":
      return WEEKDAYS[v.dueWeekday] ?? "";
    case "dueTime":
      return v.dueTime;
    case "autoLockOnApproval":
      return onOff(v.autoLockOnApproval);
    case "lockAfterDays":
      return v.lockAfterDays === null ? "Off" : `${v.lockAfterDays} days`;
    case "overtimeDailyMinutes":
      return v.overtimeDailyMinutes === null
        ? `The working day (${minutesLabel(workingMinutesPerDay)})`
        : minutesLabel(v.overtimeDailyMinutes);
    case "notesRequired":
      return NOTES[v.notesRequired];
    case "defaultBillable":
      return v.defaultBillable ? "Billable" : "Non-billable";
    case "employeesMayOverrideBillable":
      return v.employeesMayOverrideBillable ? "Yes" : "No";
    case "approverRelations":
      return v.approverRelations.map((r) => RELATIONS[r]).join(", ");
    case "approvalMode":
      return v.approvalMode === "SEQUENTIAL" ? "One after another" : "All at once";
  }
}

export const FIELD_LABELS: Record<keyof PolicyValuesDto, string> = {
  timezone: "Time zone",
  weekStartDay: "Week starts on",
  dueWeekday: "Deadline day",
  dueTime: "Deadline time",
  autoLockOnApproval: "Lock a week when it's approved",
  lockAfterDays: "Lock weeks older than",
  overtimeDailyMinutes: "Overtime above",
  notesRequired: "Notes required",
  defaultBillable: "Default billable",
  employeesMayOverrideBillable: "People may change billable",
  approverRelations: "Approvers",
  approvalMode: "Approval order",
};

const FIELDS = Object.keys(FIELD_LABELS) as (keyof PolicyValuesDto)[];

function same(a: PolicyValuesDto, b: PolicyValuesDto, f: keyof PolicyValuesDto): boolean {
  if (f === "approverRelations") {
    return [...a.approverRelations].sort().join() === [...b.approverRelations].sort().join();
  }
  return a[f] === b[f];
}

/** The values that differ, from → to (BR-18 banner, BR-25 history). */
export function diffPolicies(prev: PolicyValuesDto, next: PolicyValuesDto, workingMinutesPerDay: number): PolicyChangeLineDto[] {
  return FIELDS.filter((f) => !same(prev, next, f)).map((f) => ({
    field: f,
    label: FIELD_LABELS[f],
    from: describe(f, prev, workingMinutesPerDay),
    to: describe(f, next, workingMinutesPerDay),
  }));
}

export function historyState(row: { id: string; effectiveFrom: IsoDate; cancelled: boolean }, current: DatedPolicy | null, today: IsoDate): PolicyHistoryState {
  if (row.cancelled) return "CANCELLED";
  if (row.effectiveFrom > today) return "SCHEDULED";
  return current && current.id === row.id ? "IN_FORCE" : "ENDED";
}
