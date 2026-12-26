// Team timesheets' arithmetic (38_timesheet_approvals BR-16, BR-18), kept pure
// so the rules are tested without a database.

export type TeamStatus = "NOT_STARTED" | "DRAFT" | "SUBMITTED" | "RETURNED" | "APPROVED";

/**
 * BR-16: overdue = the deadline has passed and the week still needs its owner
 * (not started, a draft, or returned to them).
 */
export function isOverdue(status: TeamStatus, deadlinePassed: boolean): boolean {
  return deadlinePassed && (status === "NOT_STARTED" || status === "DRAFT" || status === "RETURNED");
}

/**
 * BR-18: the tiles count the whole scope, not the page. Not submitted = no
 * timesheet or a draft, so Not submitted + Waiting + Returned + Approved =
 * People. Overdue is BR-16's rule over the same people — past the deadline
 * and still with their owner, returned weeks included — so the tile and the
 * rows' Overdue chips count the same weeks (audit T-14).
 */
export function teamSummary(
  people: number,
  byStatus: ReadonlyMap<string, number>,
  deadlinePassed: boolean,
): { people: number; notSubmitted: number; overdue: number; waiting: number; returned: number; approved: number } {
  const waiting = byStatus.get("SUBMITTED") ?? 0;
  const returned = byStatus.get("RETURNED") ?? 0;
  const approved = byStatus.get("APPROVED") ?? 0;
  const notSubmitted = Math.max(0, people - waiting - returned - approved);
  return { people, notSubmitted, overdue: deadlinePassed ? notSubmitted + returned : 0, waiting, returned, approved };
}
