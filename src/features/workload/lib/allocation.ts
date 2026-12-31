// Where one issue's remaining effort lands on the By week grid (21_workload
// BR-13, ADR-0035). The grid sums these per person; a cell's issue list
// (BR-22) reads the same allocation per issue. One function for both is what
// makes the listed shares add up to the cell rather than merely agree with it.
import { distributeAcrossWeeks } from "@/features/scheduling/lib/distribute";
import { resolveWindow } from "@/features/scheduling/lib/resolve-window";

/** The date-bearing part of an issue. Not the Prisma type: scheduling stays schema-free. */
export interface DatedIssue {
  dueDate: Date | null;
  sprint: { startDate: Date | null; endDate: Date | null } | null;
}

export interface IssueAllocation {
  overdue: number;
  /** One entry per horizon week. */
  weeks: number[];
  later: number;
  unscheduled: number;
  /** Placed from the sprint's dates rather than the issue's own (BR-15). */
  inferred: boolean;
}

/** One column of the grid: what a cell's `week` query names. */
export type GridColumn =
  | { kind: "overdue" }
  | { kind: "week"; index: number }
  | { kind: "later" }
  | { kind: "unscheduled" }
  // The Total column (BR-23): every column at once.
  | { kind: "total" };

export function allocateIssue(
  issue: DatedIssue,
  remaining: number,
  horizon: Date[],
  now: Date,
  daysPerWeek: number,
): IssueAllocation {
  const none: IssueAllocation = {
    overdue: 0,
    weeks: horizon.map(() => 0),
    later: 0,
    unscheduled: 0,
    inferred: false,
  };
  const window = resolveWindow(
    {
      // Chain rule 1 is dormant: `Issue.startDate` does not exist (WL-4). When
      // it does, this is the only line in the feature that changes.
      startDate: null,
      dueDate: issue.dueDate,
      sprintStartDate: issue.sprint?.startDate ?? null,
      sprintEndDate: issue.sprint?.endDate ?? null,
    },
    now,
  );

  if (window.kind === "UNSCHEDULED") return { ...none, unscheduled: remaining };

  const inferred = window.source === "SPRINT_DATES";
  if (window.kind === "OVERDUE") return { ...none, overdue: remaining, inferred };

  const spread = distributeAcrossWeeks(window, remaining, horizon, daysPerWeek);
  return { ...none, weeks: spread.weeks, later: spread.later, inferred };
}

export function minutesIn(allocation: IssueAllocation, column: GridColumn): number {
  switch (column.kind) {
    case "overdue":
      return allocation.overdue;
    case "week":
      return allocation.weeks[column.index] ?? 0;
    case "later":
      return allocation.later;
    case "unscheduled":
      return allocation.unscheduled;
    case "total":
      // Summed from the columns rather than taken as `remaining`, so the Total
      // list adds up to what the grid's cells add up to (BR-14).
      return (
        allocation.overdue +
        allocation.weeks.reduce((sum, m) => sum + m, 0) +
        allocation.later +
        allocation.unscheduled
      );
  }
}
