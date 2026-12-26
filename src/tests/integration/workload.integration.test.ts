import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { createWorkLogFixture } from "@/tests/support/timesheet-fixtures";
import { WorkloadService } from "@/features/workload/services/workload.service";
import { NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Tier 4 — Workload against a REAL Postgres (ADR-0034). Proves the cross-project
// aggregation, the remaining-effort arithmetic against real WorkLog rows, the
// manager/admin scope, and tenant isolation.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

let rankSeq = 0;
const nextRank = () => `r${(rankSeq++).toString().padStart(5, "0")}`;

async function seed(tag: string) {
  const org = await prisma.organization.create({
    data: { name: tag, domain: `${tag}.example.com` },
  });
  const mk = (n: string, role: "ADMIN" | "MEMBER" = "MEMBER") =>
    prisma.user.create({
      data: { organizationId: org.id, email: `${n}-${tag}@x.com`, name: n, orgRole: role },
    });

  const admin = await mk("admin", "ADMIN");
  const mgr = await mk("mgr");
  const ana = await mk("ana");
  const bo = await mk("bo");
  const outsider = await mk("outsider");

  const team = await prisma.team.create({
    data: { organizationId: org.id, name: "Squad", managerId: mgr.id },
  });
  const otherTeam = await prisma.team.create({
    data: { organizationId: org.id, name: "Other Squad" },
  });
  await prisma.teamMembership.createMany({
    data: [
      { teamId: team.id, userId: ana.id },
      { teamId: team.id, userId: bo.id },
      { teamId: otherTeam.id, userId: outsider.id },
    ],
  });

  // Two projects: the point is that one person's load spans both (BR-3).
  const alpha = await createProjectWithStatuses({
    data: { organizationId: org.id, key: `A${tag}`, name: "Alpha" },
  });
  const beta = await createProjectWithStatuses({
    data: { organizationId: org.id, key: `B${tag}`, name: "Beta" },
  });

  const issue = async (opts: {
    projectId: string;
    key: string;
    assigneeId: string | null;
    status?: "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE";
    estimateMinutes?: number | null;
    storyPoints?: number | null;
    sprintId?: string | null;
  }) =>
    prisma.issue.create({
      data: {
        projectId: opts.projectId,
        key: opts.key,
        type: "TASK",
        title: opts.key,
        status: opts.status ?? "TODO",
        statusId: await statusFor(opts.projectId, opts.status ?? "TODO"),
        priority: "MEDIUM",
        assigneeId: opts.assigneeId,
        reporterId: admin.id,
        estimateMinutes: opts.estimateMinutes ?? null,
        storyPoints: opts.storyPoints ?? null,
        sprintId: opts.sprintId ?? null,
        rank: nextRank(),
      },
    });

  return {
    org, admin, mgr, ana, bo, outsider, team, otherTeam, alpha, beta, issue,
    adminActor: { userId: admin.id, orgRole: "ADMIN", organizationId: org.id } as Actor,
    mgrActor: { userId: mgr.id, orgRole: "MEMBER", organizationId: org.id } as Actor,
    anaActor: { userId: ana.id, orgRole: "MEMBER", organizationId: org.id } as Actor,
  };
}

describe("aggregation across projects (BR-1, BR-3)", () => {
  it("sums remaining effort over every project, net of logged time", async () => {
    const s = await seed("wa");
    const i1 = await s.issue({ projectId: s.alpha.id, key: "A-1", assigneeId: s.ana.id, estimateMinutes: 480 });
    await s.issue({ projectId: s.beta.id, key: "B-1", assigneeId: s.ana.id, estimateMinutes: 120 });
    await createWorkLogFixture({ issueId: i1.id, userId: s.ana.id, minutes: 180, workDate: new Date() });

    const res = await WorkloadService.getWorkload(s.mgrActor, { teamId: s.team.id });
    const ana = res.rows.find((r) => r.userId === s.ana.id)!;

    expect(ana.openIssues).toBe(2);
    expect(ana.estimatedMinutes).toBe(600);
    expect(ana.loggedMinutes).toBe(180);
    expect(ana.remainingMinutes).toBe(420); // (480-180) + 120
    expect(ana.status).toBe("LIGHT");
  });

  it("drops an issue from the load the moment it is DONE (BR-2)", async () => {
    const s = await seed("wb");
    const i = await s.issue({ projectId: s.alpha.id, key: "A-1", assigneeId: s.ana.id, estimateMinutes: 6000 });

    let res = await WorkloadService.getWorkload(s.mgrActor, { teamId: s.team.id });
    expect(res.rows.find((r) => r.userId === s.ana.id)!.status).toBe("OVERLOADED");

    await prisma.issue.update({ where: { id: i.id }, data: { status: "DONE" } });

    res = await WorkloadService.getWorkload(s.mgrActor, { teamId: s.team.id });
    const ana = res.rows.find((r) => r.userId === s.ana.id)!;
    expect(ana.openIssues).toBe(0);
    expect(ana.status).toBe("IDLE");
  });

  it("ignores soft-deleted issues and soft-deleted work logs", async () => {
    const s = await seed("wc");
    const gone = await s.issue({ projectId: s.alpha.id, key: "A-1", assigneeId: s.ana.id, estimateMinutes: 300 });
    await prisma.issue.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });

    const live = await s.issue({ projectId: s.alpha.id, key: "A-2", assigneeId: s.ana.id, estimateMinutes: 300 });
    const log = await createWorkLogFixture({ issueId: live.id, userId: s.ana.id, minutes: 100, workDate: new Date() });
    await prisma.workLog.update({ where: { id: log.id }, data: { deletedAt: new Date() } });

    const res = await WorkloadService.getWorkload(s.mgrActor, { teamId: s.team.id });
    const ana = res.rows.find((r) => r.userId === s.ana.id)!;
    expect(ana.openIssues).toBe(1);
    expect(ana.loggedMinutes).toBe(0);
    expect(ana.remainingMinutes).toBe(300);
  });

  it("counts unestimated work without inventing effort (BR-4)", async () => {
    const s = await seed("wd");
    await s.issue({ projectId: s.alpha.id, key: "A-1", assigneeId: s.ana.id, estimateMinutes: null });

    const res = await WorkloadService.getWorkload(s.mgrActor, { teamId: s.team.id });
    const ana = res.rows.find((r) => r.userId === s.ana.id)!;
    expect(ana.openIssues).toBe(1);
    expect(ana.unestimated).toBe(1);
    expect(ana.remainingMinutes).toBe(0);
    expect(ana.status).toBe("LIGHT");
    expect(res.totals.unestimated).toBe(1);
  });

  it("clamps an overrun to zero (BR-1)", async () => {
    const s = await seed("we");
    const i = await s.issue({ projectId: s.alpha.id, key: "A-1", assigneeId: s.ana.id, estimateMinutes: 60 });
    await createWorkLogFixture({ issueId: i.id, userId: s.ana.id, minutes: 600, workDate: new Date() });

    const res = await WorkloadService.getWorkload(s.mgrActor, { teamId: s.team.id });
    expect(res.rows.find((r) => r.userId === s.ana.id)!.remainingMinutes).toBe(0);
  });

  it("sorts most-loaded first and totals the team (BR-10)", async () => {
    const s = await seed("wf");
    await s.issue({ projectId: s.alpha.id, key: "A-1", assigneeId: s.ana.id, estimateMinutes: 60 });
    await s.issue({ projectId: s.alpha.id, key: "A-2", assigneeId: s.bo.id, estimateMinutes: 6000 });

    const res = await WorkloadService.getWorkload(s.mgrActor, { teamId: s.team.id });
    expect(res.rows.map((r) => r.userId)).toEqual([s.bo.id, s.ana.id]);
    expect(res.totals.people).toBe(2);
    expect(res.totals.remainingMinutes).toBe(6060);
    expect(res.totals.overloaded).toBe(1);
  });
});

describe("the organization's working week (ADR-0034 amendment)", () => {
  it("re-bands the SAME work when the company works 6 days instead of 5", async () => {
    const s = await seed("wz");
    // 100 hours queued.
    await s.issue({ projectId: s.alpha.id, key: "A-1", assigneeId: s.ana.id, estimateMinutes: 6000 });

    let res = await WorkloadService.getWorkload(s.mgrActor, { teamId: s.team.id });
    let ana = res.rows.find((r) => r.userId === s.ana.id)!;
    expect(res.workingWeek.label).toBe("8h × 5 days = 40h week");
    expect(ana.weeksOfWork).toBe(2.5);
    expect(ana.status).toBe("OVERLOADED");

    await prisma.organization.update({
      where: { id: s.org.id },
      data: { workingDaysPerWeek: 6 },
    });

    res = await WorkloadService.getWorkload(s.mgrActor, { teamId: s.team.id });
    ana = res.rows.find((r) => r.userId === s.ana.id)!;
    expect(res.workingWeek.label).toBe("8h × 6 days = 48h week");
    expect(res.workingWeek.weeklyMinutes).toBe(2880);
    expect(ana.weeksOfWork).toBe(2.1); // 6000 / 2880
  });

  it("defaults an untouched organization to a 40-hour week", async () => {
    const s = await seed("wy");
    const res = await WorkloadService.getWorkload(s.mgrActor, { teamId: s.team.id });
    expect(res.workingWeek.minutesPerDay).toBe(480);
    expect(res.workingWeek.daysPerWeek).toBe(5);
  });
});

describe("scope and isolation (BR-7, BR-8, BR-9)", () => {
  it("shows a manager only their team's direct members", async () => {
    const s = await seed("wg");
    const res = await WorkloadService.getWorkload(s.mgrActor, { teamId: s.team.id });
    expect(res.teams.map((t) => t.id)).toEqual([s.team.id]);
    expect(res.rows.map((r) => r.userId).sort()).toEqual([s.ana.id, s.bo.id].sort());
  });

  it("404s a team the manager does not manage", async () => {
    const s = await seed("wh");
    await expect(
      WorkloadService.getWorkload(s.mgrActor, { teamId: s.otherTeam.id }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("gives an org admin every team in the organization", async () => {
    const s = await seed("wi");
    const res = await WorkloadService.getWorkload(s.adminActor);
    expect(res.teams.map((t) => t.id).sort()).toEqual([s.team.id, s.otherTeam.id].sort());
  });

  it("gives a plain member an empty scope, not an error", async () => {
    const s = await seed("wj");
    const res = await WorkloadService.getWorkload(s.anaActor);
    expect(res.teams).toEqual([]);
    expect(res.selectedTeamId).toBeNull();
  });

  it("404s a team belonging to another organization (F-1)", async () => {
    const s = await seed("wk");
    const other = await seed("wl");
    await expect(
      WorkloadService.getWorkload(other.adminActor, { teamId: s.team.id }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("excludes deactivated accounts from the team's rows", async () => {
    const s = await seed("wm");
    await prisma.user.update({ where: { id: s.bo.id }, data: { isActive: false } });
    const res = await WorkloadService.getWorkload(s.mgrActor, { teamId: s.team.id });
    expect(res.rows.map((r) => r.userId)).toEqual([s.ana.id]);
  });
});

describe("drill-in (BR-11)", () => {
  it("lists only that person's open issues, most-remaining first", async () => {
    const s = await seed("wn");
    await s.issue({ projectId: s.alpha.id, key: "A-1", assigneeId: s.ana.id, estimateMinutes: 60 });
    await s.issue({ projectId: s.beta.id, key: "B-1", assigneeId: s.ana.id, estimateMinutes: 900 });
    await s.issue({ projectId: s.alpha.id, key: "A-2", assigneeId: s.ana.id, status: "DONE", estimateMinutes: 999 });
    await s.issue({ projectId: s.alpha.id, key: "A-3", assigneeId: s.bo.id, estimateMinutes: 120 });

    const issues = await WorkloadService.getUserIssues(s.mgrActor, s.ana.id);
    expect(issues.map((i) => i.key)).toEqual(["B-1", "A-1"]);
    expect(issues[0]!.projectName).toBe("Beta");
  });

  it("never leaves out the largest issue when there are more than 50", async () => {
    const s = await seed("wx");
    for (let n = 0; n < 50; n++) {
      const small = await s.issue({ projectId: s.alpha.id, key: `A-${n}`, assigneeId: s.ana.id, estimateMinutes: 60 });
      await prisma.issue.update({ where: { id: small.id }, data: { priority: "HIGHEST" } });
    }
    const big = await s.issue({ projectId: s.beta.id, key: "B-BIG", assigneeId: s.ana.id, estimateMinutes: 4800 });
    await prisma.issue.update({ where: { id: big.id }, data: { priority: "LOWEST" } });

    const issues = await WorkloadService.getUserIssues(s.mgrActor, s.ana.id);
    expect(issues).toHaveLength(50);
    expect(issues[0]!.key).toBe("B-BIG");
  });

  it("404s a person outside the manager's scope", async () => {
    const s = await seed("wo");
    await expect(
      WorkloadService.getUserIssues(s.mgrActor, s.outsider.id),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("404s a person in another organization (F-1)", async () => {
    const s = await seed("wp");
    const other = await seed("wq");
    await expect(
      WorkloadService.getUserIssues(other.adminActor, s.ana.id),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("lets a plain member see their own open work", async () => {
    const s = await seed("wr");
    await s.issue({ projectId: s.alpha.id, key: "A-1", assigneeId: s.ana.id, estimateMinutes: 60 });
    const issues = await WorkloadService.getUserIssues(s.anaActor, s.ana.id);
    expect(issues.map((i) => i.key)).toEqual(["A-1"]);
  });
});

// ── Audit fixes, 2026-12-27 (21_workload v3.1) ──────────────────────────────

describe("archived projects do not count (BR-2)", () => {
  it("leaves open work in an archived project out of rows, drill-in and Home", async () => {
    const s = await seed("ya");
    await s.issue({ projectId: s.alpha.id, key: "A-1", assigneeId: s.ana.id, estimateMinutes: 60 });
    await s.issue({ projectId: s.beta.id, key: "B-1", assigneeId: s.ana.id, estimateMinutes: 6000 });
    await prisma.project.update({ where: { id: s.beta.id }, data: { status: "ARCHIVED" } });

    const res = await WorkloadService.getWorkload(s.mgrActor, { teamId: s.team.id });
    const ana = res.rows.find((r) => r.userId === s.ana.id)!;
    expect(ana).toMatchObject({ openIssues: 1, remainingMinutes: 60, status: "LIGHT" });
    expect(res.projects.map((p) => p.projectId)).toEqual([s.alpha.id]);

    const issues = await WorkloadService.getUserIssues(s.mgrActor, s.ana.id);
    expect(issues.map((i) => i.key)).toEqual(["A-1"]);

    const mine = await WorkloadService.getMyQueue(s.anaActor);
    expect(mine.openIssues).toBe(1);
  });
});

describe("the picker counts active members only (BR-12)", () => {
  it("does not count a deactivated member, or let them make a team the default", async () => {
    const s = await seed("yb");
    // Other Squad: one active member. Squad: two, one of them deactivated.
    await prisma.user.update({ where: { id: s.bo.id }, data: { isActive: false } });
    const extra = await prisma.user.create({
      data: { organizationId: s.org.id, email: "extra-yb@x.com", name: "extra" },
    });
    await prisma.teamMembership.create({ data: { teamId: s.otherTeam.id, userId: extra.id } });

    const res = await WorkloadService.getWorkload(s.adminActor);
    const counts = Object.fromEntries(res.teams.map((t) => [t.name, t.memberCount]));
    expect(counts).toEqual({ "Other Squad": 2, Squad: 1 });
    expect(res.selectedTeamId).toBe(s.otherTeam.id);
  });
});

describe("estimated vs logged, and points (BR-20)", () => {
  it("counts logs on estimated issues only, and sums open story points", async () => {
    const s = await seed("yc");
    const est = await s.issue({ projectId: s.alpha.id, key: "A-1", assigneeId: s.ana.id, estimateMinutes: 600, storyPoints: 5 });
    const unest = await s.issue({ projectId: s.alpha.id, key: "A-2", assigneeId: s.ana.id, storyPoints: 3 });
    await s.issue({ projectId: s.alpha.id, key: "A-3", assigneeId: s.ana.id, status: "DONE", storyPoints: 8 });
    await createWorkLogFixture({ issueId: est.id, userId: s.ana.id, minutes: 120, workDate: new Date() });
    await createWorkLogFixture({ issueId: unest.id, userId: s.ana.id, minutes: 300, workDate: new Date() });

    const res = await WorkloadService.getWorkload(s.mgrActor, { teamId: s.team.id });
    const ana = res.rows.find((r) => r.userId === s.ana.id)!;
    expect(ana).toMatchObject({ estimatedMinutes: 600, loggedMinutes: 120, remainingMinutes: 480, points: 8 });
    expect(res.totals.points).toBe(8);
  });
});

describe("Active sprints filter (BR-18)", () => {
  it("counts only open work in an active sprint, and names that sprint", async () => {
    const s = await seed("yd");
    const active = await prisma.sprint.create({
      data: { projectId: s.alpha.id, name: "S1", status: "ACTIVE" },
    });
    const planned = await prisma.sprint.create({
      data: { projectId: s.alpha.id, name: "S2", status: "PLANNED" },
    });
    await s.issue({ projectId: s.alpha.id, key: "A-1", assigneeId: s.ana.id, estimateMinutes: 60, sprintId: active.id });
    await s.issue({ projectId: s.alpha.id, key: "A-2", assigneeId: s.ana.id, sprintId: active.id });
    await s.issue({ projectId: s.alpha.id, key: "A-3", assigneeId: s.ana.id, estimateMinutes: 900, sprintId: planned.id });
    await s.issue({ projectId: s.beta.id, key: "B-1", assigneeId: s.ana.id, estimateMinutes: 900 });

    const res = await WorkloadService.getWorkload(s.mgrActor, { teamId: s.team.id, sprint: "active" });
    const ana = res.rows.find((r) => r.userId === s.ana.id)!;
    expect(ana).toMatchObject({ openIssues: 2, unestimated: 1, remainingMinutes: 60 });
    expect(res.unestimatedSprintId).toBe(active.id);
    expect(res.projects.map((p) => [p.projectId, p.sprintId])).toEqual([[s.alpha.id, active.id]]);

    const issues = await WorkloadService.getUserIssues(s.mgrActor, s.ana.id, { sprint: "active" });
    expect(issues.map((i) => i.key).sort()).toEqual(["A-1", "A-2"]);
  });
});

describe("unassigned work (BR-19)", () => {
  it("counts open unassigned issues in the team's projects, and nowhere else", async () => {
    const s = await seed("ye");
    const gamma = await createProjectWithStatuses({
      data: { organizationId: s.org.id, key: "Gye", name: "Gamma" },
    });
    await s.issue({ projectId: s.alpha.id, key: "A-1", assigneeId: s.ana.id, estimateMinutes: 60 });
    await s.issue({ projectId: s.alpha.id, key: "A-2", assigneeId: null });
    await s.issue({ projectId: s.alpha.id, key: "A-3", assigneeId: null });
    await s.issue({ projectId: s.alpha.id, key: "A-4", assigneeId: null, status: "DONE" });
    await s.issue({ projectId: gamma.id, key: "G-1", assigneeId: null });

    const res = await WorkloadService.getWorkload(s.mgrActor, { teamId: s.team.id });
    expect(res.unassigned).toEqual({ openIssues: 2, projectIds: [s.alpha.id], sprintId: null });
  });
});

describe("a project lead's view (BR-17)", () => {
  async function withLead(tag: string) {
    const s = await seed(tag);
    const lead = await prisma.user.create({
      data: { organizationId: s.org.id, email: `lead-${tag}@x.com`, name: "lead" },
    });
    await prisma.projectMember.createMany({
      data: [
        { projectId: s.alpha.id, userId: lead.id, role: "LEAD" },
        { projectId: s.alpha.id, userId: s.ana.id, role: "MEMBER" },
        { projectId: s.alpha.id, userId: s.outsider.id, role: "VIEWER" },
        { projectId: s.beta.id, userId: s.bo.id, role: "LEAD" },
      ],
    });
    const leadActor = { userId: lead.id, orgRole: "MEMBER", organizationId: s.org.id } as Actor;
    return { ...s, lead, leadActor };
  }

  it("shows a lead with no team their project's people and that project's work only", async () => {
    const s = await withLead("yf");
    await s.issue({ projectId: s.alpha.id, key: "A-1", assigneeId: s.ana.id, estimateMinutes: 600 });
    await s.issue({ projectId: s.beta.id, key: "B-1", assigneeId: s.ana.id, estimateMinutes: 6000 });
    // Bo is not in Alpha but still holds work there: it must not vanish.
    await s.issue({ projectId: s.alpha.id, key: "A-2", assigneeId: s.bo.id, estimateMinutes: 60 });

    const res = await WorkloadService.getWorkload(s.leadActor);
    expect(res.teams).toEqual([]);
    expect(res.ledProjects.map((p) => [p.id, p.memberCount])).toEqual([[s.alpha.id, 2]]);
    expect(res.selectedProjectId).toBe(s.alpha.id);
    const byId = Object.fromEntries(res.rows.map((r) => [r.userId, r.remainingMinutes]));
    // The viewer (outsider) is not listed; Ana's Beta work is not counted.
    expect(byId).toEqual({ [s.ana.id]: 600, [s.bo.id]: 60, [s.lead.id]: 0 });
    expect(await WorkloadService.hasScope(s.leadActor)).toBe(true);
  });

  it("404s a project they do not lead, and a drill-in outside their project", async () => {
    const s = await withLead("yg");
    await expect(
      WorkloadService.getWorkload(s.leadActor, { projectId: s.beta.id }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      WorkloadService.getUserIssues(s.leadActor, s.bo.id, { projectId: s.alpha.id }),
    ).rejects.toBeInstanceOf(NotFoundError);
    // Without a project, a lead has no team scope to see anyone through.
    await expect(WorkloadService.getUserIssues(s.leadActor, s.ana.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("drills into a project member, returning that project's issues only", async () => {
    const s = await withLead("yh");
    await s.issue({ projectId: s.alpha.id, key: "A-1", assigneeId: s.ana.id, estimateMinutes: 60 });
    await s.issue({ projectId: s.beta.id, key: "B-1", assigneeId: s.ana.id, estimateMinutes: 600 });
    const issues = await WorkloadService.getUserIssues(s.leadActor, s.ana.id, { projectId: s.alpha.id });
    expect(issues.map((i) => i.key)).toEqual(["A-1"]);
  });

  it("does not list an archived project as a scope", async () => {
    const s = await withLead("yi");
    await prisma.project.update({ where: { id: s.alpha.id }, data: { status: "ARCHIVED" } });
    const res = await WorkloadService.getWorkload(s.leadActor);
    expect(res.ledProjects).toEqual([]);
    expect(await WorkloadService.hasScope(s.leadActor)).toBe(false);
  });
});
