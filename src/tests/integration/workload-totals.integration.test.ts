import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { createWorkLogFixture } from "@/tests/support/timesheet-fixtures";
import { WorkloadService } from "@/features/workload/services/workload.service";
import { toHttpStatus } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import type {
  WorkloadCellIssueDto,
  WorkloadColumnIssueDto,
  WorkloadDto,
  WorkloadGridRowDto,
} from "@/features/workload/types/workload.types";
import type { WorkloadCellQuery } from "@/features/workload/validation/workload.schemas";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// The grid's totals open their issues (21_workload BR-23, WL-12) and every
// list pages (BR-22, WL-13), against a real Postgres. The oracles: a person's
// Total list sums to their Total, a Total-row list sums to that column of the
// Total row (and splits by assignee into exactly the person cells), and
// following the cursors returns every issue exactly once.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

// A Wednesday. No timesheet policy, so the org's day is UTC (ADR-0095).
// Horizon: Dec 28–Jan 1 (3 working days left), Jan 4–8, Jan 11–15, Jan 18–22.
const NOW = new Date("2026-12-30T10:00:00.000Z");
const WEEKS = ["2026-12-28", "2027-01-04", "2027-01-11", "2027-01-18"];
const utc = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

let rankSeq = 0;
const nextRank = () => `r${(rankSeq++).toString().padStart(6, "0")}`;

type Narrowing = Omit<WorkloadCellQuery, "week" | "cursor">;

async function seed(tag: string) {
  const org = await prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
  const mk = (n: string, role: "ADMIN" | "MEMBER" = "MEMBER") =>
    prisma.user.create({ data: { organizationId: org.id, email: `${n}-${tag}@x.com`, name: n, orgRole: role } });

  const admin = await mk("admin", "ADMIN");
  const mgr = await mk("mgr");
  const ana = await mk("ana");
  const bo = await mk("bo");
  const cy = await mk("cy");
  const outsider = await mk("outsider");
  const lead = await mk("lead");

  const team = await prisma.team.create({ data: { organizationId: org.id, name: "Squad", managerId: mgr.id } });
  const otherTeam = await prisma.team.create({ data: { organizationId: org.id, name: "Other" } });
  await prisma.teamMembership.createMany({
    data: [
      { teamId: team.id, userId: ana.id },
      { teamId: team.id, userId: bo.id },
      { teamId: team.id, userId: cy.id },
      { teamId: otherTeam.id, userId: outsider.id },
    ],
  });

  const alpha = await createProjectWithStatuses({ data: { organizationId: org.id, key: `A${tag}`, name: "Alpha" } });
  const beta = await createProjectWithStatuses({ data: { organizationId: org.id, key: `B${tag}`, name: "Beta" } });
  await prisma.projectMember.createMany({
    data: [
      { projectId: alpha.id, userId: lead.id, role: "LEAD" },
      { projectId: alpha.id, userId: ana.id, role: "MEMBER" },
      { projectId: alpha.id, userId: bo.id, role: "MEMBER" },
    ],
  });

  const running = await prisma.sprint.create({
    data: { projectId: beta.id, name: "Running", status: "ACTIVE", startDate: utc("2027-01-04"), endDate: utc("2027-01-22") },
  });
  const ended = await prisma.sprint.create({
    data: { projectId: alpha.id, name: "Ended", status: "ACTIVE", startDate: utc("2026-12-01"), endDate: utc("2026-12-18") },
  });

  const issue = async (opts: {
    projectId: string;
    key: string;
    assigneeId: string | null;
    estimateMinutes?: number | null;
    dueDate?: string | null;
    sprintId?: string | null;
  }) =>
    prisma.issue.create({
      data: {
        projectId: opts.projectId,
        key: opts.key,
        type: "TASK",
        title: `Title ${opts.key}`,
        status: "TODO",
        statusId: await statusFor(opts.projectId, "TODO"),
        priority: "MEDIUM",
        assigneeId: opts.assigneeId,
        reporterId: admin.id,
        estimateMinutes: opts.estimateMinutes ?? null,
        dueDate: opts.dueDate ? utc(opts.dueDate) : null,
        sprintId: opts.sprintId ?? null,
        rank: nextRank(),
      },
    });

  const actor = (u: { id: string }, role: "ADMIN" | "MEMBER" = "MEMBER") =>
    ({ userId: u.id, orgRole: role, organizationId: org.id }) as Actor;

  return { org, admin, mgr, ana, bo, cy, outsider, lead, team, otherTeam, alpha, beta, running, ended, issue, actor };
}

type Seeded = Awaited<ReturnType<typeof seed>>;

// Three people whose work reaches every kind of column, splits included.
async function plantWork(s: Seeded) {
  const { alpha, beta, ana, bo, cy, running, ended } = s;
  // ana: split by due date, remaining after a log, sprint-dated, Later, overdue, undated.
  await s.issue({ projectId: alpha.id, key: "A-1", assigneeId: ana.id, estimateMinutes: 1800, dueDate: "2027-01-13" });
  const a2 = await s.issue({ projectId: alpha.id, key: "A-2", assigneeId: ana.id, estimateMinutes: 500, dueDate: "2027-01-05" });
  await createWorkLogFixture({ issueId: a2.id, userId: ana.id, minutes: 120, workDate: utc("2026-12-29") });
  await s.issue({ projectId: beta.id, key: "B-1", assigneeId: ana.id, estimateMinutes: 1000, sprintId: running.id });
  await s.issue({ projectId: beta.id, key: "B-2", assigneeId: ana.id, estimateMinutes: 2000, dueDate: "2027-03-01" });
  await s.issue({ projectId: alpha.id, key: "A-3", assigneeId: ana.id, estimateMinutes: 240, dueDate: "2026-12-20" });
  await s.issue({ projectId: alpha.id, key: "A-4", assigneeId: ana.id, estimateMinutes: 120 });
  // In no cell: unestimated.
  await s.issue({ projectId: alpha.id, key: "A-5", assigneeId: ana.id, dueDate: "2027-01-05" });
  // bo: two weeks by due date, an ended sprint (overdue), undated, Later.
  await s.issue({ projectId: alpha.id, key: "A-9", assigneeId: bo.id, estimateMinutes: 600, dueDate: "2027-01-08" });
  await s.issue({ projectId: alpha.id, key: "A-10", assigneeId: bo.id, estimateMinutes: 150, sprintId: ended.id });
  await s.issue({ projectId: beta.id, key: "B-3", assigneeId: bo.id, estimateMinutes: 45 });
  await s.issue({ projectId: beta.id, key: "B-4", assigneeId: bo.id, estimateMinutes: 900, dueDate: "2027-02-15" });
  // cy: sprint-dated and due this week; not in Alpha.
  await s.issue({ projectId: beta.id, key: "B-5", assigneeId: cy.id, estimateMinutes: 700, sprintId: running.id });
  await s.issue({ projectId: beta.id, key: "B-6", assigneeId: cy.id, estimateMinutes: 300, dueDate: "2026-12-31" });
  // Unassigned: in no row and in no total.
  await s.issue({ projectId: alpha.id, key: "A-11", assigneeId: null, estimateMinutes: 480, dueDate: "2027-01-05" });
}

const COLUMNS: { week: WorkloadCellQuery["week"]; pick: (r: WorkloadGridRowDto) => number }[] = [
  { week: "overdue", pick: (r) => r.overdue.minutes },
  ...WEEKS.map((week, i) => ({ week, pick: (r: WorkloadGridRowDto) => r.weeks[i]!.minutes })),
  { week: "later", pick: (r) => r.later.minutes },
  { week: "unscheduled", pick: (r) => r.unscheduledMinutes },
  { week: "total", pick: (r) => r.totalMinutes },
];

interface Walked<T> {
  issues: T[];
  minutes: number;
  issueCount: number;
  pages: number;
}

// Follows the cursors to the end, checking that every page is bounded and
// carries the same whole-cell figures.
async function walk<T>(
  read: (cursor: string | undefined) => Promise<{ issues: T[]; minutes: number; issueCount: number; nextCursor: string | null }>,
): Promise<Walked<T>> {
  const first = await read(undefined);
  const issues = [...first.issues];
  let next = first.nextCursor;
  let pages = 1;
  while (next) {
    const page = await read(next);
    expect(page.issues.length).toBeLessThanOrEqual(50);
    expect({ minutes: page.minutes, issueCount: page.issueCount }).toEqual({
      minutes: first.minutes,
      issueCount: first.issueCount,
    });
    issues.push(...page.issues);
    next = page.nextCursor;
    pages += 1;
    expect(pages).toBeLessThan(100);
  }
  expect(first.issues.length).toBeLessThanOrEqual(50);
  return { issues, minutes: first.minutes, issueCount: first.issueCount, pages };
}

const personList = (actor: Actor, userId: string, narrowing: Narrowing, week: WorkloadCellQuery["week"]) =>
  walk<WorkloadCellIssueDto>((cursor) =>
    WorkloadService.getCellIssues(actor, userId, { ...narrowing, week, ...(cursor ? { cursor } : {}) }, NOW),
  );

const columnList = (actor: Actor, narrowing: Narrowing, week: WorkloadCellQuery["week"]) =>
  walk<WorkloadColumnIssueDto>((cursor) =>
    WorkloadService.getColumnIssues(actor, { ...narrowing, week, ...(cursor ? { cursor } : {}) }, NOW),
  );

const sumOf = (issues: { minutes: number }[]) => issues.reduce((n, i) => n + i.minutes, 0);

// Every total of the grid against its list: each person's Total, each
// column's Total-row figure and the grand total.
async function expectTotalsOracle(actor: Actor, workload: WorkloadDto, narrowing: Narrowing): Promise<void> {
  expect(workload.grid.weeks.map((w) => w.start.slice(0, 10))).toEqual(WEEKS);
  const rows = workload.grid.rows;
  expect(rows.length).toBeGreaterThanOrEqual(2);

  for (const row of rows) {
    const total = await personList(actor, row.userId, narrowing, "total");
    expect({ person: row.name, minutes: total.minutes, listed: sumOf(total.issues) }).toEqual({
      person: row.name,
      minutes: row.totalMinutes,
      listed: row.totalMinutes,
    });
    expect(total.issueCount).toBe(total.issues.length);
  }

  for (const col of COLUMNS) {
    const expected = rows.reduce((n, r) => n + col.pick(r), 0);
    const list = await columnList(actor, narrowing, col.week);
    expect({ week: col.week, minutes: list.minutes, listed: sumOf(list.issues) }).toEqual({
      week: col.week,
      minutes: expected,
      listed: expected,
    });
    expect(list.issueCount).toBe(list.issues.length);
    expect(list.issues.every((i) => i.minutes > 0)).toBe(true);
    // Split by assignee, the roll-up is exactly the person cells.
    for (const row of rows) {
      const theirs = list.issues.filter((i) => i.assigneeId === row.userId);
      expect({ week: col.week, person: row.name, minutes: sumOf(theirs) }).toEqual({
        week: col.week,
        person: row.name,
        minutes: col.pick(row),
      });
      if (theirs.length > 0) expect(theirs.every((i) => i.assigneeName === row.name)).toBe(true);
    }
  }
}

describe("the oracle: every total's list sums to the total (BR-23)", () => {
  it("holds for several people and every column of a manager's team", async () => {
    const s = await seed("ta");
    await plantWork(s);
    const mgr = s.actor(s.mgr);
    const workload = await WorkloadService.getWorkload(mgr, { teamId: s.team.id }, NOW);
    // The fixture really spreads over several people and columns.
    const nonZero = (pick: (r: WorkloadGridRowDto) => number) => workload.grid.rows.filter((r) => pick(r) > 0).length;
    expect(nonZero((r) => r.weeks[0]!.minutes)).toBe(3);
    expect(nonZero((r) => r.weeks[1]!.minutes)).toBe(3);
    expect(nonZero((r) => r.overdue.minutes)).toBe(2);
    expect(nonZero((r) => r.later.minutes)).toBe(2);
    expect(nonZero((r) => r.unscheduledMinutes)).toBe(2);
    await expectTotalsOracle(mgr, workload, { teamId: s.team.id });

    // A split issue is in a person's Total once, with its whole remaining.
    const ana = await personList(mgr, s.ana.id, { teamId: s.team.id }, "total");
    expect(ana.issues.filter((i) => i.key === "A-1").map((i) => i.minutes)).toEqual([1800]);
    expect(ana.issues.find((i) => i.key === "A-2")?.minutes).toBe(380);
    expect(ana.issues.map((i) => i.key)).not.toContain("A-5");
    const everyone = await columnList(mgr, { teamId: s.team.id }, "total");
    expect(everyone.issues.map((i) => i.key)).not.toContain("A-11");
  });

  it("holds under the Active sprints filter", async () => {
    const s = await seed("tb");
    await plantWork(s);
    const mgr = s.actor(s.mgr);
    const workload = await WorkloadService.getWorkload(mgr, { teamId: s.team.id, sprint: "active" }, NOW);
    await expectTotalsOracle(mgr, workload, { teamId: s.team.id, sprint: "active" });
  });

  it("holds in a lead's project view, counting that project only (BR-17)", async () => {
    const s = await seed("tc");
    await plantWork(s);
    const lead = s.actor(s.lead);
    const workload = await WorkloadService.getWorkload(lead, { projectId: s.alpha.id }, NOW);
    await expectTotalsOracle(lead, workload, { projectId: s.alpha.id });
    const everyone = await columnList(lead, { projectId: s.alpha.id }, "total");
    expect(new Set(everyone.issues.map((i) => i.projectId))).toEqual(new Set([s.alpha.id]));
  });

  it("holds for an org admin over any team", async () => {
    const s = await seed("td");
    await plantWork(s);
    const admin = s.actor(s.admin, "ADMIN");
    const workload = await WorkloadService.getWorkload(admin, { teamId: s.team.id }, NOW);
    await expectTotalsOracle(admin, workload, { teamId: s.team.id });
  });
});

describe("paging (BR-22, WL-13)", () => {
  // More than two pages for one person, in one week, undated, and in total,
  // with many equal shares so the key and id break the ties.
  async function plantMany(s: Seeded) {
    const todo = await statusFor(s.alpha.id, "TODO");
    const row = (n: number, assigneeId: string, extra: { dueDate?: Date }) => ({
      projectId: s.alpha.id,
      key: `M-${n}`,
      type: "TASK" as const,
      title: `Many ${n}`,
      status: "TODO" as const,
      statusId: todo,
      priority: "MEDIUM" as const,
      assigneeId,
      reporterId: s.admin.id,
      estimateMinutes: 30 + (n % 4) * 15,
      rank: nextRank(),
      ...extra,
    });
    await prisma.issue.createMany({
      data: [
        // Due Fri Jan 8: three working days this week, five next.
        ...Array.from({ length: 65 }, (_, n) => row(n, s.ana.id, { dueDate: utc("2027-01-08") })),
        ...Array.from({ length: 58 }, (_, n) => row(100 + n, s.ana.id, {})),
        ...Array.from({ length: 12 }, (_, n) => row(200 + n, s.bo.id, { dueDate: utc("2027-01-08") })),
      ],
    });
  }

  it("returns every issue exactly once across the pages, in order, with the cell's figures on each", async () => {
    const s = await seed("te");
    await plantMany(s);
    const mgr = s.actor(s.mgr);
    const narrowing = { teamId: s.team.id };
    const workload = await WorkloadService.getWorkload(mgr, narrowing, NOW);
    const ana = workload.grid.rows.find((r) => r.userId === s.ana.id)!;

    const cases: [WorkloadCellQuery["week"], number, number][] = [
      [WEEKS[0]!, 65, ana.weeks[0]!.minutes],
      [WEEKS[1]!, 65, ana.weeks[1]!.minutes],
      ["unscheduled", 58, ana.unscheduledMinutes],
      ["total", 123, ana.totalMinutes],
    ];
    for (const [week, count, minutes] of cases) {
      const res = await personList(mgr, s.ana.id, narrowing, week);
      expect({ week, pages: res.pages, count: res.issueCount }).toEqual({
        week,
        pages: Math.ceil(count / 50),
        count,
      });
      expect(res.issues).toHaveLength(count);
      expect(new Set(res.issues.map((i) => i.id)).size).toBe(count);
      expect(sumOf(res.issues)).toBe(minutes);
      expect(res.minutes).toBe(minutes);
      // In the list's order across page boundaries: most minutes first.
      const shares = res.issues.map((i) => i.minutes);
      expect(shares).toEqual([...shares].sort((a, b) => b - a));
    }

    // The roll-up pages the same way: 65 + 12 issues in the first week.
    const all = await columnList(mgr, narrowing, WEEKS[0]!);
    expect(all.pages).toBe(2);
    expect(all.issues).toHaveLength(77);
    expect(new Set(all.issues.map((i) => i.id)).size).toBe(77);
    expect(sumOf(all.issues)).toBe(workload.grid.rows.reduce((n, r) => n + r.weeks[0]!.minutes, 0));
    const everyone = await columnList(mgr, narrowing, "total");
    expect(everyone.issues).toHaveLength(135);
    expect(new Set(everyone.issues.map((i) => i.id)).size).toBe(135);
  });

  it("refuses a cursor it didn't mint (422), writing nothing", async () => {
    const s = await seed("tf");
    await plantMany(s);
    const mgr = s.actor(s.mgr);
    const status = (p: Promise<unknown>) => p.then(() => 200, (e: unknown) => toHttpStatus(e));
    expect(await status(WorkloadService.getCellIssues(mgr, s.ana.id, { teamId: s.team.id, week: "total", cursor: "junk" }, NOW))).toBe(422);
    expect(await status(WorkloadService.getColumnIssues(mgr, { teamId: s.team.id, week: "total", cursor: "junk" }, NOW))).toBe(422);
    expect(await prisma.auditLog.count({ where: { action: "MANAGEMENT_VIEW" } })).toBe(0);
  });
});

describe("scope (BR-23, BR-8, BR-17)", () => {
  const status = (p: Promise<unknown>) => p.then(() => 200, (e: unknown) => toHttpStatus(e));

  it("gives the Total row to the team's manager and an admin, and 404s everyone else", async () => {
    const s = await seed("tg");
    await plantWork(s);
    const other = await seed("th");
    const q = { teamId: s.team.id, week: "total" } as const;
    expect(await status(WorkloadService.getColumnIssues(s.actor(s.mgr), q, NOW))).toBe(200);
    expect(await status(WorkloadService.getColumnIssues(s.actor(s.admin, "ADMIN"), q, NOW))).toBe(200);
    // A member of the team, a manager of another team, a lead, another org's admin.
    expect(await status(WorkloadService.getColumnIssues(s.actor(s.ana), q, NOW))).toBe(404);
    expect(await status(WorkloadService.getColumnIssues(s.actor(s.mgr), { ...q, teamId: s.otherTeam.id }, NOW))).toBe(404);
    expect(await status(WorkloadService.getColumnIssues(s.actor(s.lead), q, NOW))).toBe(404);
    expect(await status(WorkloadService.getColumnIssues(other.actor(other.admin, "ADMIN"), q, NOW))).toBe(404);
  });

  it("gives a lead their project's Total row and nothing else", async () => {
    const s = await seed("ti");
    await plantWork(s);
    const lead = s.actor(s.lead);
    expect(await status(WorkloadService.getColumnIssues(lead, { projectId: s.alpha.id, week: "total" }, NOW))).toBe(200);
    expect(await status(WorkloadService.getColumnIssues(lead, { projectId: s.beta.id, week: "total" }, NOW))).toBe(404);
    // A manager who doesn't lead it.
    expect(await status(WorkloadService.getColumnIssues(s.actor(s.mgr), { projectId: s.alpha.id, week: "total" }, NOW))).toBe(404);
  });

  it("scopes a person's Total like a cell", async () => {
    const s = await seed("tj");
    await plantWork(s);
    expect(await status(WorkloadService.getCellIssues(s.actor(s.ana), s.bo.id, { week: "total" }, NOW))).toBe(404);
    expect(await status(WorkloadService.getCellIssues(s.actor(s.mgr), s.outsider.id, { week: "total" }, NOW))).toBe(404);
    expect(await status(WorkloadService.getCellIssues(s.actor(s.lead), s.cy.id, { projectId: s.alpha.id, week: "total" }, NOW))).toBe(404);
    const own = await WorkloadService.getCellIssues(s.actor(s.cy), s.cy.id, { week: "total" }, NOW);
    expect(own.issues.map((i) => i.key).sort()).toEqual(["B-5", "B-6"]);
  });
});

describe("audit (ADR-0096 §4)", () => {
  it("writes nothing for a Total-row list, and the drill-in's one row for a report's Total", async () => {
    const s = await seed("tk");
    await plantWork(s);
    const mgr = s.actor(s.mgr);
    for (const week of ["total", WEEKS[0]!, "overdue"]) {
      await WorkloadService.getColumnIssues(mgr, { teamId: s.team.id, week }, NOW);
    }
    await WorkloadService.getColumnIssues(s.actor(s.admin, "ADMIN"), { teamId: s.team.id, week: "total" }, NOW);
    await WorkloadService.getColumnIssues(s.actor(s.lead), { projectId: s.alpha.id, week: "total" }, NOW);
    expect(await prisma.auditLog.count({ where: { action: "MANAGEMENT_VIEW" } })).toBe(0);

    await WorkloadService.getCellIssues(mgr, s.ana.id, { teamId: s.team.id, week: "total" }, NOW);
    await WorkloadService.getCellIssues(mgr, s.ana.id, { teamId: s.team.id, week: WEEKS[1]! }, NOW);
    const rows = await prisma.auditLog.findMany({ where: { action: "MANAGEMENT_VIEW" } });
    expect(rows.map((r) => [r.actorId, r.entityId, r.afterData])).toEqual([[s.mgr.id, s.ana.id, { surface: "WORKLOAD" }]]);
  });
});
