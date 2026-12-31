import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { issueFilterWhere, type IssueQueryScope } from "@/features/issues/repositories/issue-filter.repository";
import { countIssuesUpTo, issueWhereSql } from "@/features/issues/repositories/issue-where-sql.repository";
import { SavedViewRepository } from "@/features/saved-views/repositories/saved-view.repository";
import { CalendarRepository } from "@/features/calendar/repositories/calendar.repository";
import { TimelineRepository } from "@/features/timeline/repositories/timeline.repository";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";
import { inEachSessionZone } from "./helpers/session-zone";

// Integration — real Postgres. PERF-36: the capped count runs as SQL
// translated from `issueFilterWhere`'s where instead of Prisma's
// `count({ take })`. The oracle is the Prisma count it replaced, over the same
// where: for every filter combination below, both scope shapes and two
// limits (one that caps, one that doesn't), the numbers must be identical.
// Date filters run under three session zones (RP-26).

const TODAY = "2026-12-16"; // a Wednesday: the week is 14–20 December
const DAY = 24 * 60 * 60 * 1000;
const at = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

let scopes: IssueQueryScope[] = [];
// Every project the fixture fills, live or not: the calendar and timeline
// counts are per project and don't check its status themselves.
let projectIds: string[] = [];
let ids: { users: string[]; sprint: string; epic: string; parent: string; label: string; team: string } = {
  users: [],
  sprint: "",
  epic: "",
  parent: "",
  label: "",
  team: "",
};

async function world() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
  const org = await prisma.organization.create({ data: { name: "Cap", domain: "cap.example.com" } });
  const other = await prisma.organization.create({ data: { name: "Other", domain: "other.example.com" } });
  const users = await Promise.all(
    ["ana", "ben", "cy"].map((n, i) =>
      prisma.user.create({
        data: { organizationId: org.id, email: `${n}@cap.example.com`, name: n, isActive: i !== 2 },
      }),
    ),
  );
  const stranger = await prisma.user.create({
    data: { organizationId: other.id, email: "s@other.example.com", name: "s" },
  });
  const mk = (organizationId: string, key: string, extra: { status?: "ARCHIVED"; deletedAt?: Date } = {}) =>
    createProjectWithStatuses({ data: { organizationId, key, name: key, createdBy: users[0]!.id, ...extra } });
  // Two live projects, an archived one and a deleted one, so the
  // `activeProjectsOf` scope has something to leave out; another org's too.
  const live = [await mk(org.id, "ALPHA"), await mk(org.id, "BETA")];
  const archived = await mk(org.id, "OLD", { status: "ARCHIVED" });
  const deleted = await mk(org.id, "GONE", { deletedAt: new Date() });
  const foreign = await mk(other.id, "ALPHA");
  const sprint = await prisma.sprint.create({ data: { projectId: live[0]!.id, name: "S1" } });
  const label = await prisma.label.create({ data: { organizationId: org.id, name: "ui", color: "#000" } });
  const team = await prisma.team.create({ data: { organizationId: org.id, name: "Core" } });
  await prisma.teamMembership.create({ data: { teamId: team.id, userId: users[0]!.id } });

  const statuses = ["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"] as const;
  const priorities = ["HIGHEST", "HIGH", "MEDIUM", "LOW", "LOWEST"] as const;
  const types = ["STORY", "TASK", "BUG"] as const;
  // Titles with LIKE's wildcards and a backslash, so the SEC-7 escaping is
  // exercised; keys whose suffixes a digit search matches.
  const titles = ["Login page", "Fix 50% off_banner", "back\\slash path", "LOGIN api", "billing 12"];
  const projects = [...live, archived, deleted, foreign];
  let n = 0;
  const make = async (i: number, extra: Record<string, unknown> = {}) => {
    n += 1;
    const project = projects[i % projects.length]!;
    const status = statuses[i % statuses.length]!;
    return prisma.issue.create({
      data: {
        projectId: project.id,
        key: `${project.key}-${n}`,
        type: types[i % types.length]!,
        title: `${titles[i % titles.length]} ${n}`,
        status,
        statusId: await statusFor(project.id, status === "IN_REVIEW" ? "IN_PROGRESS" : status),
        priority: priorities[i % priorities.length]!,
        reporterId: users[i % 2]!.id,
        assigneeId: i % 4 === 3 ? null : project.id === foreign.id ? stranger.id : users[i % 3]!.id,
        rank: `r${String(n).padStart(5, "0")}`,
        estimateMinutes: i % 3 === 0 ? null : 30 * (i % 5),
        // Due dates around TODAY, at midnight and with a time, and none.
        dueDate: i % 6 === 5 ? null : new Date(at(TODAY).getTime() + ((i % 11) - 5) * DAY + (i % 2) * 13 * 3600_000),
        startDate: i % 5 === 0 ? null : new Date(at(TODAY).getTime() + ((i % 9) - 4) * DAY),
        resolvedAt: status === "DONE" ? new Date(at(TODAY).getTime() - (i % 7) * DAY + (i % 24) * 3600_000) : null,
        deletedAt: i % 13 === 12 ? new Date() : null,
        ...extra,
      },
    });
  };
  const epic = await make(1, { type: "EPIC", projectId: live[0]!.id, statusId: await statusFor(live[0]!.id, "TODO"), status: "TODO" });
  const parent = await make(2, { projectId: live[0]!.id, statusId: await statusFor(live[0]!.id, "TODO"), status: "TODO" });
  for (let i = 0; i < 90; i++) {
    const inAlpha = projects[i % projects.length]!.id === live[0]!.id;
    const issue = await make(i, {
      ...(inAlpha && i % 2 === 0 ? { sprintId: sprint.id } : {}),
      ...(inAlpha && i % 3 === 0 ? { epicId: epic.id } : {}),
      ...(inAlpha && i % 4 === 0 ? { parentId: parent.id, type: "SUBTASK" } : {}),
    });
    if (i % 5 === 0) await prisma.issueLabel.create({ data: { issueId: issue.id, labelId: label.id } });
  }
  scopes = [
    { activeProjectsOf: org.id },
    { projectIds: live.map((p) => p.id) },
    { projectIds: [live[0]!.id, archived.id, deleted.id] },
    { projectIds: [] },
  ];
  projectIds = projects.map((p) => p.id);
  ids = { users: users.map((u) => u.id), sprint: sprint.id, epic: epic.id, parent: parent.id, label: label.id, team: team.id };
}

beforeAll(world, 60_000);
afterAll(() => prisma.$disconnect());

/** One term per filter key the translation handles, several values each. */
function terms(): IssueFilter[][] {
  const [ana, ben, cy] = ids.users;
  return [
    [{ status: "TODO" }, { status: "IN_REVIEW" }, { openOnly: true }, { status: "DONE", openOnly: true }],
    [{ hasEstimate: true }, { hasEstimate: false }],
    [{ assigneeId: ana }, { assigneeId: cy }, { unassigned: true }, { reporterId: ben }],
    [{ type: "BUG" }, { subtask: "only" }, { subtask: "exclude" }, { type: "STORY", subtask: "only" }],
    [{ priority: "HIGHEST" }, { priority: "LOW" }],
    [{ sprintId: ids.sprint }, { epicId: ids.epic }, { noEpic: true }, { parentId: ids.parent }],
    [{ due: "TODAY" }, { due: "OVERDUE" }, { due: "THIS_WEEK" }, { due: "NONE" }, { dueFrom: "2026-12-14", dueTo: "2026-12-18" }, { dueTo: "2026-12-12" }],
    [{ startFrom: "2026-12-15" }, { startFrom: "2026-12-13", startTo: "2026-12-17" }],
    [{ completedFrom: "2026-12-12", completedTo: "2026-12-15" }, { completedTo: "2026-12-10" }],
    [{ search: "login" }, { search: "50%" }, { search: "off_b" }, { search: "\\" }, { search: "12" }, { search: "alpha-3" }, { search: "zzz" }],
  ];
}

/** Every single term, every pair across groups, and a fixed spread of triples. */
function combinations(): IssueFilter[] {
  const groups = terms();
  const out: IssueFilter[] = [{}];
  groups.forEach((g) => out.push(...g));
  for (let a = 0; a < groups.length; a++)
    for (let b = a + 1; b < groups.length; b++)
      for (const x of groups[a]!) for (const y of groups[b]!) out.push({ ...x, ...y });
  // Deterministic triples: a small LCG, so a failure reproduces.
  let seed = 7;
  const next = (m: number) => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % m;
  for (let k = 0; k < 120; k++) {
    const f: IssueFilter = {};
    for (const g of [next(groups.length), next(groups.length), next(groups.length)]) Object.assign(f, groups[g]![next(groups[g]!.length)]);
    out.push(f);
  }
  return out;
}

const withClock = (f: IssueFilter): IssueFilter => ({ today: TODAY, timeZone: "Asia/Kolkata", ...f });
const oracle = (scope: IssueQueryScope, f: IssueFilter, limit: number) =>
  prisma.issue.count({ where: issueFilterWhere(scope, withClock(f)), take: limit });

describe("the capped count against Prisma's (PERF-36)", () => {
  it("translates every combination of the handled filters", () => {
    for (const f of combinations()) expect(issueWhereSql(issueFilterWhere(scopes[0]!, withClock(f)))).not.toBeNull();
  });

  it("is identical for every combination, scope and limit", async () => {
    const all = combinations();
    expect(all.length).toBeGreaterThan(400);
    const mismatches: string[] = [];
    let nonZero = 0;
    for (const scope of scopes) {
      for (const f of all) {
        for (const limit of [4, 10_001]) {
          const where = issueFilterWhere(scope, withClock(f));
          const [got, want] = await Promise.all([countIssuesUpTo(where, limit), oracle(scope, f, limit)]);
          if (want > 0) nonZero += 1;
          if (got !== want) mismatches.push(`${JSON.stringify(scope)} ${JSON.stringify(f)} limit ${limit}: ${got} ≠ ${want}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
    // The fixture must make the comparison mean something.
    expect(nonZero).toBeGreaterThan(all.length);
  }, 240_000);

  it("is identical for the date filters whatever the session's time zone (RP-26)", async () => {
    const dated = combinations().filter((f) => f.due || f.dueFrom || f.dueTo || f.startFrom || f.startTo || f.completedFrom || f.completedTo);
    await inEachSessionZone(async (zone) => {
      for (const f of dated) {
        const where = issueFilterWhere(scopes[0]!, withClock(f));
        const [got, want] = await Promise.all([countIssuesUpTo(where, 10_001), oracle(scopes[0]!, f, 10_001)]);
        expect(got, `${zone} ${JSON.stringify(f)}`).toBe(want);
      }
    });
  }, 240_000);

  it("keeps Prisma's count for relation filters, with the same answer", async () => {
    const relational: IssueFilter[] = [
      { labelIds: [ids.label] },
      { teamId: ids.team },
      { noTeam: true },
      { blocked: false },
      { labelIds: [ids.label], search: "login", openOnly: true },
    ];
    for (const f of relational) {
      const where = issueFilterWhere(scopes[0]!, withClock(f));
      expect(issueWhereSql(where)).toBeNull();
      expect(await countIssuesUpTo(where, 10_001)).toBe(await oracle(scopes[0]!, f, 10_001));
    }
  });

  it("SavedViewRepository.countIssues answers cap + 1 past the cap, as before", async () => {
    for (const scope of scopes.slice(0, 2)) {
      for (const f of [{}, { search: "login" }, { openOnly: true, hasEstimate: true }]) {
        const before = await oracle(scope, f, 6);
        expect(await SavedViewRepository.countIssues(scope, withClock(f), 5)).toBe(before);
      }
    }
    expect(await SavedViewRepository.countIssues(scopes[0]!, withClock({}), 5)).toBe(6);
  });
});

describe("the calendar and timeline capped counts against Prisma's (PERF-37)", () => {
  // The oracle is each repository's old body: Prisma's `count({ take })` over
  // the same where.
  const unscheduled = (projectId: string, f: IssueFilter) => ({
    ...issueFilterWhere({ projectIds: [projectId] }, withClock(f)),
    dueDate: null,
  });
  const scheduled = (projectId: string, f: IssueFilter) => ({
    ...issueFilterWhere({ projectIds: [projectId] }, withClock(f)),
    dueDate: { not: null },
  });

  it("translates their wheres for every combination of the handled filters", () => {
    for (const f of combinations()) {
      expect(issueWhereSql(unscheduled(projectIds[0]!, f))).not.toBeNull();
      expect(issueWhereSql(scheduled(projectIds[0]!, f))).not.toBeNull();
    }
  });

  it("is identical for every combination, project and cap", async () => {
    const all = combinations();
    const mismatches: string[] = [];
    let nonZero = 0;
    for (const projectId of projectIds) {
      for (const f of all) {
        for (const cap of [3, 10_000]) {
          const [calendar, dated, undated, wantUndated, wantDated] = await Promise.all([
            CalendarRepository.countUnscheduled(projectId, withClock(f), [], cap),
            TimelineRepository.countByScheduled(projectId, withClock(f), [], true, cap),
            TimelineRepository.countByScheduled(projectId, withClock(f), [], false, cap),
            prisma.issue.count({ where: unscheduled(projectId, f), take: cap + 1 }),
            prisma.issue.count({ where: scheduled(projectId, f), take: cap + 1 }),
          ]);
          if (wantUndated > 0) nonZero += 1;
          if (wantDated > 0) nonZero += 1;
          const tag = `${projectId} ${JSON.stringify(f)} cap ${cap}`;
          if (calendar !== wantUndated) mismatches.push(`calendar ${tag}: ${calendar} ≠ ${wantUndated}`);
          if (undated !== wantUndated) mismatches.push(`timeline undated ${tag}: ${undated} ≠ ${wantUndated}`);
          if (dated !== wantDated) mismatches.push(`timeline dated ${tag}: ${dated} ≠ ${wantDated}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
    expect(nonZero).toBeGreaterThan(all.length);
  }, 240_000);

  it("answers cap + 1 past the cap, and keeps Prisma's count for a relation filter", async () => {
    const alpha = projectIds[0]!;
    expect(await TimelineRepository.countByScheduled(alpha, withClock({}), [], true, 2)).toBe(3);
    expect(await CalendarRepository.countUnscheduled(alpha, withClock({}), [], 0)).toBe(1);
    const labelled: IssueFilter = { labelIds: [ids.label] };
    expect(issueWhereSql(unscheduled(alpha, labelled))).toBeNull();
    expect(await CalendarRepository.countUnscheduled(alpha, withClock(labelled), [], 10_000)).toBe(
      await prisma.issue.count({ where: unscheduled(alpha, labelled), take: 10_001 }),
    );
    expect(await TimelineRepository.countByScheduled(alpha, withClock(labelled), [], true, 10_000)).toBe(
      await prisma.issue.count({ where: scheduled(alpha, labelled), take: 10_001 }),
    );
  });
});
