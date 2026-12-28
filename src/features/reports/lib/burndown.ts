// Sprint burndown arithmetic (ADR-0037, ADR-0091). Pure — no I/O, no Prisma,
// no React — because this is the only report that reads *history*, and history
// is the easiest thing in a product to be quietly wrong about.
//
// Two engines share the days, the ideal and the status replay:
//   * `buildScopeBurndown` (v2) starts from the scope committed at sprint start
//     and replays membership, so scope added or removed mid-sprint shows as a
//     step and a completed sprint ends at what it carried over;
//   * `buildBurndown` (v1) burns down the issues in the sprint *now*, for
//     sprints that started before scope was recorded.
// Status is replayed exactly in both — see `statusAt`.
//
// A day is the organization's calendar day (ADR-0095, TZ-3): each is sampled
// at its last instant on the org's clock, so a completion at 02:00 in Kolkata
// counts on its own day here, as it does on Home's Completed and Delivery.

import { DEFAULT_ORG_TIME_ZONE, zonedDayEnd, zonedDayStart, zonedToday } from "@/shared/lib/org-day";

export type BurndownUnit = "points" | "issues" | "hours";

export interface BurndownIssue {
  id: string;
  status: string;
  storyPoints: number | null;
  estimateMinutes: number | null;
}

// One recorded ISSUE_STATUS_CHANGED. `from` is the state *before* the change —
// the field that makes replay exact instead of assumed.
export interface StatusTransition {
  issueId: string;
  from: string | null;
  to: string | null;
  at: Date;
}

export interface BurndownPoint {
  /** The organization's calendar date, YYYY-MM-DD. */
  day: string;
  /** Null after today: the line stops there while the ideal runs on (ADR-0066). */
  remaining: number | null;
  /** Straight reference line, scope → 0 across the same days. */
  ideal: number;
  /**
   * The first point: the sprint as it began, before any day's work. Every
   * other point is the end of its day, so a one-day sprint still has an ideal
   * that reaches zero (ADR-0091 §4).
   */
  start?: true;
  /** v2: what was in the sprint at this point; null after today. */
  scope?: number | null;
  /** v2: scope that joined / left during this day. */
  added?: number;
  removed?: number;
}

// Why a line never moved. A flat burndown reads as a broken chart, so the
// series says which of the three real causes produced it rather than leaving
// the reader to guess (ADR-0037 §4).
export type BurndownFlatReason =
  // Cohort issues exist and carry size, but none reached Done inside the window.
  | "NOTHING_COMPLETED"
  // Everything was already Done before the sprint began — usually a sprint
  // whose completions predate recorded status history.
  | "ALL_DONE_BEFORE"
  // Issues exist but none carries a value for the chosen unit.
  | "NO_SIZE";

export interface BurndownSeries {
  unit: BurndownUnit;
  /** Where the line and the ideal start: committed scope (v2), current contents (v1). */
  scope: number;
  points: BurndownPoint[];
  /** Cohort issues carrying no value for this unit — the line is a floor. */
  unsized: number;
  /** Done now, but with no recorded DONE transition (see ADR-0037 §4). */
  untrackedDone: number;
  issueCount: number;
  /** Null when the line actually moves. */
  flatReason: BurndownFlatReason | null;
  /**
   * What was in the sprint at the last drawn point, each with its size in
   * `unit` and whether it was Done then; empty before the sprint starts. A
   * breakdown of "completed" (by type, by assignee: 02_home BR-19, BR-23)
   * reads this, so it always adds up to the line it sits beside.
   */
  members: { id: string; size: number; done: boolean }[];
}

const DONE = "DONE";
const MS_PER_DAY = 86_400_000;

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/** The last instant of `day` on the organization's clock — when each issue's state is sampled. */
function endOfOrgDay(day: Date, timeZone: string): Date {
  return new Date(zonedDayEnd(day, timeZone).getTime() - 1);
}

function isoDay(day: Date): string {
  return day.toISOString().slice(0, 10);
}

/**
 * The issue's status at `at`, reconstructed exactly:
 *   1. the `to` of the latest transition at or before `at`; else
 *   2. the `from` of the earliest transition — the true prior state, so no
 *      starting status is ever guessed; else
 *   3. `current`, because the issue has never changed status.
 *
 * `transitions` must be ascending by `at` and already filtered to this issue.
 */
export function statusAt(
  current: string,
  transitions: StatusTransition[],
  at: Date,
): string {
  let latest: StatusTransition | undefined;
  for (const t of transitions) {
    if (t.at.getTime() > at.getTime()) break;
    latest = t;
  }
  if (latest) return latest.to ?? current;

  const earliest = transitions[0];
  if (earliest && earliest.from) return earliest.from;
  return current;
}

export function sizeOf(issue: BurndownIssue, unit: BurndownUnit): number {
  switch (unit) {
    case "points":
      return issue.storyPoints ?? 0;
    case "hours":
      // Minutes; the axis formats them. Kept in minutes so no precision is lost
      // before the sum, exactly as the workload figures do.
      return issue.estimateMinutes ?? 0;
    case "issues":
      return 1;
  }
}

/** An issue contributes nothing to this unit — counted, never imputed. */
function isUnsized(issue: BurndownIssue, unit: BurndownUnit): boolean {
  if (unit === "issues") return false;
  return unit === "points" ? issue.storyPoints === null : issue.estimateMinutes === null;
}

/** UTC days from `from` to `to` inclusive, capped so an active sprint stops today. */
export function burndownDays(from: Date, to: Date, now: Date): Date[] {
  const start = startOfUtcDay(from);
  const today = startOfUtcDay(now);
  const rawEnd = startOfUtcDay(to);
  const end = rawEnd.getTime() > today.getTime() ? today : rawEnd;
  if (end.getTime() < start.getTime()) return [];

  const days: Date[] = [];
  for (let t = start.getTime(); t <= end.getTime(); t += MS_PER_DAY) {
    days.push(new Date(t));
  }
  return days;
}

export interface SprintWindowInput {
  startDate: Date;
  endDate: Date;
  /**
   * Still ACTIVE: past its end date it is overdue, and its days run on to
   * today until someone completes it (12_Metrics §6, decided 2026-12-26).
   */
  active?: boolean;
  /**
   * When it was completed, if recorded (ADR-0091). The line stops there: a
   * sprint closed late runs on to that day, one closed early stops short.
   */
  completedAt?: Date | null;
}

interface SprintWindow {
  /** The days drawn or still to come, one point each. */
  days: Date[];
  /** Length of the sprint as planned, which the ideal spans. */
  plannedLength: number;
  /** Midnight of the last day that may carry a reading. */
  lastDrawn: number;
}

function sprintWindow(sprint: SprintWindowInput, now: Date, timeZone: string): SprintWindow {
  // The points span the sprint as planned, so the ideal reaches zero on the
  // last day even when today cuts the drawn line short (ADR-0066). A sprint
  // viewed on day 2 must not show an ideal that hits zero on day 2.
  const plannedDays = burndownDays(sprint.startDate, sprint.endDate, sprint.endDate);
  const endDay = startOfUtcDay(sprint.endDate).getTime();
  const today = startOfUtcDay(now).getTime();
  // Start and end are calendar dates; the completion is an instant, so its day
  // is the one it fell on in the org's zone.
  const completedDay = sprint.completedAt ? zonedToday(timeZone, sprint.completedAt).getTime() : null;
  // Past the planned end the ideal keeps its length and sits at zero.
  const runsTo =
    completedDay !== null
      ? Math.max(completedDay, endDay)
      : sprint.active === true && today > endDay
        ? today
        : endDay;
  const days = runsTo > endDay ? burndownDays(sprint.startDate, new Date(runsTo), new Date(runsTo)) : plannedDays;
  return {
    days,
    plannedLength: plannedDays.length,
    lastDrawn: completedDay !== null ? Math.min(completedDay, today) : today,
  };
}

/**
 * The ideal: `scope` at the start point, then the end of each planned day
 * `scope × (1 − (i+1)/N)`, zero on the last planned day and after it.
 */
function idealAt(scope: number, index: number, plannedLength: number): number {
  if (plannedLength <= 0) return 0;
  return Math.max(scope - (scope * (index + 1)) / plannedLength, 0);
}

function groupTransitions(transitions: StatusTransition[]): Map<string, StatusTransition[]> {
  const byIssue = new Map<string, StatusTransition[]>();
  for (const t of transitions) {
    const list = byIssue.get(t.issueId);
    if (list) list.push(t);
    else byIssue.set(t.issueId, [t]);
  }
  // The caller orders by createdAt, but a burndown must not depend on a query's
  // ORDER BY to be correct.
  for (const list of byIssue.values()) list.sort((a, b) => a.at.getTime() - b.at.getTime());
  return byIssue;
}

function untrackedDoneOf(issues: BurndownIssue[], byIssue: Map<string, StatusTransition[]>): number {
  return issues.filter(
    (i) => i.status === DONE && !(byIssue.get(i.id) ?? []).some((t) => t.to === DONE),
  ).length;
}

/** v1: the issues in the sprint now (ADR-0037 §1). */
export function buildBurndown(
  issues: BurndownIssue[],
  transitions: StatusTransition[],
  sprint: SprintWindowInput,
  unit: BurndownUnit,
  now: Date,
  /** The organization's zone (ADR-0095): whose calendar days the points are. */
  timeZone: string = DEFAULT_ORG_TIME_ZONE,
): BurndownSeries {
  const byIssue = groupTransitions(transitions);
  const scope = issues.reduce((sum, i) => sum + sizeOf(i, unit), 0);
  const unsized = issues.filter((i) => isUnsized(i, unit)).length;
  const untrackedDone = untrackedDoneOf(issues, byIssue);
  const window = sprintWindow(sprint, now, timeZone);
  const cap = sprint.completedAt?.getTime() ?? Number.POSITIVE_INFINITY;

  const isDoneAt = (issue: BurndownIssue, at: Date) => statusAt(issue.status, byIssue.get(issue.id) ?? [], at) === DONE;
  const remainingAt = (at: Date) => issues.reduce((sum, issue) => (isDoneAt(issue, at) ? sum : sum + sizeOf(issue, unit)), 0);

  const startDay = window.days[0];
  const startPoint: BurndownPoint[] = startDay
    ? [
        {
          day: isoDay(startDay),
          remaining: startDay.getTime() > window.lastDrawn ? null : remainingAt(zonedDayStart(startDay, timeZone)),
          ideal: scope,
          start: true,
        },
      ]
    : [];
  const sampleAt = (day: Date) => new Date(Math.min(endOfOrgDay(day, timeZone).getTime(), cap));
  const dayPoints: BurndownPoint[] = window.days.map((day, index) => {
    const ideal = idealAt(scope, index, window.plannedLength);
    if (day.getTime() > window.lastDrawn) return { day: isoDay(day), remaining: null, ideal };
    return { day: isoDay(day), remaining: remainingAt(sampleAt(day)), ideal };
  });
  const lastDay = window.days.filter((d) => d.getTime() <= window.lastDrawn).at(-1);
  const lastAt = lastDay ? sampleAt(lastDay) : null;

  return {
    unit,
    scope,
    points: [...startPoint, ...dayPoints],
    unsized,
    untrackedDone,
    issueCount: issues.length,
    flatReason: flatReason(dayPoints, scope, issues.length),
    members: lastAt ? issues.map((i) => ({ id: i.id, size: sizeOf(i, unit), done: isDoneAt(i, lastAt) })) : [],
  };
}

// --- v2: committed scope and replayed membership (ADR-0091) -----------------

export type ScopeOutcome = "DONE" | "CARRIED_OVER" | "REMOVED";

/** A `sprint_scope_issues` row: sizes frozen when it was written. */
export interface ScopeRow {
  issueId: string;
  committed: boolean;
  storyPoints: number | null;
  estimateMinutes: number | null;
  outcome: ScopeOutcome | null;
}

/** An issue that was, or may have been, in the sprint at some point. */
export interface ScopeIssue extends BurndownIssue {
  createdAt: Date;
  deletedAt: Date | null;
  sprintId: string | null;
}

/** One recorded ISSUE_SPRINT_CHANGED. */
export interface MembershipChange {
  issueId: string;
  from: string | null;
  to: string | null;
  at: Date;
}

export interface ScopeRecord {
  /** When the committed scope was recorded: sprint start, or the backfill. */
  takenAt: Date;
  rows: ScopeRow[];
}

export interface ScopeBurndownSeries extends BurndownSeries {
  committed: number;
  added: number;
  removed: number;
  /** Completed sprints with a recorded outcome: what went back unfinished. */
  carriedOver: number | null;
}

function sizeOfRow(row: ScopeRow, unit: BurndownUnit): number {
  return sizeOf({ id: row.issueId, status: "", storyPoints: row.storyPoints, estimateMinutes: row.estimateMinutes }, unit);
}

export function buildScopeBurndown(
  sprintId: string,
  record: ScopeRecord,
  issues: ScopeIssue[],
  transitions: StatusTransition[],
  changes: MembershipChange[],
  sprint: SprintWindowInput,
  unit: BurndownUnit,
  now: Date,
  /** The organization's zone (ADR-0095): whose calendar days the points are. */
  timeZone: string = DEFAULT_ORG_TIME_ZONE,
): ScopeBurndownSeries {
  const byIssue = groupTransitions(transitions);
  const rows = new Map(record.rows.map((r) => [r.issueId, r]));
  const issueById = new Map(issues.map((i) => [i.id, i]));
  const changesBy = new Map<string, MembershipChange[]>();
  for (const c of changes) {
    if (c.from !== sprintId && c.to !== sprintId) continue;
    const list = changesBy.get(c.issueId);
    if (list) list.push(c);
    else changesBy.set(c.issueId, [c]);
  }
  for (const list of changesBy.values()) list.sort((a, b) => a.at.getTime() - b.at.getTime());

  const taken = record.takenAt.getTime();
  // A row's size was frozen when it was written; an issue without one (added
  // and still running) is sized as it is now.
  const size = (id: string): number => {
    const row = rows.get(id);
    if (row) return sizeOfRow(row, unit);
    const issue = issueById.get(id);
    return issue ? sizeOf(issue, unit) : 0;
  };

  const candidates = [...new Set([...rows.keys(), ...issueById.keys()])];
  const committedIds = record.rows.filter((r) => r.committed).map((r) => r.issueId);

  const memberAt = (id: string, at: number): boolean => {
    const issue = issueById.get(id);
    if (issue?.deletedAt && issue.deletedAt.getTime() <= at) return false;
    const list = changesBy.get(id) ?? [];
    let latest: MembershipChange | undefined;
    for (const c of list) {
      if (c.at.getTime() > at) break;
      if (c.at.getTime() > taken) latest = c;
    }
    if (latest) return latest.to === sprintId;
    if (rows.get(id)?.committed) return true;
    if (!issue) return false;
    // Not committed and not moved since: it can only have entered by being
    // created here after the snapshot — or by a path that records no move,
    // which we place at the snapshot rather than invent a day for.
    const firstAfter = list.find((c) => c.at.getTime() > taken);
    const inSprintThen = firstAfter ? firstAfter.from === sprintId : issue.sprintId === sprintId;
    return inSprintThen && Math.max(issue.createdAt.getTime(), taken) <= at;
  };

  const statusOf = (id: string, at: Date): string => {
    const issue = issueById.get(id);
    return statusAt(issue?.status ?? "", byIssue.get(id) ?? [], at);
  };

  const window = sprintWindow(sprint, now, timeZone);
  const completedAt = sprint.completedAt ?? null;
  // At completion the outcome rows are the truth: the moves that carried work
  // out are written just after, and must not read as removals.
  const closed = completedAt !== null && record.rows.some((r) => r.outcome !== null);

  const committed = committedIds.reduce((sum, id) => sum + size(id), 0);
  const everIn = new Set<string>(committedIds);

  const startDay = window.days[0];
  const startAt = startDay ? new Date(Math.min(zonedDayStart(startDay, timeZone).getTime(), taken)) : new Date(taken);
  const startPoint: BurndownPoint[] = startDay
    ? [
        {
          day: isoDay(startDay),
          remaining:
            startDay.getTime() > window.lastDrawn
              ? null
              : committedIds.reduce((sum, id) => (statusOf(id, startAt) === DONE ? sum : sum + size(id)), 0),
          ideal: committed,
          start: true,
          scope: startDay.getTime() > window.lastDrawn ? null : committed,
          added: 0,
          removed: 0,
        },
      ]
    : [];

  let previous = new Set<string>(committedIds);
  let lastMembers: ScopeBurndownSeries["members"] = [];
  let added = 0;
  let removed = 0;
  const dayPoints: BurndownPoint[] = window.days.map((day, index) => {
    const ideal = idealAt(committed, index, window.plannedLength);
    if (day.getTime() > window.lastDrawn) {
      return { day: isoDay(day), remaining: null, ideal, scope: null, added: 0, removed: 0 };
    }
    const end = endOfOrgDay(day, timeZone).getTime();
    const final = closed && completedAt !== null && end >= completedAt.getTime();
    const at = final && completedAt ? completedAt : new Date(end);
    const members = new Set<string>();
    const done = new Set<string>();
    if (final) {
      for (const r of record.rows) {
        if (r.outcome === "DONE" || r.outcome === "CARRIED_OVER") members.add(r.issueId);
        if (r.outcome === "DONE") done.add(r.issueId);
      }
    } else {
      for (const id of candidates) {
        if (!memberAt(id, at.getTime())) continue;
        members.add(id);
        if (statusOf(id, at) === DONE) done.add(id);
      }
    }
    let dayAdded = 0;
    let dayRemoved = 0;
    for (const id of members) if (!previous.has(id)) dayAdded += size(id);
    for (const id of previous) if (!members.has(id)) dayRemoved += size(id);
    for (const id of members) everIn.add(id);
    added += dayAdded;
    removed += dayRemoved;
    previous = members;
    let scopeNow = 0;
    let remaining = 0;
    for (const id of members) {
      scopeNow += size(id);
      if (!done.has(id)) remaining += size(id);
    }
    lastMembers = [...members].map((id) => ({ id, size: size(id), done: done.has(id) }));
    return { day: isoDay(day), remaining, ideal, scope: scopeNow, added: dayAdded, removed: dayRemoved };
  });

  const counted = [...everIn].map(
    (id) =>
      issueById.get(id) ?? {
        id,
        status: "",
        storyPoints: rows.get(id)?.storyPoints ?? null,
        estimateMinutes: rows.get(id)?.estimateMinutes ?? null,
      },
  );
  const sized = (i: BurndownIssue): BurndownIssue => {
    const row = rows.get(i.id);
    return row ? { ...i, storyPoints: row.storyPoints, estimateMinutes: row.estimateMinutes } : i;
  };

  return {
    unit,
    scope: committed,
    committed,
    added,
    removed,
    carriedOver: closed
      ? record.rows.filter((r) => r.outcome === "CARRIED_OVER").reduce((sum, r) => sum + sizeOfRow(r, unit), 0)
      : null,
    points: [...startPoint, ...dayPoints],
    unsized: counted.filter((i) => isUnsized(sized(i), unit)).length,
    untrackedDone: untrackedDoneOf(counted, byIssue),
    issueCount: counted.length,
    flatReason: flatReason(dayPoints, Math.max(committed, ...dayPoints.map((p) => p.scope ?? 0)), counted.length),
    members: lastMembers,
  };
}

/** The days already drawn: today and before. Empty until the sprint starts. */
export function drawnPoints(points: BurndownPoint[]): (BurndownPoint & { remaining: number })[] {
  return points.filter((p): p is BurndownPoint & { remaining: number } => p.remaining !== null);
}

function flatReason(
  points: BurndownPoint[],
  scope: number,
  issueCount: number,
): BurndownFlatReason | null {
  const drawn = drawnPoints(points);
  if (drawn.length === 0 || issueCount === 0) return null;
  const moved = drawn.some((p) => p.remaining !== drawn[0]!.remaining);
  if (moved) return null;

  if (scope === 0) return "NO_SIZE";
  return drawn[0]!.remaining === 0 ? "ALL_DONE_BEFORE" : "NOTHING_COMPLETED";
}
