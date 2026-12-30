import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { createWorkLogFixture } from "@/tests/support/timesheet-fixtures";
import { WorkloadService } from "@/features/workload/services/workload.service";
import { NotFoundError, ValidationError, toHttpStatus } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import type { WorkloadDto, WorkloadGridRowDto } from "@/features/workload/types/workload.types";
import type { WorkloadCellQuery } from "@/features/workload/validation/workload.schemas";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// A grid cell's issues (21_workload BR-22, WL-5) against a real Postgres. The
// oracle: for every person and every column of the grid, the listed issues'
// shares sum to the grid's own cell — weeks split by a due date and by sprint
// dates included — and the list is scoped and audited like the drill-in.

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
const nextRank = () => `r${(rankSeq++).toString().padStart(5, "0")}`;

async function seed(tag: string) {
  const org = await prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
  const mk = (n: string, role: "ADMIN" | "MEMBER" = "MEMBER") =>
    prisma.user.create({ data: { organizationId: org.id, email: `${n}-${tag}@x.com`, name: n, orgRole: role } });

  const admin = await mk("admin", "ADMIN");
  const mgr = await mk("mgr");
  const ana = await mk("ana");
  const bo = await mk("bo");
  const outsider = await mk("outsider");
  const lead = await mk("lead");

  const team = await prisma.team.create({ data: { organizationId: org.id, name: "Squad", managerId: mgr.id } });
  const otherTeam = await prisma.team.create({ data: { organizationId: org.id, name: "Other" } });
  await prisma.teamMembership.createMany({
    data: [
      { teamId: team.id, userId: ana.id },
      { teamId: team.id, userId: bo.id },
      { teamId: otherTeam.id, userId: outsider.id },
    ],
  });

  const alpha = await createProjectWithStatuses({ data: { organizationId: org.id, key: `A${tag}`, name: "Alpha" } });
  const beta = await createProjectWithStatuses({ data: { organizationId: org.id, key: `B${tag}`, name: "Beta" } });
  const archived = await createProjectWithStatuses({
    data: { organizationId: org.id, key: `Z${tag}`, name: "Old", status: "ARCHIVED" },
  });
  await prisma.projectMember.createMany({
    data: [
      { projectId: alpha.id, userId: lead.id, role: "LEAD" },
      { projectId: alpha.id, userId: ana.id, role: "MEMBER" },
    ],
  });

  // Sprint dates fill in for an issue with no due date (BR-13 rule 3).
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
    status?: "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE";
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
        status: opts.status ?? "TODO",
        statusId: await statusFor(opts.projectId, opts.status ?? "TODO"),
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

  return { org, admin, mgr, ana, bo, outsider, lead, team, otherTeam, alpha, beta, archived, running, ended, issue, actor };
}

type Seeded = Awaited<ReturnType<typeof seed>>;

// Work that lands in every kind of column, plus work that lands in none.
async function plantWork(s: Seeded) {
  // Wed Dec 30 → Wed Jan 13: 3 + 5 + 3 working days, so three week columns.
  await s.issue({ projectId: s.alpha.id, key: "A-1", assigneeId: s.ana.id, estimateMinutes: 1800, dueDate: "2027-01-13" });
  // 500 estimated, 120 logged: 380 left, over Dec 30 → Tue Jan 5 (3 + 2 days).
  const a2 = await s.issue({ projectId: s.alpha.id, key: "A-2", assigneeId: s.ana.id, estimateMinutes: 500, dueDate: "2027-01-05" });
  await createWorkLogFixture({ issueId: a2.id, userId: s.ana.id, minutes: 120, workDate: utc("2026-12-29") });
  // No due date, in a sprint Jan 4 → 22: three weeks, placed from sprint dates.
  await s.issue({ projectId: s.beta.id, key: "B-1", assigneeId: s.ana.id, estimateMinutes: 1000, sprintId: s.running.id });
  // Due in March: mostly past the fourth column, into Later.
  await s.issue({ projectId: s.beta.id, key: "B-2", assigneeId: s.ana.id, estimateMinutes: 2000, dueDate: "2027-03-01" });
  // Overdue by date, and overdue because its sprint has ended.
  await s.issue({ projectId: s.alpha.id, key: "A-3", assigneeId: s.ana.id, estimateMinutes: 240, dueDate: "2026-12-20" });
  await s.issue({ projectId: s.alpha.id, key: "A-8", assigneeId: s.ana.id, estimateMinutes: 150, sprintId: s.ended.id });
  // Undated.
  await s.issue({ projectId: s.alpha.id, key: "A-4", assigneeId: s.ana.id, estimateMinutes: 120 });
  // In no cell: unestimated, overrun, done, in an archived project.
  await s.issue({ projectId: s.alpha.id, key: "A-5", assigneeId: s.ana.id, dueDate: "2027-01-05" });
  const a6 = await s.issue({ projectId: s.alpha.id, key: "A-6", assigneeId: s.ana.id, estimateMinutes: 60, dueDate: "2027-01-05" });
  await createWorkLogFixture({ issueId: a6.id, userId: s.ana.id, minutes: 90, workDate: utc("2026-12-29") });
  await s.issue({ projectId: s.alpha.id, key: "A-7", assigneeId: s.ana.id, estimateMinutes: 300, dueDate: "2027-01-05", status: "DONE" });
  await s.issue({ projectId: s.archived.id, key: "Z-1", assigneeId: s.ana.id, estimateMinutes: 300, dueDate: "2027-01-05" });
  // Someone else's.
  await s.issue({ projectId: s.alpha.id, key: "A-9", assigneeId: s.bo.id, estimateMinutes: 600, dueDate: "2027-01-08" });
}

const COLUMNS: { week: WorkloadCellQuery["week"]; pick: (r: WorkloadGridRowDto) => number }[] = [
  { week: "overdue", pick: (r) => r.overdue.minutes },
  ...WEEKS.map((week, i) => ({ week, pick: (r: WorkloadGridRowDto) => r.weeks[i]!.minutes })),
  { week: "later", pick: (r) => r.later.minutes },
  { week: "unscheduled", pick: (r) => r.unscheduledMinutes },
];

// Every cell of every row, against the list for that cell.
async function expectOracle(
  actor: Actor,
  workload: WorkloadDto,
  narrowing: Omit<WorkloadCellQuery, "week">,
): Promise<number> {
  expect(workload.grid.weeks.map((w) => w.start.slice(0, 10))).toEqual(WEEKS);
  let nonZero = 0;
  for (const row of workload.grid.rows) {
    for (const col of COLUMNS) {
      const res = await WorkloadService.getCellIssues(actor, row.userId, { ...narrowing, week: col.week }, NOW);
      const listed = res.issues.reduce((sum, i) => sum + i.minutes, 0);
      expect({ person: row.name, week: col.week, minutes: res.minutes, listed }).toEqual({
        person: row.name,
        week: col.week,
        minutes: col.pick(row),
        listed: col.pick(row),
      });
      expect(res.issueCount).toBe(res.issues.length);
      expect(res.issues.every((i) => i.minutes > 0)).toBe(true);
      if (res.minutes > 0) nonZero += 1;
    }
  }
  return nonZero;
}

describe("the oracle: a cell's issues sum to the cell (BR-22)", () => {
  it("holds for every person and column of a manager's team, splits included", async () => {
    const s = await seed("ca");
    await plantWork(s);
    const mgr = s.actor(s.mgr);
    const workload = await WorkloadService.getWorkload(mgr, { teamId: s.team.id }, NOW);
    const ana = workload.grid.rows.find((r) => r.userId === s.ana.id)!;
    // The fixture really does reach every kind of column for ana.
    expect(ana.overdue.minutes).toBe(390);
    expect(ana.weeks.every((w) => w.minutes > 0)).toBe(true);
    expect(ana.later.minutes).toBeGreaterThan(0);
    expect(ana.unscheduledMinutes).toBe(120);

    const nonZero = await expectOracle(mgr, workload, { teamId: s.team.id });
    expect(nonZero).toBeGreaterThanOrEqual(8);
  });

  it("lists a split issue in each week it spans, with that week's share", async () => {
    const s = await seed("cb");
    await plantWork(s);
    const mgr = s.actor(s.mgr);
    const shares = async (key: string) => {
      const out: number[] = [];
      for (const week of WEEKS) {
        const res = await WorkloadService.getCellIssues(mgr, s.ana.id, { teamId: s.team.id, week }, NOW);
        out.push(res.issues.find((i) => i.key === key)?.minutes ?? 0);
      }
      return out;
    };

    // Due date: 1800 over 11 working days — 3 / 5 / 3 of them.
    const a1 = await shares("A-1");
    expect(a1.slice(0, 3).every((m) => m > 0)).toBe(true);
    expect(a1[3]).toBe(0);
    expect(a1.reduce((x, y) => x + y, 0)).toBe(1800);
    // Remaining, not estimate: 380 over 3 + 2 days.
    expect(await shares("A-2")).toEqual([228, 152, 0, 0]);
    // Sprint dates: 1000 over three full weeks, marked as inferred.
    const b1 = await shares("B-1");
    expect(b1[0]).toBe(0);
    expect(b1.slice(1).every((m) => m > 0)).toBe(true);
    expect(b1.reduce((x, y) => x + y, 0)).toBe(1000);
    const week2 = await WorkloadService.getCellIssues(mgr, s.ana.id, { teamId: s.team.id, week: WEEKS[1]! }, NOW);
    expect(week2.issues.find((i) => i.key === "B-1")).toMatchObject({ inferred: true, projectName: "Beta" });
    expect(week2.issues.find((i) => i.key === "A-1")).toMatchObject({ inferred: false, status: "TODO", title: "Title A-1" });

    // Overdue holds both kinds; nothing that adds no minutes is listed anywhere.
    const overdue = await WorkloadService.getCellIssues(mgr, s.ana.id, { teamId: s.team.id, week: "overdue" }, NOW);
    expect(overdue.issues.map((i) => [i.key, i.minutes, i.inferred])).toEqual([
      ["A-3", 240, false],
      ["A-8", 150, true],
    ]);
    for (const col of COLUMNS) {
      const res = await WorkloadService.getCellIssues(mgr, s.ana.id, { teamId: s.team.id, week: col.week }, NOW);
      expect(res.issues.map((i) => i.key)).not.toEqual(expect.arrayContaining(["A-5"]));
      for (const gone of ["A-5", "A-6", "A-7", "Z-1", "A-9"]) {
        expect(res.issues.map((i) => i.key)).not.toContain(gone);
      }
    }
  });

  it("holds under the Active sprints filter", async () => {
    const s = await seed("cc");
    await plantWork(s);
    const mgr = s.actor(s.mgr);
    const workload = await WorkloadService.getWorkload(mgr, { teamId: s.team.id, sprint: "active" }, NOW);
    await expectOracle(mgr, workload, { teamId: s.team.id, sprint: "active" });
    const later = await WorkloadService.getCellIssues(mgr, s.ana.id, { teamId: s.team.id, sprint: "active", week: "later" }, NOW);
    expect(later.issues).toEqual([]);
  });

  it("holds in a lead's project view, counting that project only (BR-17)", async () => {
    const s = await seed("cd");
    await plantWork(s);
    const lead = s.actor(s.lead);
    const workload = await WorkloadService.getWorkload(lead, { projectId: s.alpha.id }, NOW);
    expect(workload.selectedProjectId).toBe(s.alpha.id);
    await expectOracle(lead, workload, { projectId: s.alpha.id });
    const week2 = await WorkloadService.getCellIssues(lead, s.ana.id, { projectId: s.alpha.id, week: WEEKS[1]! }, NOW);
    expect(week2.issues.map((i) => i.key).sort()).toEqual(["A-1", "A-2"]);
  });

  it("holds for an org admin over any team", async () => {
    const s = await seed("ce");
    await plantWork(s);
    const admin = s.actor(s.admin, "ADMIN");
    const workload = await WorkloadService.getWorkload(admin, { teamId: s.team.id }, NOW);
    await expectOracle(admin, workload, { teamId: s.team.id });
  });
});

describe("scope (BR-22, BR-11)", () => {
  async function status(p: Promise<unknown>): Promise<number> {
    try {
      await p;
      return 200;
    } catch (e) {
      return toHttpStatus(e);
    }
  }

  it("refuses a non-manager someone else's cell, and gives them their own", async () => {
    const s = await seed("cf");
    await plantWork(s);
    const ana = s.actor(s.ana);
    expect(await status(WorkloadService.getCellIssues(ana, s.bo.id, { week: WEEKS[1]! }, NOW))).toBe(404);
    expect(await status(WorkloadService.getCellIssues(ana, s.bo.id, { teamId: s.team.id, week: WEEKS[1]! }, NOW))).toBe(404);
    const own = await WorkloadService.getCellIssues(ana, s.ana.id, { week: "unscheduled" }, NOW);
    expect(own.issues.map((i) => i.key)).toEqual(["A-4"]);
  });

  it("gives a manager their team's members and nobody else", async () => {
    const s = await seed("cg");
    await plantWork(s);
    const mgr = s.actor(s.mgr);
    const bo = await WorkloadService.getCellIssues(mgr, s.bo.id, { teamId: s.team.id, week: WEEKS[1]! }, NOW);
    expect(bo.issues.map((i) => i.key)).toEqual(["A-9"]);

    await expect(
      WorkloadService.getCellIssues(mgr, s.outsider.id, { week: WEEKS[1]! }, NOW),
    ).rejects.toBeInstanceOf(NotFoundError);
    // A team outside their scope, and a person who isn't on the named team.
    await expect(
      WorkloadService.getCellIssues(mgr, s.outsider.id, { teamId: s.otherTeam.id, week: WEEKS[1]! }, NOW),
    ).rejects.toBeInstanceOf(NotFoundError);
    const admin = s.actor(s.admin, "ADMIN");
    await expect(
      WorkloadService.getCellIssues(admin, s.outsider.id, { teamId: s.team.id, week: WEEKS[1]! }, NOW),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("404s a deactivated member and another organization's people (F-1)", async () => {
    const s = await seed("ch");
    await plantWork(s);
    const other = await seed("ci");
    expect(
      await status(WorkloadService.getCellIssues(other.actor(other.admin, "ADMIN"), s.ana.id, { week: WEEKS[1]! }, NOW)),
    ).toBe(404);
    expect(
      await status(
        WorkloadService.getCellIssues(other.actor(other.admin, "ADMIN"), s.ana.id, { teamId: s.team.id, week: WEEKS[1]! }, NOW),
      ),
    ).toBe(404);

    await prisma.user.update({ where: { id: s.bo.id }, data: { isActive: false } });
    const mgr = s.actor(s.mgr);
    expect(await status(WorkloadService.getCellIssues(mgr, s.bo.id, { teamId: s.team.id, week: WEEKS[1]! }, NOW))).toBe(404);
    expect(await status(WorkloadService.getCellIssues(mgr, s.bo.id, { week: WEEKS[1]! }, NOW))).toBe(404);
  });

  it("404s a lead's cell for someone outside their project, or a project they don't lead", async () => {
    const s = await seed("cj");
    await plantWork(s);
    const lead = s.actor(s.lead);
    await expect(
      WorkloadService.getCellIssues(lead, s.bo.id, { projectId: s.beta.id, week: WEEKS[1]! }, NOW),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      WorkloadService.getCellIssues(lead, s.ana.id, { week: WEEKS[1]! }, NOW),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("refuses a week that is not on today's grid (422)", async () => {
    const s = await seed("ck");
    await expect(
      WorkloadService.getCellIssues(s.actor(s.mgr), s.ana.id, { teamId: s.team.id, week: "2026-12-21" }, NOW),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await prisma.auditLog.count({ where: { action: "MANAGEMENT_VIEW" } })).toBe(0);
  });
});

describe("audit (ADR-0096 §4)", () => {
  it("writes the drill-in's one WORKLOAD row a day for a report's cells, and none otherwise", async () => {
    const s = await seed("cl");
    await plantWork(s);
    const mgr = s.actor(s.mgr);

    await WorkloadService.getCellIssues(mgr, s.ana.id, { teamId: s.team.id, week: WEEKS[0]! }, NOW);
    await WorkloadService.getCellIssues(mgr, s.ana.id, { teamId: s.team.id, week: "overdue" }, NOW);
    await WorkloadService.getUserIssues(mgr, s.ana.id);
    // Their own cell, a lead's project cell, and a refused read write nothing.
    await WorkloadService.getCellIssues(s.actor(s.ana), s.ana.id, { week: WEEKS[0]! }, NOW);
    await WorkloadService.getCellIssues(s.actor(s.lead), s.ana.id, { projectId: s.alpha.id, week: WEEKS[0]! }, NOW);
    await expect(
      WorkloadService.getCellIssues(s.actor(s.ana), s.bo.id, { week: WEEKS[0]! }, NOW),
    ).rejects.toThrow();

    const rows = await prisma.auditLog.findMany({ where: { action: "MANAGEMENT_VIEW" } });
    expect(rows.map((r) => [r.actorId, r.entityType, r.entityId, r.afterData])).toEqual([
      [s.mgr.id, "User", s.ana.id, { surface: "WORKLOAD" }],
    ]);
  });
});
