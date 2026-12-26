import { TimesheetRepository } from "@/features/timesheets/repositories/timesheet.repository";
import { zoneInForce } from "@/shared/lib/org-day";
import { loadContext, requirePeriod, requirePeriodStart } from "@/features/timesheets/services/timesheet.service";
import { isLocked, periodFor } from "@/features/timesheets/services/timesheet-week";
import { scopeIsEmpty, timeScope } from "@/features/timesheets/services/time-scope";
import { addDays, deadlineFor, fromIsoDate, toIsoDate, todayIn, type IsoDate } from "@/features/timesheets/lib/period";
import { expectedFigures, planDays } from "@/features/timesheets/lib/rules";
import { isOverdue, teamSummary } from "@/features/timesheets/lib/team-week";
import { PeopleVisibility } from "@/features/authorization/services/people-visibility.service";
import { NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import type { TimesheetTeamPersonDto, TimesheetTeamWeekDto } from "@/features/timesheets/types/timesheet.types";
import type { TeamWeekQuery } from "@/features/timesheets/validation/timesheet.schemas";

function encodeCursor(value: { n: string; i: string }): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function decodeCursor(cursor: string): { name: string; id: string } | undefined {
  try {
    const v: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (v && typeof v === "object" && "n" in v && "i" in v && typeof v.n === "string" && typeof v.i === "string") {
      return { name: v.n, id: v.i };
    }
  } catch {
    // An unreadable cursor starts from the top rather than failing the page.
  }
  return undefined;
}

export const TimesheetTeamService = {
  /**
   * GET /timesheets/team (ADR-0083 §4, 38_timesheet_approvals BR-14–BR-19):
   * one period for the active people in the caller's time scope, minus the
   * caller. Three reads for the page and two for the tiles, never one per
   * person. An empty scope is a 404 (BR-3).
   */
  async week(actor: Actor, query: TeamWeekQuery): Promise<TimesheetTeamWeekDto> {
    const scope = await timeScope(actor);
    if (scopeIsEmpty(scope)) throw new NotFoundError("Nothing to show.");

    const ctx = await loadContext(actor.organizationId);
    // The organization's today (ADR-0095).
    const period = query.periodStart
      ? requirePeriodStart(ctx, query.periodStart)
      : requirePeriod(ctx, todayIn(zoneInForce(ctx.policies)));
    const policy = period.policy;
    const today = todayIn(policy.timezone);
    const deadline = deadlineFor(period.end, policy);
    const deadlinePassed = Date.now() > deadline.getTime();
    const teams = await PeopleVisibility.teamsInScope(actor, scope.orgWide);

    // BR-15: a team includes its descendants; "none" is for org-wide viewers.
    let userIds: string[] | null = scope.orgWide ? null : [...scope.managed];
    let noTeam = false;
    if (query.teamId === "none") {
      if (!scope.orgWide) throw new NotFoundError("Team not found.");
      noTeam = true;
    } else if (query.teamId) {
      if (!teams.some((t) => t.id === query.teamId)) throw new NotFoundError("Team not found.");
      const members = (await PeopleVisibility.memberIdsOfTeamTree(actor, query.teamId)) ?? new Set<string>();
      userIds = userIds ? userIds.filter((id) => members.has(id)) : [...members];
    }

    const periodStart = fromIsoDate(period.start);
    const base = { organizationId: actor.organizationId, userIds, excludeUserId: actor.userId, noTeam };
    const [people, counts, rows] = await Promise.all([
      TimesheetRepository.teamPeopleCount(base),
      TimesheetRepository.teamStatusCounts({ ...base, periodStart }),
      TimesheetRepository.teamPeople({
        ...base,
        q: query.q || undefined,
        periodStart,
        status: query.status,
        after: query.cursor ? decodeCursor(query.cursor) : undefined,
        take: query.limit + 1,
      }),
    ]);
    const summary = teamSummary(people, counts, deadlinePassed);
    // The tiles already count each status; only a search needs its own count.
    const total = query.q
      ? await TimesheetRepository.teamPeopleMatching({ ...base, q: query.q, periodStart, status: query.status })
      : { all: summary.people, not_submitted: summary.notSubmitted, waiting: summary.waiting, returned: summary.returned, approved: summary.approved }[query.status];
    const page = rows.slice(0, query.limit);
    const ids = page.map((p) => p.id);

    const days: IsoDate[] = [];
    for (let d = period.start; d <= period.end; d = addDays(d, 1)) days.push(d);
    const from = fromIsoDate(period.start);
    const to = fromIsoDate(period.end);
    const hrConnected = ctx.settings.hrConnectedAt !== null;
    const [sheets, minutes, holidays, leave] = await Promise.all([
      TimesheetRepository.sheetsForUsers(ids, periodStart),
      TimesheetRepository.dayMinutesByUser(actor.organizationId, ids, from, to),
      hrConnected ? TimesheetRepository.holidays(actor.organizationId, from, to) : Promise.resolve([]),
      hrConnected ? TimesheetRepository.approvedLeaveForUsers(ids, from, to) : Promise.resolve([]),
    ]);
    const sheetOf = new Map(sheets.map((s) => [s.userId, s]));
    const holidayMap = new Map(holidays.map((h) => [toIsoDate(h.date), h.name]));

    const items: TimesheetTeamPersonDto[] = page.map((p) => {
      const sheet = sheetOf.get(p.id) ?? null;
      const dayMinutes = days.map(
        (d) => minutes.find((m) => m.userId === p.id && toIsoDate(m.workDate) === d)?.minutes ?? 0,
      );
      const plan = planDays({
        days,
        weekStartDay: policy.weekStartDay,
        workingMinutesPerDay: ctx.settings.workingMinutesPerDay,
        workingDaysPerWeek: ctx.settings.workingDaysPerWeek,
        hrConnected,
        holidays: holidayMap,
        leave: new Map(
          leave.filter((l) => l.userId === p.id).map((l) => [toIsoDate(l.date), { minutes: l.minutes, type: l.type }]),
        ),
      });
      const status = sheet ? sheet.status : "NOT_STARTED";
      return {
        user: { id: p.id, name: p.name, avatarUrl: p.avatarUrl },
        team: p.teamMemberships[0]?.team.name ?? null,
        timesheetId: sheet?.id ?? null,
        status,
        autoApproved: sheet?.autoApproved ?? false,
        locked: sheet ? isLocked(sheet, policy, today) : false,
        submittedLate: sheet?.submittedLate ?? false,
        resubmitted: (sheet?.round ?? 1) > 1,
        overdue: isOverdue(status, deadlinePassed),
        dayMinutes,
        loggedMinutes: dayMinutes.reduce((a, b) => a + b, 0),
        // The same figure the person's own week shows: frozen once submitted
        // (audit T-16, 36 BR-8).
        expectedMinutes: expectedFigures(plan, today, sheet?.expectedMinutesAtSubmit ?? null).weekMinutes,
      };
    });
    // Weekend by weekday from the policy's week start, as the plan decides it
    // (audit T-17), not "the period's last days": a short period after a
    // policy change does not start on the week start.
    const weekend = planDays({
      days,
      weekStartDay: policy.weekStartDay,
      workingMinutesPerDay: ctx.settings.workingMinutesPerDay,
      workingDaysPerWeek: ctx.settings.workingDaysPerWeek,
      hrConnected: false,
      holidays: new Map(),
      leave: new Map(),
    }).map((d) => d.kind === "WEEKEND");
    const previousStart = periodFor(ctx.policies, addDays(period.start, -1))?.start ?? addDays(period.start, -7);
    const nextStart = periodFor(ctx.policies, addDays(period.end, 1))?.start ?? addDays(period.end, 1);

    const last = page.at(-1);
    return {
      period: {
        start: period.start,
        end: period.end,
        deadline: deadline.toISOString(),
        days,
        // For the day cells: the working days are the period's first N (BR-13),
        // and a day over the working day reads coral.
        workingDays: ctx.settings.workingDaysPerWeek,
        workingMinutesPerDay: ctx.settings.workingMinutesPerDay,
        weekend,
        overtimeMinutes: policy.overtimeDailyMinutes ?? ctx.settings.workingMinutesPerDay,
        previousStart,
        nextStart,
      },
      teams,
      everyone: scope.orgWide,
      summary,
      total,
      items,
      nextCursor: rows.length > query.limit && last ? encodeCursor({ n: last.name, i: last.id }) : null,
    };
  },
};
