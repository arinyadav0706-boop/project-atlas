import { AuditLogService } from "@/features/admin/services/audit-log.service";
import { zoneInForce } from "@/shared/lib/org-day";
import { AuditAction } from "@/features/admin/audit/audit-actions";
import { TeamService } from "@/features/teams/services/team.service";
import { PeopleVisibility } from "@/features/authorization/services/people-visibility.service";
import { ManagementViewAudit } from "@/features/authorization/services/management-view-audit.service";
import {
  TimeReportRepository,
  type GroupRow,
  type ReportFilter,
} from "@/features/timesheets/repositories/time-report.repository";
import { TimesheetRepository } from "@/features/timesheets/repositories/timesheet.repository";
import { loadContext, type Context } from "@/features/timesheets/services/timesheet.service";
import { TimesheetTeamService } from "@/features/timesheets/services/timesheet-team.service";
import { isLocked, policyAt } from "@/features/timesheets/services/timesheet-week";
import { scopeCovers, scopeIsEmpty, timeScope } from "@/features/timesheets/services/time-scope";
import { daysBetween, fromIsoDate, toIsoDate, todayIn, type IsoDate } from "@/features/timesheets/lib/period";
import {
  CSV_BOM,
  DETAIL_COLUMNS,
  EXPORT_ROW_CAP,
  buildSeries,
  csvHours,
  csvLine,
  csvPercent,
  expectedPerDay,
  presetRange,
  ratio,
  reportFileName,
  summaryColumns,
  teamWeekColumns,
  teamWeekFileName,
  workingDayCount,
  type ExpectedPolicy,
} from "@/features/timesheets/lib/time-report";
import { NotFoundError, ValidationError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import type {
  ReportGroupKind,
  ReportScopeKind,
  TimeReportDto,
  TimeReportGroup,
  TimeReportItemsPage,
  TimeReportRef,
} from "@/features/timesheets/types/time-report.types";
import {
  queryObject,
  timeReportQuerySchema,
  type TimeReportExportQuery,
  type TimeReportItemsQuery,
  type TimeReportQuery,
} from "@/features/timesheets/validation/time-report.schemas";
import type { TeamWeekQuery } from "@/features/timesheets/validation/timesheet.schemas";

// Time reports (36_time_reports v2, ADR-0085). Read-only: nothing here writes
// except the export's audit row (BR-10, BR-20). Who sees whom is ADR-0083's
// timeScope plus self (BR-11); anything outside it is a 404 (BR-13).

type TeamOption = { id: string; name: string; parentId: string | null };

interface ResolvedScope {
  kind: ReportScopeKind;
  label: string;
  /** null = the whole organization. */
  userIds: string[] | null;
  teamId: string | null;
  userId: string | null;
  teams: TeamOption[];
  everyone: boolean;
  canSeeOthers: boolean;
}

const STATUS_LABEL: Record<string, string> = {
  NOT_STARTED: "Not started",
  DRAFT: "Draft",
  SUBMITTED: "Waiting",
  RETURNED: "Returned",
  APPROVED: "Approved",
};

const NONE_LABEL: Record<Exclude<ReportGroupKind, "person">, string> = {
  project: "No project",
  activity: "Issues",
  client: "No client",
};

/** "Product & Design · includes Design" — the scope picker's and file's label. */
function teamLabel(team: TeamOption, teams: TeamOption[]): string {
  const children = teams.filter((t) => t.parentId === team.id).map((t) => t.name);
  if (children.length === 0) return team.name;
  const shown = children.slice(0, 2).join(", ");
  return `${team.name} · includes ${shown}${children.length > 2 ? ` +${children.length - 2}` : ""}`;
}

async function resolveScope(
  actor: Actor,
  q: { scope?: ReportScopeKind; teamId?: string; userId?: string },
): Promise<ResolvedScope> {
  const scope = await timeScope(actor);
  const canSeeOthers = !scopeIsEmpty(scope);
  const teams = canSeeOthers ? await PeopleVisibility.teamsInScope(actor, scope.orgWide) : [];
  const ids = new Set(teams.map((t) => t.id));
  const roots = teams.filter((t) => !t.parentId || !ids.has(t.parentId));

  // Default (BR-3 §5): holders open on everyone, managers on their first team.
  const kind: ReportScopeKind = q.scope ?? (scope.orgWide ? "everyone" : roots.length > 0 ? "team" : "me");
  const base = { kind, teams, everyone: scope.orgWide, canSeeOthers, teamId: null, userId: null };

  if (kind === "me") return { ...base, label: "Your time", userIds: [actor.userId] };
  if (kind === "everyone") {
    if (!scope.orgWide) throw new NotFoundError("Nothing to show.");
    return { ...base, label: "Everyone", userIds: null };
  }
  if (kind === "team") {
    const team = teams.find((t) => t.id === (q.teamId ?? roots[0]?.id));
    if (!team) throw new NotFoundError("Team not found.");
    const members = (await PeopleVisibility.memberIdsOfTeamTree(actor, team.id)) ?? new Set<string>();
    // Team scopes never include the viewer (ADR-0083 §2).
    const userIds = [...members].filter((id) => id !== actor.userId && (scope.orgWide || scope.managed.has(id)));
    return { ...base, label: teamLabel(team, teams), userIds, teamId: team.id };
  }
  const userId = q.userId ?? actor.userId;
  if (userId !== actor.userId && !scopeCovers(scope, userId)) throw new NotFoundError("Person not found.");
  const person = await TimeReportRepository.userInOrg(actor.organizationId, userId);
  if (!person) throw new NotFoundError("Person not found.");
  // One person's time is a management read (ADR-0096 §4); a team or everyone
  // is a roll-up and is not. Self writes nothing.
  await ManagementViewAudit.record(actor, userId, "TIME_REPORT");
  return { ...base, label: person.name, userIds: [userId], userId };
}

function reportPolicies(ctx: Context): ExpectedPolicy[] {
  return ctx.policies.map((p) => ({ effectiveFrom: toIsoDate(p.effectiveFrom), weekStartDay: p.weekStartDay }));
}

function resolvePeriod(ctx: Context, from?: IsoDate, to?: IsoDate) {
  const latest = ctx.policies.at(-1)!;
  // The organization's today (ADR-0095): the zone of the policy in force, not
  // of one merely scheduled.
  const today = todayIn(zoneInForce(ctx.policies));
  const range = from && to ? { from, to } : presetRange("this_month", today, (policyAt(ctx.policies, today) ?? latest).weekStartDay);
  return { ...range, today };
}

/** A project, activity or client filter: logged is then a slice of the week, expected is not. */
export function isNarrowed(filters: TimeReportDto["filters"]): boolean {
  return Boolean(filters.project || filters.activity || filters.client);
}

async function filterRefs(organizationId: string, q: { projectId?: string; activityId?: string; clientId?: string }) {
  const [projects, activities, clients] = await Promise.all([
    TimeReportRepository.projectsByIds(organizationId, q.projectId ? [q.projectId] : []),
    TimeReportRepository.activitiesByIds(organizationId, q.activityId ? [q.activityId] : []),
    TimeReportRepository.clientsByIds(organizationId, q.clientId ? [q.clientId] : []),
  ]);
  // BR-13: a filter that isn't this organization's is a 404, not an empty page.
  if (q.projectId && !projects[0]) throw new NotFoundError("Project not found.");
  if (q.activityId && !activities[0]) throw new NotFoundError("Activity not found.");
  if (q.clientId && !clients[0]) throw new NotFoundError("Client not found.");
  const ref = (r: { id: string; name: string } | undefined): TimeReportRef | null => (r ? { id: r.id, name: r.name } : null);
  return { project: ref(projects[0]), activity: ref(activities[0]), client: ref(clients[0]) };
}

interface BuiltReport {
  dto: TimeReportDto;
  /** Every group row, unpaged, for the Summary CSV. */
  allGroups: TimeReportGroup[];
  emails: Map<string, string>;
  filter: ReportFilter;
}

async function build(actor: Actor, q: TimeReportQuery): Promise<BuiltReport> {
  const resolved = await resolveScope(actor, q);
  const ctx = await loadContext(actor.organizationId);
  const { from, to, today } = resolvePeriod(ctx, q.from, q.to);
  const onePerson = resolved.kind === "me" || resolved.kind === "person";
  // BR-3: Person is pointless for one person.
  const groupBy: ReportGroupKind = onePerson
    ? q.groupBy && q.groupBy !== "person"
      ? q.groupBy
      : "project"
    : (q.groupBy ?? "person");
  const filters = await filterRefs(actor.organizationId, q);
  const narrowed = isNarrowed(filters);
  const filter: ReportFilter = {
    organizationId: actor.organizationId,
    userIds: resolved.userIds,
    from,
    to,
    approvedOnly: q.counts === "approved",
    projectId: q.projectId,
    activityId: q.activityId,
    clientId: q.clientId,
  };

  const [totals, byDay, groupRows, active] = await Promise.all([
    TimeReportRepository.totals(filter),
    TimeReportRepository.byDay(filter),
    TimeReportRepository.groups(filter, groupBy),
    resolved.userIds && resolved.userIds.length === 0
      ? Promise.resolve([])
      : TimeReportRepository.activePeople(actor.organizationId, resolved.userIds),
  ]);

  // ── Expected (BR-7, 12_Metrics §10) ───────────────────────────────────────
  const days = daysBetween(from, to);
  const through: IsoDate = to < today ? to : today;
  const policies = reportPolicies(ctx);
  const { workingMinutesPerDay, workingDaysPerWeek } = ctx.settings;
  const hrConnected = ctx.settings.hrConnectedAt !== null;
  const basePerDay = expectedPerDay(days, through, policies, workingMinutesPerDay, workingDaysPerWeek);
  const expectedOf = new Map<string, number>();
  const expectedByDay = new Map<IsoDate, number>();
  if (hrConnected && active.length > 0) {
    const [holidays, leave] = await Promise.all([
      TimesheetRepository.holidays(actor.organizationId, fromIsoDate(from), fromIsoDate(through)),
      TimesheetRepository.approvedLeaveForUsers(
        active.map((p) => p.id),
        fromIsoDate(from),
        fromIsoDate(through),
      ),
    ]);
    const holidayMap = new Map(holidays.map((h) => [toIsoDate(h.date), h.name]));
    const leaveOf = new Map<string, Map<IsoDate, { minutes: number; type: string }>>();
    for (const l of leave) {
      const m = leaveOf.get(l.userId) ?? new Map<IsoDate, { minutes: number; type: string }>();
      m.set(toIsoDate(l.date), { minutes: l.minutes, type: l.type });
      leaveOf.set(l.userId, m);
    }
    for (const p of active) {
      const perDay = expectedPerDay(days, through, policies, workingMinutesPerDay, workingDaysPerWeek, {
        hrConnected,
        holidays: holidayMap,
        leave: leaveOf.get(p.id) ?? new Map(),
      });
      let sum = 0;
      for (const [d, v] of perDay) {
        sum += v;
        expectedByDay.set(d, (expectedByDay.get(d) ?? 0) + v);
      }
      expectedOf.set(p.id, sum);
    }
  } else {
    let each = 0;
    for (const [d, v] of basePerDay) {
      each += v;
      expectedByDay.set(d, v * active.length);
    }
    for (const p of active) expectedOf.set(p.id, each);
  }
  const expectedMinutes = [...expectedOf.values()].reduce((a, b) => a + b, 0);

  const logged = new Map(byDay.map((r) => [toIsoDate(r.day), { billable: r.billable, total: r.logged }]));
  const weekStartDay = (policyAt(ctx.policies, to) ?? ctx.policies.at(-1)!).weekStartDay;
  const series = buildSeries(from, to, logged, expectedByDay, weekStartDay);

  // ── Groups ────────────────────────────────────────────────────────────────
  const emails = new Map<string, string>();
  const allGroups = await groupsOf(actor.organizationId, groupBy, groupRows, totals.logged, {
    active,
    expectedOf,
    emails,
    filter,
  });
  const page = groupBy === "person" ? q.page : 1;
  const limit = groupBy === "person" ? q.limit : Math.max(allGroups.length, 1);
  const items = allGroups.slice((page - 1) * limit, page * limit);

  // ── A person's extras (BR-9) ──────────────────────────────────────────────
  let person: TimeReportDto["person"] = null;
  let weeks: TimeReportDto["weeks"] = [];
  if (resolved.kind === "person" || resolved.kind === "me") {
    const userId = resolved.userId ?? actor.userId;
    const [user, teamNames, w] = await Promise.all([
      TimeReportRepository.userInOrg(actor.organizationId, userId),
      TeamService.teamNamesOf([userId]),
      TimeReportRepository.weeks({ ...filter, userId }),
    ]);
    if (user) {
      person = {
        id: user.id,
        name: user.name,
        email: user.email,
        avatarUrl: user.avatarUrl,
        team: teamNames.get(user.id) ?? null,
        active: user.isActive,
      };
    }
    const inPeriod = new Map(w.minutes.map((m) => [m.timesheetId, m.logged]));
    weeks = w.sheets
      .filter((s) => !filter.approvedOnly || s.status === "APPROVED")
      .slice(0, 53)
      .map((s) => {
        const policy = ctx.policies.find((p) => p.id === s.policyId) ?? ctx.policies.at(-1)!;
        return {
          timesheetId: s.id,
          periodStart: toIsoDate(s.periodStart),
          periodEnd: toIsoDate(s.periodEnd),
          status: s.status,
          locked: isLocked(s, policy, today),
          loggedMinutes: inPeriod.get(s.id) ?? 0,
        };
      });
  }

  const peopleInScope = onePerson ? 1 : active.length;
  const dto: TimeReportDto = {
    period: { from, to, expectedThrough: from <= today ? through : null, today },
    scope: {
      kind: resolved.kind,
      label: resolved.label,
      people: peopleInScope,
      teamId: resolved.teamId,
      userId: resolved.userId,
    },
    teams: resolved.teams,
    everyone: resolved.everyone,
    canSeeOthers: resolved.canSeeOthers,
    counts: q.counts,
    groupBy,
    filters,
    workingWeek: { weekStartDay, workingDaysPerWeek, workingDays: workingDayCount(basePerDay) },
    hrConnected,
    totals: {
      loggedMinutes: totals.logged,
      billableMinutes: totals.billable,
      expectedMinutes,
      billableShare: ratio(totals.billable, totals.logged),
      // Expected is the whole working week; under a project, activity or
      // client filter the logged side is a slice of it, so a ratio would read
      // as a shortfall that isn't one (36 BR-8, audit T-18).
      loggedVsExpected: narrowed ? null : ratio(totals.logged, expectedMinutes),
      peopleInScope,
      peopleWithTime: totals.people,
      daysLogged: totals.days,
      logCount: totals.logs,
    },
    series,
    groups: { total: allGroups.length, page, limit, items },
    person,
    weeks,
  };
  return { dto, allGroups, emails, filter };
}

async function groupsOf(
  organizationId: string,
  groupBy: ReportGroupKind,
  rows: GroupRow[],
  totalLogged: number,
  extra: {
    active: { id: string; name: string; email: string; avatarUrl: string | null }[];
    expectedOf: Map<string, number>;
    emails: Map<string, string>;
    filter: ReportFilter;
  },
): Promise<TimeReportGroup[]> {
  const ids = rows.map((r) => r.key).filter((k): k is string => k !== null);
  const byLogged = (a: TimeReportGroup, b: TimeReportGroup) =>
    b.loggedMinutes - a.loggedMinutes || a.label.localeCompare(b.label);
  const shareOf = (n: number) => ratio(n, totalLogged);

  if (groupBy === "person") {
    // Every active person in scope has a row, even at 0h; a deactivated one
    // only when they logged time (BR-7).
    const rowOf = new Map(rows.map((r) => [r.key, r]));
    const known = new Map<string, { id: string; name: string; email: string; avatarUrl: string | null }>(
      extra.active.map((p) => [p.id, p]),
    );
    const missing = ids.filter((id) => !known.has(id));
    for (const u of await TimeReportRepository.usersByIds(organizationId, missing)) known.set(u.id, u);
    const teamNames = await TeamService.teamNamesOf([...known.keys()]);
    const out: TimeReportGroup[] = [];
    for (const p of known.values()) {
      const r = rowOf.get(p.id);
      extra.emails.set(p.id, p.email);
      out.push({
        kind: "person",
        id: p.id,
        label: p.name,
        sublabel: teamNames.get(p.id) ?? null,
        avatarUrl: p.avatarUrl,
        archived: false,
        loggedMinutes: r?.logged ?? 0,
        billableMinutes: r?.billable ?? 0,
        expectedMinutes: extra.expectedOf.get(p.id) ?? 0,
        share: shareOf(r?.logged ?? 0),
        code: null,
        people: 1,
        daysLogged: r?.days ?? 0,
      });
    }
    return out.sort(byLogged);
  }

  const labels = new Map<string, { label: string; sublabel: string | null; archived: boolean; code?: string }>();
  if (groupBy === "project") {
    for (const p of await TimeReportRepository.projectsByIds(organizationId, ids)) {
      labels.set(p.id, { label: p.name, sublabel: p.client?.name ?? null, archived: false, code: p.key });
    }
  } else if (groupBy === "activity") {
    for (const a of await TimeReportRepository.activitiesByIds(organizationId, ids)) {
      labels.set(a.id, { label: a.name, sublabel: a.category.name, archived: a.archivedAt !== null });
    }
  } else {
    const [clients, projects] = await Promise.all([
      TimeReportRepository.clientsByIds(organizationId, ids),
      TimeReportRepository.clientProjects(extra.filter),
    ]);
    const projectsOf = new Map<string, string[]>();
    for (const p of projects) projectsOf.set(p.clientId, [...(projectsOf.get(p.clientId) ?? []), p.projectName]);
    for (const c of clients) {
      const names = (projectsOf.get(c.id) ?? []).sort((a, b) => a.localeCompare(b));
      labels.set(c.id, { label: c.name, sublabel: names.length ? names.join(", ") : null, archived: c.archivedAt !== null });
    }
  }

  let none: TimeReportGroup | null = null;
  const out: TimeReportGroup[] = [];
  for (const r of rows) {
    const l = r.key ? labels.get(r.key) : undefined;
    const group: TimeReportGroup = {
      kind: groupBy,
      id: r.key,
      label: r.key ? (l?.label ?? "Unknown") : NONE_LABEL[groupBy],
      sublabel: l?.sublabel ?? null,
      code: l?.code ?? null,
      avatarUrl: null,
      archived: l?.archived ?? false,
      loggedMinutes: r.logged,
      billableMinutes: r.billable,
      expectedMinutes: null,
      share: shareOf(r.logged),
      people: r.people,
      daysLogged: r.days,
    };
    if (r.key === null) none = group;
    else out.push(group);
  }
  out.sort(byLogged);
  // 36 §5: the No project / No client row sits last, whatever its size.
  return none ? [...out, none] : out;
}

function encodeOffset(n: number): string {
  return Buffer.from(String(n)).toString("base64url");
}

function decodeOffset(cursor: string | undefined): number {
  if (!cursor) return 0;
  const n = Number(Buffer.from(cursor, "base64url").toString("utf8"));
  return Number.isInteger(n) && n >= 0 && n <= 1_000_000 ? n : 0;
}

/** A stream of CSV text from an async source of lines, pulled on demand. */
function csvStream(source: AsyncGenerator<string>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value, done } = await source.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(value));
    },
    async cancel() {
      await source.return(undefined);
    },
  });
}

export interface CsvFile {
  filename: string;
  body: ReadableStream<Uint8Array>;
}

const DETAIL_BATCH = 2000;

const ALL_LABEL: Record<ReportGroupKind, string> = {
  person: "people",
  project: "projects",
  activity: "activities",
  client: "clients",
};

function exportParams(q: TimeReportExportQuery | TeamWeekQuery, extra: Record<string, unknown>): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(q)) if (v !== undefined && k !== "page" && k !== "limit" && k !== "cursor") params[k] = v;
  return { ...params, ...extra };
}

export const TimeReportService = {
  /** GET /timesheets/reports (BR-1–BR-14). */
  async report(actor: Actor, q: TimeReportQuery): Promise<TimeReportDto> {
    return (await build(actor, q)).dto;
  },

  /**
   * The drill-down breadcrumb's label for the view it came from. Resolved
   * through the same scope check, so a hand-edited `back` can't name a team
   * the caller can't see; anything unreadable just drops the breadcrumb.
   */
  async backLabel(actor: Actor, back: string): Promise<string | null> {
    const parsed = timeReportQuerySchema.safeParse(queryObject(new URLSearchParams(back)));
    if (!parsed.success || parsed.data.scope === "person") return null;
    try {
      return (await resolveScope(actor, parsed.data)).label;
    } catch {
      return null;
    }
  },

  /** GET /timesheets/reports/items — a person's work items, 25 at a time (BR-9). */
  async items(actor: Actor, q: TimeReportItemsQuery): Promise<TimeReportItemsPage> {
    await resolveScope(actor, { scope: "person", userId: q.userId });
    const ctx = await loadContext(actor.organizationId);
    const { from, to } = resolvePeriod(ctx, q.from, q.to);
    const offset = decodeOffset(q.cursor);
    const rows = await TimeReportRepository.items(
      {
        organizationId: actor.organizationId,
        userIds: [q.userId],
        from,
        to,
        approvedOnly: q.counts === "approved",
        projectId: q.projectId,
        activityId: q.activityId,
        clientId: q.clientId,
      },
      offset,
      q.limit,
    );
    const pick = <K extends "issueId" | "activityId" | "projectId" | "clientId">(k: K) => [
      ...new Set(rows.map((r) => r[k]).filter((v): v is string => v !== null)),
    ];
    const [issues, activities, projects, clients] = await Promise.all([
      TimeReportRepository.issuesByIds(pick("issueId")),
      TimeReportRepository.activitiesByIds(actor.organizationId, pick("activityId")),
      TimeReportRepository.projectsByIds(actor.organizationId, pick("projectId")),
      TimeReportRepository.clientsByIds(actor.organizationId, pick("clientId")),
    ]);
    const issueOf = new Map(issues.map((i) => [i.id, i]));
    const activityOf = new Map(activities.map((a) => [a.id, a]));
    const projectOf = new Map(projects.map((p) => [p.id, p.name]));
    const clientOf = new Map(clients.map((c) => [c.id, c.name]));
    const total = rows[0]?.total ?? 0;
    return {
      total,
      nextCursor: offset + rows.length < total ? encodeOffset(offset + rows.length) : null,
      items: rows.map((r) => {
        const issue = r.issueId ? issueOf.get(r.issueId) : undefined;
        const activity = r.activityId ? activityOf.get(r.activityId) : undefined;
        return {
          kind: r.issueId ? "issue" : "activity",
          issueId: r.issueId,
          issueKey: issue?.key ?? null,
          issueProjectId: issue?.projectId ?? null,
          title: issue?.title ?? activity?.name ?? "Unknown",
          activityCategory: activity?.category.name ?? null,
          project: r.projectId ? (projectOf.get(r.projectId) ?? null) : null,
          client: r.clientId ? (clientOf.get(r.clientId) ?? null) : null,
          loggedMinutes: r.logged,
          billableMinutes: r.billable,
        };
      }),
    };
  },

  /**
   * GET /timesheets/reports/export (BR-15–BR-20). Scope, range and the row
   * cap are checked before anything is streamed, so a refusal is a plain 422
   * or 404; the audit row is written before the first byte.
   */
  async exportReport(actor: Actor, q: TimeReportExportQuery): Promise<CsvFile> {
    const built = await build(actor, { ...q, page: 1, limit: 25 });
    const { dto, filter } = built;
    const filename = reportFileName(dto.scope.label, dto.period.from, dto.period.to);

    if (q.kind === "summary") {
      const lines = summaryLines(built);
      await audit(actor, "report_summary", exportParams(q, { scopeLabel: dto.scope.label, from: dto.period.from, to: dto.period.to, groupBy: dto.groupBy }), built.allGroups.length);
      return {
        filename,
        body: csvStream(
          (async function* () {
            yield CSV_BOM + lines.join("");
          })(),
        ),
      };
    }

    const rows = dto.totals.logCount;
    if (rows > EXPORT_ROW_CAP) {
      throw new ValidationError(
        `Narrow the period or scope — this export has ${rows.toLocaleString("en-US")} rows; the limit is ${EXPORT_ROW_CAP.toLocaleString("en-US")}.`,
      );
    }
    await audit(actor, "report_detail", exportParams(q, { scopeLabel: dto.scope.label, from: dto.period.from, to: dto.period.to }), rows);
    return { filename, body: csvStream(detailLines(filter)) };
  },

  /** GET /timesheets/team/export (BR-16): the Team tab's week, every page. */
  async exportTeamWeek(actor: Actor, q: TeamWeekQuery): Promise<CsvFile> {
    const pages = [];
    let cursor: string | undefined;
    let first = await TimesheetTeamService.week(actor, { ...q, cursor: undefined, limit: 100 });
    pages.push(first);
    cursor = first.nextCursor ?? undefined;
    // Bounded by the scope's size (≤ the organization) and the row cap.
    while (cursor && pages.length * 100 < EXPORT_ROW_CAP) {
      first = await TimesheetTeamService.week(actor, { ...q, cursor, limit: 100 });
      pages.push(first);
      cursor = first.nextCursor ?? undefined;
    }
    const head = pages[0]!;
    const people = pages.flatMap((p) => p.items);
    const users = await TimeReportRepository.usersByIds(
      actor.organizationId,
      people.map((p) => p.user.id),
    );
    const emailOf = new Map(users.map((u) => [u.id, u.email]));
    const team = q.teamId && q.teamId !== "none" ? head.teams.find((t) => t.id === q.teamId) : undefined;
    // The Team tab's own picker label (29d): one root team reads as itself.
    const ids = new Set(head.teams.map((t) => t.id));
    const roots = head.teams.filter((t) => !t.parentId || !ids.has(t.parentId));
    const allLabel = head.everyone ? "Everyone" : roots.length === 1 ? teamLabel(roots[0]!, head.teams) : "All my teams";
    const label = team ? teamLabel(team, head.teams) : q.teamId === "none" ? "No team" : allLabel;
    const header = teamWeekColumns(head.period.days);
    const lines = [csvLine(header)];
    for (const p of people) {
      lines.push(
        csvLine([
          p.user.name,
          emailOf.get(p.user.id) ?? "",
          p.team ?? "",
          STATUS_LABEL[p.status] ?? p.status,
          p.submittedLate ? "Yes" : "No",
          p.overdue ? "Yes" : "No",
          ...p.dayMinutes.map(csvHours),
          csvHours(p.loggedMinutes),
          csvHours(p.expectedMinutes),
        ]),
      );
    }
    await audit(actor, "team_week", exportParams(q, { scopeLabel: label, periodStart: head.period.start }), people.length);
    return {
      filename: teamWeekFileName(label, head.period.start),
      body: csvStream(
        (async function* () {
          yield CSV_BOM + lines.join("");
        })(),
      ),
    };
  },
};

function summaryLines({ dto, allGroups, emails }: BuiltReport): string[] {
  const t = dto.totals;
  const narrowed = isNarrowed(dto.filters);
  const lines = [csvLine(summaryColumns(dto.groupBy))];
  if (dto.groupBy === "person") {
    for (const g of allGroups) {
      lines.push(
        csvLine([
          g.label,
          (g.id && emails.get(g.id)) || "",
          g.sublabel ?? "",
          csvHours(g.loggedMinutes),
          csvHours(g.expectedMinutes ?? 0),
          csvPercent(narrowed ? null : ratio(g.loggedMinutes, g.expectedMinutes ?? 0)),
          csvHours(g.billableMinutes),
          csvPercent(ratio(g.billableMinutes, g.loggedMinutes)),
          g.daysLogged,
        ]),
      );
    }
    lines.push(
      csvLine([
        `All ${allGroups.length} people`,
        "",
        "",
        csvHours(t.loggedMinutes),
        csvHours(t.expectedMinutes),
        csvPercent(t.loggedVsExpected),
        csvHours(t.billableMinutes),
        csvPercent(t.billableShare),
        "",
      ]),
    );
    return lines;
  }
  for (const g of allGroups) {
    const name = g.kind === "project" && g.code ? `${g.code} ${g.label}` : g.label;
    lines.push(
      csvLine([
        name,
        g.sublabel ?? "",
        csvHours(g.loggedMinutes),
        csvPercent(g.share),
        csvHours(g.billableMinutes),
        csvPercent(ratio(g.billableMinutes, g.loggedMinutes)),
        g.people,
      ]),
    );
  }
  lines.push(
    csvLine([
      `All ${ALL_LABEL[dto.groupBy]}`,
      "",
      csvHours(t.loggedMinutes),
      csvPercent(t.loggedMinutes > 0 ? 1 : null),
      csvHours(t.billableMinutes),
      csvPercent(t.billableShare),
      t.peopleWithTime,
    ]),
  );
  return lines;
}

async function* detailLines(filter: ReportFilter): AsyncGenerator<string> {
  yield CSV_BOM + csvLine(DETAIL_COLUMNS);
  let after: { workDate: string; id: string } | null = null;
  for (;;) {
    const batch = await TimeReportRepository.detail(filter, after, DETAIL_BATCH);
    if (batch.length === 0) return;
    yield batch
      .map((r) =>
        csvLine([
          toIsoDate(r.workDate),
          r.userName,
          r.userEmail,
          r.teamName ?? "",
          r.projectName ?? "",
          r.issueKey ?? "",
          r.issueTitle ?? "",
          r.activityName ?? "",
          r.categoryName ?? "",
          r.clientName ?? "",
          csvHours(r.minutes),
          r.billable ? "Yes" : "No",
          r.note ?? "",
          STATUS_LABEL[r.status] ?? r.status,
        ]),
      )
      .join("");
    if (batch.length < DETAIL_BATCH) return;
    const last = batch[batch.length - 1]!;
    after = { workDate: toIsoDate(last.workDate), id: last.id };
  }
}

function audit(actor: Actor, kind: "report_summary" | "report_detail" | "team_week", params: Record<string, unknown>, rows: number) {
  return AuditLogService.record({
    organizationId: actor.organizationId,
    actorId: actor.userId,
    action: AuditAction.TIME_EXPORTED,
    entityType: "Organization",
    entityId: actor.organizationId,
    afterData: { kind, params, rows },
  });
}

