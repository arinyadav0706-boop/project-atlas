import { addDays, startOfWeek, toDayString } from "@/shared/lib/day";
import { zonedDayStart, zonedDayString } from "@/shared/lib/org-day";
import type { IssueStatusDto } from "@/features/issues/types/issue.types";

// Throughput and cycle time (12_Metrics §5, §13; ADR-0092). Pure: the
// repository returns one row per finished issue and the arithmetic lives here,
// so the per-project Cycle time card and the Delivery page share it.

export const MS_PER_DAY = 86_400_000;

/** The time ranges the Delivery page offers, in weeks (11_reports BR-10). */
export const DELIVERY_RANGES = [4, 12, 26] as const;
export type DeliveryRange = (typeof DELIVERY_RANGES)[number];
export const DEFAULT_DELIVERY_RANGE: DeliveryRange = 12;

export interface DeliveryWeek {
  /** Monday, YYYY-MM-DD. */
  start: string;
  /** Sunday, YYYY-MM-DD: the `completedTo` of the week's list, both days included. */
  end: string;
  /** The week containing today: still filling up, so it never sets the average. */
  partial: boolean;
}

/**
 * `count` weeks ending with the one containing `today` (the organization's day,
 * ADR-0095), oldest first. Each week's instants are read in the same zone
 * (`weeksWindow`, `weekIndexOf`) as the issue list's `completedFrom`/
 * `completedTo`, so a week's bar and the list it opens cover the same instants.
 */
export function deliveryWeeks(today: Date, count: number): DeliveryWeek[] {
  const current = startOfWeek(today);
  return Array.from({ length: Math.max(count, 0) }, (_, i) => {
    const start = addDays(current, (i - (count - 1)) * 7);
    return {
      start: toDayString(start),
      end: toDayString(addDays(start, 6)),
      partial: i === count - 1,
    };
  });
}

/** The instants a set of weeks covers in `timeZone`: [from, to). */
export function weeksWindow(weeks: DeliveryWeek[], timeZone: string): { from: Date; to: Date } | null {
  const first = weeks[0];
  const last = weeks.at(-1);
  if (!first || !last) return null;
  return {
    from: zonedDayStart(first.start, timeZone),
    to: zonedDayStart(addDays(new Date(`${last.end}T00:00:00.000Z`), 1), timeZone),
  };
}

/** The index of the week `at` falls in, on `timeZone`'s calendar, or -1 outside them. */
export function weekIndexOf(at: Date, weeks: DeliveryWeek[], timeZone: string): number {
  const day = zonedDayString(timeZone, at);
  return weeks.findIndex((w) => w.start <= day && day <= w.end);
}

export interface CycleTimeStats {
  /** Issues measured: Done now, finished in the window, with a recorded start. */
  sampleSize: number;
  meanDays: number | null;
  /** The middle value; the middle pair's mean for an even sample. */
  medianDays: number | null;
  /** Nearest rank: 85% of the sample finished within this many days. */
  p85Days: number | null;
}

const days = (ms: number) => Math.round((ms / MS_PER_DAY) * 10) / 10;

/** 12_Metrics §5. An empty sample is null throughout, never zero. */
export function cycleTimeStats(durationsMs: number[]): CycleTimeStats {
  const n = durationsMs.length;
  if (n === 0) return { sampleSize: 0, meanDays: null, medianDays: null, p85Days: null };
  const sorted = [...durationsMs].sort((a, b) => a - b);
  const mid = Math.floor(n / 2);
  const median = n % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  // Nearest rank, so the figure is always a duration some issue really took.
  const p85 = sorted[Math.max(Math.ceil(0.85 * n) - 1, 0)]!;
  return {
    sampleSize: n,
    meanDays: days(sorted.reduce((a, b) => a + b, 0) / n),
    medianDays: days(median),
    p85Days: days(p85),
  };
}

export interface FinishedIssue {
  resolvedAt: Date;
  /** First recorded move into an In Progress-category status; null if none. */
  startedAt: Date | null;
}

/**
 * Start → end for one finished issue, or null when it can't be measured: no
 * recorded start (straight from To do, or older than status history), or a
 * start that isn't before the end.
 */
export function cycleDurationMs(issue: FinishedIssue): number | null {
  if (!issue.startedAt) return null;
  const ms = issue.resolvedAt.getTime() - issue.startedAt.getTime();
  return ms > 0 ? ms : null;
}

export function cycleTimeOf(issues: FinishedIssue[]): CycleTimeStats & { doneCount: number } {
  const durations = issues.map(cycleDurationMs).filter((ms): ms is number => ms !== null);
  return { ...cycleTimeStats(durations), doneCount: issues.length };
}

export interface WeekDelivery extends DeliveryWeek, CycleTimeStats {
  /** Throughput: issues whose Resolved at falls in the week and that are Done now. */
  completed: number;
}

/** Throughput and cycle time per week, from the same finished issues. */
export function weeklyDelivery(issues: FinishedIssue[], weeks: DeliveryWeek[], timeZone: string): WeekDelivery[] {
  const buckets: FinishedIssue[][] = weeks.map(() => []);
  for (const issue of issues) {
    const i = weekIndexOf(issue.resolvedAt, weeks, timeZone);
    if (i >= 0) buckets[i]!.push(issue);
  }
  return weeks.map((week, i) => {
    const { doneCount, ...stats } = cycleTimeOf(buckets[i]!);
    return { ...week, ...stats, completed: doneCount };
  });
}

/** Mean throughput of the whole weeks; the week still running would drag it down. */
export function averageThroughput(weeks: WeekDelivery[]): number | null {
  const whole = weeks.filter((w) => !w.partial);
  if (whole.length === 0) return null;
  return Math.round((whole.reduce((sum, w) => sum + w.completed, 0) / whole.length) * 10) / 10;
}

// ---- Status rollup (11_reports BR-10) ----

export type OpenStatus = Exclude<IssueStatusDto, "DONE">;
export const OPEN_STATUSES: OpenStatus[] = ["TODO", "IN_PROGRESS", "IN_REVIEW"];

export interface RollupCounts {
  TODO: number;
  IN_PROGRESS: number;
  IN_REVIEW: number;
  /** Open = the three above. */
  open: number;
  /** Finished in the range: the throughput of this row. */
  done: number;
}

export const emptyCounts = (): RollupCounts => ({ TODO: 0, IN_PROGRESS: 0, IN_REVIEW: 0, open: 0, done: 0 });

/** Which row an issue lands in: its assignee's team, no team, or nobody's. */
export type TeamKey = { kind: "TEAM"; teamId: string } | { kind: "NO_TEAM" } | { kind: "UNASSIGNED" };

export function teamKeyOf(assigned: boolean, teamId: string | null): TeamKey {
  if (!assigned) return { kind: "UNASSIGNED" };
  return teamId ? { kind: "TEAM", teamId } : { kind: "NO_TEAM" };
}

export function teamKeyId(key: TeamKey): string {
  return key.kind === "TEAM" ? key.teamId : key.kind;
}

export interface RollupCell {
  projectId: string;
  team: TeamKey;
  status: IssueStatusDto;
  count: number;
}

/**
 * Sums cells into rows. Every row sums the same cells, so the project rows and
 * the team rows both add up to the same totals.
 */
export function rollup<K extends string>(cells: RollupCell[], keyOf: (cell: RollupCell) => K): Map<K, RollupCounts> {
  const rows = new Map<K, RollupCounts>();
  for (const cell of cells) {
    const key = keyOf(cell);
    const row = rows.get(key) ?? emptyCounts();
    if (cell.status === "DONE") row.done += cell.count;
    else {
      row[cell.status] += cell.count;
      row.open += cell.count;
    }
    rows.set(key, row);
  }
  return rows;
}

export function totalOf(rows: Iterable<RollupCounts>): RollupCounts {
  const total = emptyCounts();
  for (const row of rows) {
    total.TODO += row.TODO;
    total.IN_PROGRESS += row.IN_PROGRESS;
    total.IN_REVIEW += row.IN_REVIEW;
    total.open += row.open;
    total.done += row.done;
  }
  return total;
}

// ---- Links (05_UI/03 rule 11: a number opens what it counts) ----

export interface DeliveryLinkScope {
  /** The page's project filter. A project's own list is open to everyone (03_projects BR-7). */
  projectId: string | null;
  /** The page's team filter: the assignee's team, the issue list's `teamId`. */
  teamId: string | null;
}

export type DeliveryQuestion =
  | { kind: "status"; status: OpenStatus }
  | { kind: "open" }
  | { kind: "completed"; from: string; to: string };

export interface DeliveryRowScope {
  /** A project row, or the page's project filter. */
  projectId?: string | null;
  /** A team row; overrides the page's team filter. */
  team?: TeamKey | null;
}

/**
 * The issue list that holds exactly what a Delivery number counts. "No team"
 * is the list's `noTeam`, which reads the same rule as this page's team join
 * (RP-22).
 *
 * Inside one project it is that project's Issues page, which everyone can
 * read; across projects it is the Issues workspace over every active project
 * (`scope=all`, ADR-0098), the reach this page counts with, so the list holds
 * the number for everyone and not only for members of every project.
 */
export function deliveryIssuesHref(
  scope: DeliveryLinkScope,
  question: DeliveryQuestion,
  row: DeliveryRowScope = {},
): string {
  const team = row.team ?? (scope.teamId ? ({ kind: "TEAM", teamId: scope.teamId } as const) : null);
  const q = new URLSearchParams();
  if (question.kind === "status") q.set("status", question.status);
  else if (question.kind === "open") q.set("openOnly", "true");
  else {
    q.set("completedFrom", question.from);
    q.set("completedTo", question.to);
  }
  if (team?.kind === "TEAM") q.set("teamId", team.teamId);
  if (team?.kind === "NO_TEAM") q.set("noTeam", "true");
  if (team?.kind === "UNASSIGNED") q.set("unassigned", "true");
  const projectId = row.projectId ?? scope.projectId;
  if (projectId) {
    // Grouped by status, a "completed" list would be a single Done group.
    if (question.kind === "completed") q.set("group", "none");
    return `/projects/${projectId}/issues?${q.toString()}`;
  }
  q.set("scope", "all");
  return `/issues?${q.toString()}`;
}
