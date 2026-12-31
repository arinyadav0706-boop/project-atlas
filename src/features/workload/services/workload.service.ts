import { orgToday } from "@/shared/lib/org-day.server";
import type { Actor } from "@/shared/types/actor";
import { NotFoundError, ValidationError } from "@/shared/lib/errors";
import {
  OrgWide,
  PeopleVisibility,
  type PeopleScope,
} from "@/features/authorization/services/people-visibility.service";
import { ManagementViewAudit } from "@/features/authorization/services/management-view-audit.service";
import { WorkloadRepository } from "@/features/workload/repositories/workload.repository";
import {
  DEFAULT_WORKING_WEEK,
  describeWorkingWeek,
  exactWeeks,
  remainingMinutes,
  weeklyCapacityMinutes,
  weeksOfWork,
  workloadStatus,
  type WorkingWeek,
} from "@/features/workload/lib/capacity";
import { allocateIssue, minutesIn, type GridColumn } from "@/features/workload/lib/allocation";
import { decodeCellCursor, pageAfter, sortShares } from "@/features/workload/lib/cell-page";
import {
  addUtcDays,
  buildHorizon,
  countWorkingDays,
  formatWeekLabel,
  startOfUtcDay,
  startOfUtcWeek,
} from "@/features/scheduling/lib/weeks";
import type {
  PersonalWorkloadDto,
  WorkloadDto,
  WorkloadLedProjectDto,
  WorkloadSelection,
  WorkloadUnassignedDto,
  WorkloadGridCellDto,
  WorkloadGridDto,
  WorkloadGridRowDto,
  WorkloadIssueDto,
  WorkloadProjectDto,
  WorkloadRowDto,
  WorkloadTotalsDto,
  WorkingWeekDto,
  WorkloadCellIssueDto,
  WorkloadCellIssuesDto,
  WorkloadColumnIssuesDto,
} from "@/features/workload/types/workload.types";
import type {
  WorkloadCellQuery,
  WorkloadColumnQuery,
  WorkloadUserQuery,
} from "@/features/workload/validation/workload.schemas";

// Business rules: docs/02_Modules/21_workload.md (ADR-0034, ADR-0035). RBAC is
// enforced here, server-side, on every call — the client never decides scope
// (BR-8).

const DRILL_IN_LIMIT = 50;
// A safety bound on one person's open issues, for totalling (Home, which says
// when the totals are a floor) and for ranking (the drill-in).
const PERSON_QUEUE_CAP = 500;

// Four week columns, fixed (ADR-0035 §3). Twelve would be quarter-planning
// nobody has asked for, on a page that is already dense.
const HORIZON_WEEKS = 4;

// The Issues filter's own bound on `projectIds` (issue-filter.schemas.ts), so
// the Unassigned link can always carry every project it was counted in.
const UNASSIGNED_PROJECT_CAP = 50;

const EMPTY_TOTALS = {
  people: 0,
  openIssues: 0,
  unestimated: 0,
  points: 0,
  remainingMinutes: 0,
  overloaded: 0,
  idle: 0,
} as const;

const EMPTY_UNASSIGNED: WorkloadUnassignedDto = { openIssues: 0, projectIds: [], sprintId: null };

// What the aggregation reads per issue and per person. Not the Prisma types:
// the repository's selects satisfy these, and the arithmetic stays testable.
interface AggregationIssue {
  id: string;
  assigneeId: string | null;
  estimateMinutes: number | null;
  storyPoints: number | null;
  dueDate: Date | null;
  project: { id: string; key: string; name: string };
  sprint: { id: string; startDate: Date | null; endDate: Date | null } | null;
}

interface Person {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
}

/** What `getWorkload` builds: everything, or the rows and totals alone (HOME-32). */
export type WorkloadParts = "all" | "rows";

interface Aggregate {
  rows: WorkloadRowDto[];
  grid: WorkloadGridDto;
  projects: WorkloadProjectDto[];
  // Sprints the counted unestimated work sits in (BR-18's link).
  unestimatedSprintIds: Set<string>;
}

/** The one element of a set, or null when it holds none or several. */
function only(ids: Set<string>): string | null {
  return ids.size === 1 ? [...ids][0]! : null;
}

// The team ids the caller may inspect. `null` means "every team in the org"
// (an admin holding MANAGE_TEAMS); an array means exactly those teams; an empty
// array means no scope at all (BR-8). The people-visibility rule decides
// (ADR-0096); Workload only names its org-wide capability.
async function resolveScope(actor: Actor): Promise<string[] | null> {
  const scope = await PeopleVisibility.scope(actor, OrgWide.WORK);
  return scope.orgWide ? null : [...scope.teamIds];
}

// The projects the caller leads, each a scope of its own (BR-17). Explicit
// LEAD memberships only: an admin's implied lead rights would list every
// project, and admins already see every team.
async function ledProjectsFor(actor: Actor): Promise<WorkloadLedProjectDto[]> {
  const rows = await WorkloadRepository.ledProjects(actor.userId, actor.organizationId);
  return rows.map((p) => ({ id: p.id, key: p.key, name: p.name, memberCount: p._count.members }));
}

// Most people wins; the input is name-ordered, so a tie goes to the first name.
function largest<T extends { memberCount: number }>(items: T[]): T {
  return items.reduce((best, t) => (t.memberCount > best.memberCount ? t : best), items[0]!);
}

// The org's configured week, falling back rather than failing if the row is
// unreadable — a missing setting must never break the whole page.
async function workingWeekFor(organizationId: string): Promise<WorkingWeek> {
  const row = await WorkloadRepository.workingWeek(organizationId);
  if (!row) return DEFAULT_WORKING_WEEK;
  return { minutesPerDay: row.workingMinutesPerDay, daysPerWeek: row.workingDaysPerWeek };
}

function toWorkingWeekDto(week: WorkingWeek): WorkingWeekDto {
  return {
    minutesPerDay: week.minutesPerDay,
    daysPerWeek: week.daysPerWeek,
    weeklyMinutes: weeklyCapacityMinutes(week),
    label: describeWorkingWeek(week),
  };
}

// The week columns: real dates, so a manager recognises the week from their own
// calendar instead of counting forward from "+2 wk" (ADR-0035 §3).
function weekColumns(now: Date, week: WorkingWeek) {
  const thisWeek = startOfUtcWeek(now).getTime();
  const full = weeklyCapacityMinutes(week);
  return buildHorizon(now, HORIZON_WEEKS).map((start) => {
    const isCurrent = start.getTime() === thisWeek;
    return {
      start: start.toISOString(),
      label: formatWeekLabel(start, week.daysPerWeek),
      isCurrent,
      // Effort is spread from today (BR-13), so the current column holds only
      // the working days left; measuring it against a whole week made a full
      // Thursday read as 40% (audit A-16, 21_workload BR-13a).
      capacityMinutes: isCurrent
        ? countWorkingDays(startOfUtcDay(now), addUtcDays(start, 6), week.daysPerWeek) *
          week.minutesPerDay
        : full,
    };
  });
}

const NAMED_COLUMNS = {
  overdue: "Overdue",
  later: "Later",
  unscheduled: "Unscheduled",
  total: "Total",
} as const;

// Which grid column a cell's `week` names, against the grid as it is today. A
// Monday that has scrolled off (a page left open over a weekend) is refused
// rather than answered for a column the reader isn't looking at (BR-22).
function gridColumn(
  week: WorkloadCellQuery["week"],
  horizon: Date[],
  daysPerWeek: number,
): { column: GridColumn; label: string } {
  if (week === "overdue" || week === "later" || week === "unscheduled" || week === "total") {
    return { column: { kind: week }, label: NAMED_COLUMNS[week] };
  }
  const index = horizon.findIndex((start) => start.toISOString().slice(0, 10) === week);
  if (index < 0) {
    throw new ValidationError("That week is no longer on the grid. Reload the page to see this week's columns.");
  }
  return { column: { kind: "week", index }, label: formatWeekLabel(horizon[index]!, daysPerWeek) };
}

function emptyGrid(now: Date, week: WorkingWeek): WorkloadGridDto {
  return {
    weeks: weekColumns(now, week),
    rows: [],
    hasOverdue: false,
    hasLater: false,
    hasInferred: false,
    weeklyCapacityMinutes: weeklyCapacityMinutes(week),
  };
}

function cell(minutes: number, inferred: boolean, capacity: number): WorkloadGridCellDto {
  return {
    minutes,
    // A column with no working day left (a weekend) has no percentage: it used
    // to print "100%" with no flag for 8 h due today (BR-13a).
    percentOfCapacity: capacity > 0 ? Math.round((minutes / capacity) * 100) : null,
    // Decided on minutes, not on the rounded percentage, so any minutes
    // against zero capacity are over it.
    overCapacity: minutes > capacity,
    inferred: inferred && minutes > 0,
  };
}

// One person's effort, accumulated per column. `*Inferred` tracks whether any
// of a column's minutes were placed from sprint dates rather than the issue's
// own — a column can mix both, and the marker means "some of this was guessed".
interface Phasing {
  overdue: number;
  overdueInferred: boolean;
  weeks: number[];
  weeksInferred: boolean[];
  later: number;
  laterInferred: boolean;
  unscheduled: number;
}

// The date-bearing part of an issue. Not the Prisma type: the scheduling
// module must stay independent of the schema.
type DatedIssue = Pick<AggregationIssue, "dueDate" | "sprint">;

// One project's slice of the team's open work, accumulated during the same
// pass that builds the rows (BR-16). Kept as a mutable accumulator rather than
// a second query so the regrouping cannot drift from the totals.
interface ProjectAccumulator {
  key: string;
  name: string;
  // Under the Active sprints filter, the sprints its counted work sits in.
  sprintIds: Set<string>;
  openIssues: number;
  unestimated: number;
  remainingMinutes: number;
  // userId → remaining minutes. A member whose work here is entirely
  // unestimated is present with 0, because they are still a person on this
  // project and must count toward its divisor (acceptance 20).
  byUser: Map<string, number>;
}

// Sums one issue's allocation into its person's columns. The allocation is
// the cell list's too (BR-22), so a cell and the issues it lists cannot drift.
function placeIssue(
  phasing: Phasing,
  issue: DatedIssue,
  remaining: number,
  horizon: Date[],
  now: Date,
  daysPerWeek: number,
): void {
  const a = allocateIssue(issue, remaining, horizon, now, daysPerWeek);
  phasing.unscheduled += a.unscheduled;
  if (a.overdue > 0) {
    phasing.overdue += a.overdue;
    phasing.overdueInferred ||= a.inferred;
  }
  a.weeks.forEach((minutes, i) => {
    if (minutes === 0) return;
    phasing.weeks[i]! += minutes;
    if (a.inferred) phasing.weeksInferred[i] = true;
  });
  if (a.later > 0) {
    phasing.later += a.later;
    phasing.laterInferred ||= a.inferred;
  }
}

// The arithmetic for one scope's people and their open issues (BR-1..BR-6,
// BR-13, BR-16, BR-20). The list rows, the time-phased grid and Project
// balance come out of the SAME pass over the same issues — that is what makes
// the three agree by construction rather than by three implementations
// agreeing (ADR-0035 §3).
async function aggregatePeople(
  people: Person[],
  issues: AggregationIssue[],
  week: WorkingWeek,
  now: Date,
  activeSprintOnly: boolean,
  parts: WorkloadParts = "all",
): Promise<Aggregate> {
  const weeklyCapacity = weeklyCapacityMinutes(week);
  // Rows only (HOME-32): the person buckets are summed exactly as below; the
  // project grouping and the week placement are skipped.
  const rowsOnly = parts === "rows";

  const loggedByIssue = new Map<string, number>();
  if (issues.length > 0) {
    const grouped = await WorkloadRepository.loggedByIssue(issues.map((i) => i.id));
    // Grouped by issue, filtered to these issues — activity time (no issue)
    // never reaches remaining-effort maths (ADR-0059 §3.2).
    for (const g of grouped) if (g.issueId) loggedByIssue.set(g.issueId, g._sum.minutes ?? 0);
  }

  const horizon = buildHorizon(now, HORIZON_WEEKS);
  const blankPhasing = (): Phasing => ({
    overdue: 0,
    overdueInferred: false,
    weeks: horizon.map(() => 0),
    weeksInferred: horizon.map(() => false),
    later: 0,
    laterInferred: false,
    unscheduled: 0,
  });

  const byUser = new Map(
    people.map((m) => [
      m.id,
      {
        openIssues: 0,
        unestimated: 0,
        points: 0,
        estimated: 0,
        logged: 0,
        remaining: 0,
        phasing: blankPhasing(),
      },
    ]),
  );

  const byProject = new Map<string, ProjectAccumulator>();
  const unestimatedSprintIds = new Set<string>();

  for (const issue of issues) {
    // assigneeId is non-null by the query, but the column is nullable.
    const bucket = issue.assigneeId ? byUser.get(issue.assigneeId) : undefined;
    if (!bucket) continue;
    const logged = loggedByIssue.get(issue.id) ?? 0;
    bucket.openIssues += 1;
    bucket.points += issue.storyPoints ?? 0;
    if (issue.estimateMinutes === null) {
      bucket.unestimated += 1;
      if (activeSprintOnly && issue.sprint) unestimatedSprintIds.add(issue.sprint.id);
    } else {
      // Logged counts only beside an estimate (BR-20): time on an unestimated
      // issue has nothing to be compared with.
      bucket.estimated += issue.estimateMinutes;
      bucket.logged += logged;
      bucket.remaining += remainingMinutes(issue.estimateMinutes, logged);
    }
    if (rowsOnly) continue;

    // Same issue, second grouping (BR-16). Counts mirror the person bucket
    // exactly, so the two views are one arithmetic.
    let project = byProject.get(issue.project.id);
    if (!project) {
      project = {
        key: issue.project.key,
        name: issue.project.name,
        sprintIds: new Set(),
        openIssues: 0,
        unestimated: 0,
        remainingMinutes: 0,
        byUser: new Map(),
      };
      byProject.set(issue.project.id, project);
    }
    if (activeSprintOnly && issue.sprint) project.sprintIds.add(issue.sprint.id);
    project.openIssues += 1;
    if (issue.estimateMinutes === null) project.unestimated += 1;
    const projectRemaining = remainingMinutes(issue.estimateMinutes, logged);
    project.remainingMinutes += projectRemaining;
    project.byUser.set(
      issue.assigneeId!,
      (project.byUser.get(issue.assigneeId!) ?? 0) + projectRemaining,
    );

    // Unestimated work contributes 0 minutes (BR-4), so it cannot move a cell
    // and there is nothing to place.
    if (projectRemaining === 0) continue;
    placeIssue(bucket.phasing, issue, projectRemaining, horizon, now, week.daysPerWeek);
  }

  const rows: WorkloadRowDto[] = people.map((m) => {
    const b = byUser.get(m.id)!;
    return {
      userId: m.id,
      name: m.name,
      email: m.email,
      avatarUrl: m.avatarUrl,
      openIssues: b.openIssues,
      unestimated: b.unestimated,
      points: b.points,
      estimatedMinutes: b.estimated,
      loggedMinutes: b.logged,
      remainingMinutes: b.remaining,
      weeksOfWork: weeksOfWork(b.remaining, weeklyCapacity),
      // The band from the unrounded weeks; the rounded figure is display only
      // (BR-6).
      status: workloadStatus(exactWeeks(b.remaining, weeklyCapacity), b.openIssues),
    };
  });

  // Most loaded first; name breaks ties so the order is stable (BR-10).
  rows.sort((a, b) =>
    b.remainingMinutes !== a.remainingMinutes
      ? b.remainingMinutes - a.remainingMinutes
      : a.name.localeCompare(b.name),
  );

  if (rowsOnly) {
    return { rows, projects: [], unestimatedSprintIds, grid: emptyGrid(now, week) };
  }

  // The grid follows the list's order, so a person occupies the same position
  // in both views and the toggle doesn't shuffle the team.
  const columns = weekColumns(now, week);
  const gridRows: WorkloadGridRowDto[] = rows.map((r) => {
    const p = byUser.get(r.userId)!.phasing;
    return {
      userId: r.userId,
      name: r.name,
      avatarUrl: r.avatarUrl,
      overdue: cell(p.overdue, p.overdueInferred, weeklyCapacity),
      weeks: p.weeks.map((m, i) => cell(m, p.weeksInferred[i]!, columns[i]?.capacityMinutes ?? weeklyCapacity)),
      later: cell(p.later, p.laterInferred, weeklyCapacity),
      unscheduledMinutes: p.unscheduled,
      totalMinutes: r.remainingMinutes,
    };
  });

  // Built after `rows` because a segment carries the person's status band,
  // which is only known once their whole load is summed.
  const bandByUser = new Map(rows.map((r) => [r.userId, r]));
  const projects: WorkloadProjectDto[] = [...byProject.entries()]
    .map(([projectId, p]) => {
      const segments = [...p.byUser.entries()]
        .map(([userId, minutes]) => {
          const person = bandByUser.get(userId)!;
          return { userId, name: person.name, minutes, status: person.status };
        })
        .sort((a, b) =>
          b.minutes !== a.minutes ? b.minutes - a.minutes : a.name.localeCompare(b.name),
        );
      const peopleOnIt = segments.length;
      return {
        projectId,
        key: p.key,
        name: p.name,
        sprintId: only(p.sprintIds),
        openIssues: p.openIssues,
        unestimated: p.unestimated,
        remainingMinutes: p.remainingMinutes,
        people: peopleOnIt,
        // `people` cannot be 0 — a project only exists here because an issue
        // put someone in it — but dividing by a map size deserves the guard.
        weeksPerPerson:
          peopleOnIt === 0 ? 0 : weeksOfWork(p.remainingMinutes / peopleOnIt, weeklyCapacity),
        segments,
      };
    })
    .sort((a, b) =>
      b.remainingMinutes !== a.remainingMinutes
        ? b.remainingMinutes - a.remainingMinutes
        : a.name.localeCompare(b.name),
    );

  return {
    rows,
    projects,
    unestimatedSprintIds,
    grid: {
      weeks: columns,
      rows: gridRows,
      hasOverdue: gridRows.some((r) => r.overdue.minutes > 0),
      hasLater: gridRows.some((r) => r.later.minutes > 0),
      hasInferred: gridRows.some(
        (r) => r.overdue.inferred || r.later.inferred || r.weeks.some((w) => w.inferred),
      ),
      weeklyCapacityMinutes: weeklyCapacity,
    },
  };
}

// What a cell's or total's list reads per issue: the grid's columns plus a row.
interface ListedIssue extends DatedIssue {
  id: string;
  key: string;
  title: string;
  status: WorkloadCellIssueDto["status"];
  estimateMinutes: number | null;
  project: { id: string; key: string; name: string };
}

// The column and the page a list asks for, checked before anything is read
// or audited: a week that has left the grid or a cursor nobody minted is a
// 422 that touches no data.
function listRequest(query: WorkloadCellQuery, now: Date, daysPerWeek: number) {
  const horizon = buildHorizon(now, HORIZON_WEEKS);
  const { column, label } = gridColumn(query.week, horizon, daysPerWeek);
  const after = query.cursor ? decodeCellCursor(query.cursor) : null;
  if (query.cursor && !after) {
    throw new ValidationError("This list has changed. Close it and open it again.");
  }
  return { horizon, column, label, after };
}

// Places each issue by the grid's own allocation and keeps its share of one
// column (BR-22, BR-23), then takes one page. The totals are over every
// placed issue, so `minutes` and `issueCount` are the cell's on any page.
async function placeAndPage<I extends ListedIssue>(
  issues: I[],
  column: GridColumn,
  horizon: Date[],
  now: Date,
  daysPerWeek: number,
  after: ReturnType<typeof decodeCellCursor>,
) {
  const grouped = issues.length ? await WorkloadRepository.loggedByIssue(issues.map((i) => i.id)) : [];
  const loggedByIssue = new Map(grouped.map((g) => [g.issueId, g._sum.minutes ?? 0]));
  const placed = sortShares(
    issues.flatMap((issue) => {
      const remaining = remainingMinutes(issue.estimateMinutes, loggedByIssue.get(issue.id) ?? 0);
      // As in the grid: no minutes, nothing to place (BR-4, BR-1).
      if (remaining === 0) return [];
      const a = allocateIssue(issue, remaining, horizon, now, daysPerWeek);
      const minutes = minutesIn(a, column);
      return minutes > 0 ? [{ issue, minutes, inferred: a.inferred }] : [];
    }),
  );
  const { page, nextCursor } = pageAfter(placed, after);
  return {
    minutes: placed.reduce((sum, p) => sum + p.minutes, 0),
    issueCount: placed.length,
    page,
    nextCursor,
  };
}

function toCellIssue({ issue, minutes, inferred }: { issue: ListedIssue; minutes: number; inferred: boolean }): WorkloadCellIssueDto {
  return {
    id: issue.id,
    key: issue.key,
    title: issue.title,
    status: issue.status,
    projectId: issue.project.id,
    projectKey: issue.project.key,
    projectName: issue.project.name,
    minutes,
    inferred,
    dueDate: issue.dueDate ? issue.dueDate.toISOString() : null,
  };
}

// A team the caller may open on Workload (BR-8, BR-9): in their organization
// and their scope. Anything else is indistinguishable from no team at all.
async function assertTeamInScope(actor: Actor, teamId: string, scope: PeopleScope): Promise<void> {
  const team = await WorkloadRepository.findTeam(teamId);
  if (!team || team.organizationId !== actor.organizationId || (!scope.orgWide && !scope.teamIds.has(team.id))) {
    throw new NotFoundError("Team not found.");
  }
}

export const WorkloadService = {
  // `now` is injectable so the grid's week boundaries are testable; production
  // callers never pass it. `parts: "rows"` (HOME-32) is the same answer with
  // only the rows and totals built: the grid comes back empty, Project
  // balance and the unassigned count unread. Home's Team load reads it, so its
  // figures equal this page's by construction.
  async getWorkload(
    actor: Actor,
    selection: WorkloadSelection = {},
    clock: Date = new Date(),
    parts: WorkloadParts = "all",
  ): Promise<WorkloadDto> {
    const [scope, week, ledProjects, now] = await Promise.all([
      resolveScope(actor),
      workingWeekFor(actor.organizationId),
      ledProjectsFor(actor),
      // Weeks, "today", the days left in this week and over-capacity are the
      // organization's (ADR-0095): from here on `now` is the org's today as a
      // UTC midnight, which every UTC-day helper below reads as that date.
      orgToday(actor.organizationId, clock),
    ]);
    const sprint = selection.sprint ?? null;
    const activeSprintOnly = sprint === "active";

    const teams =
      scope !== null && scope.length === 0
        ? []
        : (await WorkloadRepository.teamsWithCounts(actor.organizationId, scope ?? undefined)).map(
            (t) => ({ id: t.id, name: t.name, memberCount: t._count.memberships }),
          );

    const blank = {
      teams,
      ledProjects,
      selectedTeamId: null,
      selectedProjectId: null,
      sprint,
      unestimatedSprintId: null,
      rows: [],
      grid: emptyGrid(now, week),
      projects: [],
      totals: { ...EMPTY_TOTALS },
      unassigned: EMPTY_UNASSIGNED,
      workingWeek: toWorkingWeekDto(week),
    };
    // No team and no led project: the empty state, never an error (BR-8).
    if (teams.length === 0 && ledProjects.length === 0) return blank;

    // A team or project outside the caller's scope (or org) is
    // indistinguishable from one that doesn't exist (BR-9, F-1).
    let selectedTeamId: string | null = null;
    let selectedProjectId: string | null = null;
    if (selection.projectId) {
      if (!ledProjects.some((p) => p.id === selection.projectId)) {
        throw new NotFoundError("Project not found.");
      }
      selectedProjectId = selection.projectId;
    } else if (selection.teamId) {
      if (!teams.some((t) => t.id === selection.teamId)) throw new NotFoundError("Team not found.");
      selectedTeamId = selection.teamId;
    } else if (teams.length > 0) {
      // Default to the biggest team in scope: an org chart has thin parent
      // teams ("Engineering · 1 person") that would otherwise be the landing
      // view purely because they sort first alphabetically (BR-12).
      selectedTeamId = largest(teams).id;
    } else {
      selectedProjectId = largest(ledProjects).id;
    }

    const { rows, grid, projects, unestimatedSprintIds } = selectedTeamId
      ? await this.aggregateTeam(actor, selectedTeamId, week, now, activeSprintOnly, parts)
      : await this.aggregateProject(actor, selectedProjectId!, week, now, activeSprintOnly, parts);

    const totals = rows.reduce<WorkloadTotalsDto>(
      (acc, r) => ({
        people: acc.people + 1,
        openIssues: acc.openIssues + r.openIssues,
        unestimated: acc.unestimated + r.unestimated,
        points: acc.points + r.points,
        remainingMinutes: acc.remainingMinutes + r.remainingMinutes,
        overloaded: acc.overloaded + (r.status === "OVERLOADED" ? 1 : 0),
        idle: acc.idle + (r.status === "IDLE" ? 1 : 0),
      }),
      { ...EMPTY_TOTALS },
    );

    // Unassigned work is in no row (BR-19). A team's projects are the ones it
    // has open work in, most remaining first, as many as the link can carry.
    const unassignedProjectIds = selectedProjectId
      ? [selectedProjectId]
      : projects.slice(0, UNASSIGNED_PROJECT_CAP).map((p) => p.projectId);
    const unassigned =
      parts === "rows" ? EMPTY_UNASSIGNED : await this.unassigned(actor, unassignedProjectIds, activeSprintOnly);

    return {
      ...blank,
      selectedTeamId,
      selectedProjectId,
      unestimatedSprintId: only(unestimatedSprintIds),
      rows,
      grid,
      projects,
      totals,
      unassigned,
    };
  },

  // One team's direct members (BR-7), across every project (BR-3).
  async aggregateTeam(
    actor: Actor,
    teamId: string,
    week: WorkingWeek = DEFAULT_WORKING_WEEK,
    now: Date = new Date(),
    activeSprintOnly = false,
    parts: WorkloadParts = "all",
  ): Promise<Aggregate> {
    const members = (await WorkloadRepository.teamMembers(teamId)).map((m) => m.user);
    if (members.length === 0) {
      return { rows: [], grid: emptyGrid(now, week), projects: [], unestimatedSprintIds: new Set() };
    }
    const issues = await WorkloadRepository.openIssuesForUsers(
      members.map((m) => m.id),
      actor.organizationId,
      { activeSprintOnly },
    );
    return aggregatePeople(members, issues, week, now, activeSprintOnly, parts);
  },

  // A lead's project (BR-17): its active members, plus anyone else still
  // assigned open work there, counting that project's work only. Scope was
  // checked by the caller.
  async aggregateProject(
    actor: Actor,
    projectId: string,
    week: WorkingWeek = DEFAULT_WORKING_WEEK,
    now: Date = new Date(),
    activeSprintOnly = false,
    parts: WorkloadParts = "all",
  ): Promise<Aggregate> {
    const [members, issues] = await Promise.all([
      WorkloadRepository.projectMembers(projectId),
      WorkloadRepository.openAssignedIssuesInProject(projectId, actor.organizationId, activeSprintOnly),
    ]);
    const people: Person[] = members.map((m) => m.user);
    const known = new Set(people.map((p) => p.id));
    const others = [
      ...new Set(
        issues
          .map((i) => i.assigneeId)
          .filter((id): id is string => id !== null && !known.has(id)),
      ),
    ];
    if (others.length > 0) {
      people.push(...(await WorkloadRepository.activeUsersByIds(others, actor.organizationId)));
    }
    return aggregatePeople(people, issues, week, now, activeSprintOnly, parts);
  },

  async unassigned(
    actor: Actor,
    projectIds: string[],
    activeSprintOnly: boolean,
  ): Promise<WorkloadUnassignedDto> {
    if (projectIds.length === 0) return EMPTY_UNASSIGNED;
    const groups = await WorkloadRepository.unassignedBySprint(
      projectIds,
      actor.organizationId,
      activeSprintOnly,
    );
    const openIssues = groups.reduce((n, g) => n + g._count._all, 0);
    const sprintIds = new Set(groups.flatMap((g) => (g.sprintId ? [g.sprintId] : [])));
    return {
      openIssues,
      projectIds: openIssues > 0 ? projectIds : [],
      sprintId: activeSprintOnly ? only(sprintIds) : null,
    };
  },

  // Drill-in (BR-11): one person's open issues, scope-checked exactly like the
  // summary — being able to see a number never implies being able to see the
  // work behind it — and narrowed like the page it was opened from.
  async getUserIssues(
    actor: Actor,
    userId: string,
    selection: WorkloadUserQuery = {},
  ): Promise<WorkloadIssueDto[]> {
    await this.assertCanSeeUser(actor, userId, selection.projectId);
    // A management read is on the trail (ADR-0096 §4). A lead's project view
    // is not one: it is granted by the project, whose issues every employee
    // may already read (03_projects BR-7), not by the people rule.
    if (!selection.projectId) await ManagementViewAudit.record(actor, userId, "WORKLOAD");

    // Rank first, cut second. Remaining effort needs logged time, which the
    // issue query can't sort by, so taking 50 there by priority could leave out
    // the largest piece of work a person has.
    const open = await WorkloadRepository.openEstimatesForUser(
      userId,
      actor.organizationId,
      PERSON_QUEUE_CAP,
      { projectId: selection.projectId, activeSprintOnly: selection.sprint === "active" },
    );
    if (open.length === 0) return [];
    const grouped = await WorkloadRepository.loggedByIssue(open.map((i) => i.id));
    const loggedByIssue = new Map(grouped.map((g) => [g.issueId, g._sum.minutes ?? 0]));
    const top = open
      .map((i) => ({
        id: i.id,
        remaining: remainingMinutes(i.estimateMinutes, loggedByIssue.get(i.id) ?? 0),
      }))
      .sort((a, b) => b.remaining - a.remaining)
      .slice(0, DRILL_IN_LIMIT);

    const rows = await WorkloadRepository.openIssuesForUserDetailed(
      userId,
      actor.organizationId,
      top.map((i) => i.id),
    );
    const byId = new Map(rows.map((r) => [r.id, r]));

    return top
      .flatMap((t) => byId.get(t.id) ?? [])
      .map((i) => {
        const logged = loggedByIssue.get(i.id) ?? 0;
        return {
          id: i.id,
          key: i.key,
          title: i.title,
          type: i.type,
          status: i.status,
          priority: i.priority,
          projectId: i.project.id,
          projectKey: i.project.key,
          projectName: i.project.name,
          estimateMinutes: i.estimateMinutes,
          loggedMinutes: logged,
          remainingMinutes: remainingMinutes(i.estimateMinutes, logged),
          dueDate: i.dueDate ? i.dueDate.toISOString() : null,
        };
      });
  },

  // A grid cell's issues (BR-22), or a person's Total (BR-23): the person's
  // open issues the grid read, each placed by the grid's own allocation, kept
  // where it put minutes in this column, one page at a time (WL-13). Same
  // scope and audit as the drill-in (BR-11); `now` is injectable for the same
  // reason as getWorkload's.
  async getCellIssues(
    actor: Actor,
    userId: string,
    query: WorkloadCellQuery,
    clock: Date = new Date(),
  ): Promise<WorkloadCellIssuesDto> {
    const [week, now] = await Promise.all([
      workingWeekFor(actor.organizationId),
      orgToday(actor.organizationId, clock),
    ]);
    const { horizon, column, label, after } = listRequest(query, now, week.daysPerWeek);

    await this.assertCanSeeCell(actor, userId, query);
    // The drill-in's read, so the drill-in's row (ADR-0096 §4); written before
    // anything is read, on every page as the issue list's group pages do (the
    // day's dedupe keeps it one row), and not for a lead's project (BR-11).
    if (!query.projectId) await ManagementViewAudit.record(actor, userId, "WORKLOAD");

    const issues = await WorkloadRepository.openIssuesForCell(userId, actor.organizationId, {
      projectId: query.projectId,
      activeSprintOnly: query.sprint === "active",
    });
    const res = await placeAndPage(issues, column, horizon, now, week.daysPerWeek, after);

    return {
      userId,
      week: query.week,
      label,
      minutes: res.minutes,
      issueCount: res.issueCount,
      issues: res.page.map(toCellIssue),
      nextCursor: res.nextCursor,
    };
  },

  // A Total-row figure's issues (BR-23): one column across every person of
  // the grid — a team's active direct members, or a lead's project's people
  // counting that project's work — read by the grid's own queries. A team
  // roll-up like the grid itself, so no MANAGEMENT_VIEW (ADR-0096 §4): a
  // single person's work is opened, and audited, from their own row.
  async getColumnIssues(
    actor: Actor,
    query: WorkloadColumnQuery,
    clock: Date = new Date(),
  ): Promise<WorkloadColumnIssuesDto> {
    const [week, now] = await Promise.all([
      workingWeekFor(actor.organizationId),
      orgToday(actor.organizationId, clock),
    ]);
    const { horizon, column, label, after } = listRequest(query, now, week.daysPerWeek);
    const activeSprintOnly = query.sprint === "active";

    let issues;
    if (query.projectId) {
      const led = await ledProjectsFor(actor);
      if (!led.some((p) => p.id === query.projectId)) throw new NotFoundError("Project not found.");
      issues = await WorkloadRepository.openColumnIssuesInProject(query.projectId, actor.organizationId, activeSprintOnly);
    } else if (query.teamId) {
      await assertTeamInScope(actor, query.teamId, await PeopleVisibility.scope(actor, OrgWide.WORK));
      const members = await WorkloadRepository.teamMembers(query.teamId);
      issues = members.length
        ? await WorkloadRepository.openColumnIssuesForUsers(
            members.map((m) => m.user.id),
            actor.organizationId,
            { activeSprintOnly },
          )
        : [];
    } else {
      // The schema requires one; kept so a direct caller can't read "everyone".
      throw new ValidationError("Choose a team or a project.");
    }

    const res = await placeAndPage(issues, column, horizon, now, week.daysPerWeek, after);
    return {
      week: query.week,
      label,
      minutes: res.minutes,
      issueCount: res.issueCount,
      issues: res.page.flatMap((p) =>
        // Both reads require an assignee; the column is nullable.
        p.issue.assignee
          ? [{ ...toCellIssue(p), assigneeId: p.issue.assignee.id, assigneeName: p.issue.assignee.name }]
          : [],
      ),
      nextCursor: res.nextCursor,
    };
  },

  // BR-11's check, then what makes the person a row of THIS grid: with a team,
  // the team is in scope and they are one of its active direct members (BR-7);
  // otherwise an active account, as every grid row is. A list for someone the
  // grid doesn't show would be a number nobody can see.
  async assertCanSeeCell(actor: Actor, userId: string, query: WorkloadCellQuery): Promise<void> {
    if (query.projectId) {
      await this.assertCanSeeUser(actor, userId, query.projectId);
    } else {
      const scope = await PeopleVisibility.scope(actor, OrgWide.WORK);
      if (!(await PeopleVisibility.canViewUserWork(actor, userId, OrgWide.WORK, scope))) {
        throw new NotFoundError("Person not found.");
      }
      if (query.teamId) {
        await assertTeamInScope(actor, query.teamId, scope);
        const members = await WorkloadRepository.teamMembers(query.teamId);
        if (!members.some((m) => m.user.id === userId)) throw new NotFoundError("Person not found.");
        return;
      }
    }
    const active = await WorkloadRepository.activeUsersByIds([userId], actor.organizationId);
    if (active.length === 0) throw new NotFoundError("Person not found.");
  },

  // The caller's own queue, for Home (02_home.md BR-17). Always allowed — it is
  // their own work — and never includes anyone else, so it needs no scope check.
  async getMyQueue(actor: Actor): Promise<PersonalWorkloadDto> {
    const [week, issues, canViewTeam] = await Promise.all([
      workingWeekFor(actor.organizationId),
      WorkloadRepository.openEstimatesForUser(actor.userId, actor.organizationId, PERSON_QUEUE_CAP + 1),
      this.hasScope(actor),
    ]);
    const counted = issues.slice(0, PERSON_QUEUE_CAP);
    const grouped = counted.length
      ? await WorkloadRepository.loggedByIssue(counted.map((i) => i.id))
      : [];
    const logged = new Map(grouped.map((g) => [g.issueId, g._sum.minutes ?? 0]));
    const remaining = counted.reduce(
      (sum, i) => sum + remainingMinutes(i.estimateMinutes, logged.get(i.id) ?? 0),
      0,
    );
    const capacity = weeklyCapacityMinutes(week);
    return {
      openIssues: counted.length,
      unestimated: counted.filter((i) => i.estimateMinutes === null).length,
      remainingMinutes: remaining,
      weeksOfWork: weeksOfWork(remaining, capacity),
      status: workloadStatus(exactWeeks(remaining, capacity), counted.length),
      workingWeek: toWorkingWeekDto(week),
      truncated: issues.length > PERSON_QUEUE_CAP,
      canViewTeam,
    };
  },

  // Whether the Workload page has anything to show this caller: a team in
  // scope, or a project they lead (BR-8). Drives the sidebar link and Home's;
  // the page itself re-resolves scope on every request.
  async hasScope(actor: Actor): Promise<boolean> {
    const scope = await resolveScope(actor);
    if (scope === null || scope.length > 0) return true;
    return (await WorkloadRepository.leadsAnyProject(actor.userId, actor.organizationId)) !== null;
  },

  // A caller may see a person only if that person is a direct member of a team
  // in their scope. Admins with MANAGE_TEAMS may see anyone in their own org —
  // still org-checked, so a cross-tenant id 404s rather than returning empty.
  // With a project (BR-17), the caller must lead it and the person must be in
  // it; the issues returned are then that project's only. That path is a
  // project scope beside the people rule (ADR-0096 matrix), not part of it.
  async assertCanSeeUser(actor: Actor, userId: string, projectId?: string): Promise<void> {
    if (projectId) {
      const led = await ledProjectsFor(actor);
      if (!led.some((p) => p.id === projectId)) throw new NotFoundError("Project not found.");
      if (userId === actor.userId) return;
      const inProject = await WorkloadRepository.personInProject(
        userId,
        projectId,
        actor.organizationId,
      );
      if (!inProject) throw new NotFoundError("Person not found.");
      return;
    }

    if (!(await PeopleVisibility.canViewUserWork(actor, userId, OrgWide.WORK))) {
      throw new NotFoundError("Person not found.");
    }
  },
};
