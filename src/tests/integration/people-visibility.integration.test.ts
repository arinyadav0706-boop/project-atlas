import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import { WorkloadService } from "@/features/workload/services/workload.service";
import { AuditLogService } from "@/features/admin/services/audit-log.service";
import { PeopleVisibility, OrgWide } from "@/features/authorization/services/people-visibility.service";
import { auditLogQuerySchema } from "@/features/admin/validation/admin.schemas";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Tier 4 — the one people-visibility rule (ADR-0096) against a REAL Postgres:
// the My team link counts what Workload counts (§3), and management reads
// land in the audit log once a day, readable there (§4).

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

async function seed(tag: string) {
  const org = await prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
  const mk = (n: string, orgRole: "ADMIN" | "MEMBER" = "MEMBER") =>
    prisma.user.create({ data: { organizationId: org.id, email: `${n}-${tag}@x.com`, name: n, orgRole } });
  const [admin, mgr, rep, deep, peer] = [
    await mk("admin", "ADMIN"),
    await mk("mgr"),
    await mk("rep"),
    await mk("deep"),
    await mk("peer"),
  ];
  // mgr manages Squad; Sub sits under it. rep is in Squad, deep in Sub.
  const squad = await prisma.team.create({ data: { organizationId: org.id, name: "Squad", managerId: mgr.id } });
  const sub = await prisma.team.create({ data: { organizationId: org.id, name: "Sub", parentTeamId: squad.id } });
  await prisma.teamMembership.createMany({
    data: [
      { teamId: squad.id, userId: rep.id },
      { teamId: sub.id, userId: deep.id },
    ],
  });
  // X: mgr, rep and peer are members. Z: rep and deep only — mgr isn't in it.
  const x = await createProjectWithStatuses({ data: { organizationId: org.id, key: `X${tag}`, name: "X" } });
  const z = await createProjectWithStatuses({ data: { organizationId: org.id, key: `Z${tag}`, name: "Z" } });
  for (const u of [mgr, rep, peer]) {
    await prisma.projectMember.create({ data: { projectId: x.id, userId: u.id, role: "MEMBER" } });
  }
  for (const u of [rep, deep]) {
    await prisma.projectMember.create({ data: { projectId: z.id, userId: u.id, role: "MEMBER" } });
  }
  let n = 0;
  const issue = async (projectId: string, key: string, assigneeId: string, status: "TODO" | "DONE" = "TODO") => {
    n += 1;
    return prisma.issue.create({
      data: {
        projectId,
        key: `${key}-${n}`,
        type: "TASK",
        title: `issue ${n}`,
        status,
        statusId: await statusFor(projectId, status),
        priority: "MEDIUM",
        reporterId: admin.id,
        rank: `r${String(n).padStart(4, "0")}`,
        assigneeId,
      },
    });
  };
  const actor = (id: string, orgRole: "ADMIN" | "MEMBER" = "MEMBER"): Actor => ({
    userId: id,
    orgRole,
    organizationId: org.id,
  });
  return { org, admin, mgr, rep, deep, peer, squad, sub, x, z, issue, actor };
}

describe("the My team link counts what Workload counts (BR-2a, ADR-0096 §3)", () => {
  it("a manager not on project Z still lists a report's work there", async () => {
    const s = await seed("mt1");
    await s.issue(s.x.id, s.x.key, s.rep.id);
    await s.issue(s.z.id, s.z.key, s.rep.id);
    await s.issue(s.z.id, s.z.key, s.rep.id);
    await s.issue(s.z.id, s.z.key, s.rep.id, "DONE");
    await s.issue(s.z.id, s.z.key, s.deep.id);
    const mgr = s.actor(s.mgr.id);

    // My team's link: /issues?assigneeId=<rep>&openOnly=true.
    const list = await SavedViewService.queryIssues(mgr, { assigneeId: s.rep.id, openOnly: true });
    const workload = await WorkloadService.getWorkload(mgr, { teamId: s.squad.id });
    const row = workload.rows.find((r) => r.userId === s.rep.id);
    expect(row?.openIssues).toBe(3);
    expect(list.totalCount).toBe(3);
    expect(list.items.map((i) => i.assignee?.id)).toEqual([s.rep.id, s.rep.id, s.rep.id]);

    // The view panel's count agrees with the list.
    const [count] = await SavedViewService.countFilters(mgr, [{ assigneeId: s.rep.id, openOnly: true }]);
    expect(count).toEqual({ count: 3, capped: false });

    // A report in a team below theirs too.
    expect((await SavedViewService.queryIssues(mgr, { assigneeId: s.deep.id })).totalCount).toBe(1);

    // Workload's "View unestimated" link, by team (BR-14a).
    expect((await SavedViewService.queryIssues(mgr, { teamId: s.squad.id, openOnly: true })).totalCount).toBe(3);
  });

  it("reaches only the report's own work — not the rest of Z, not the general list", async () => {
    const s = await seed("mt2");
    await s.issue(s.x.id, s.x.key, s.rep.id);
    await s.issue(s.z.id, s.z.key, s.rep.id);
    await s.issue(s.z.id, s.z.key, s.deep.id);
    const mgr = s.actor(s.mgr.id);

    // The unfiltered list stays the manager's own projects (BR-2).
    const all = await SavedViewService.queryIssues(mgr, {});
    expect(all.items.map((i) => i.projectId)).toEqual([s.x.id]);

    // Filtered to rep, Z comes in but only rep's issue in it.
    const reps = await SavedViewService.queryIssues(mgr, { assigneeId: s.rep.id });
    expect(reps.items.every((i) => i.assignee?.id === s.rep.id)).toBe(true);
    expect(reps.projectsMatched).toBe(2);
  });

  it("someone who doesn't manage the person gets their own projects only", async () => {
    const s = await seed("mt3");
    await s.issue(s.x.id, s.x.key, s.rep.id);
    await s.issue(s.z.id, s.z.key, s.rep.id);
    const peer = s.actor(s.peer.id);
    expect((await SavedViewService.queryIssues(peer, { assigneeId: s.rep.id })).totalCount).toBe(1);
    // A team they don't manage doesn't widen either.
    expect((await SavedViewService.queryIssues(peer, { teamId: s.squad.id })).totalCount).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: "MANAGEMENT_VIEW" } })).toBe(0);
  });

  it("offers a report in the Assignee picker though they share no project", async () => {
    const s = await seed("mt4");
    const people = await SavedViewService.assigneeOptions(s.actor(s.mgr.id));
    expect(people.map((p) => p.name)).toEqual(["deep", "mgr", "peer", "rep"]);
    expect((await SavedViewService.assigneeOptions(s.actor(s.peer.id))).map((p) => p.name)).toEqual([
      "mgr",
      "peer",
      "rep",
    ]);
  });
});

describe("management reads are audited (ADR-0096 §4)", () => {
  it("a group page of a report's work is audited like the first page, and a foreign key reads nothing", async () => {
    const s = await seed("au9");
    await s.issue(s.z.id, s.z.key, s.rep.id);
    // deep's issue in Z: in the scope rep's filter opened, not in rep's rows.
    await s.issue(s.z.id, s.z.key, s.deep.id);
    const mgr = s.actor(s.mgr.id);

    const page = await SavedViewService.queryGroupPage(mgr, { assigneeId: s.rep.id }, "priority", "MEDIUM");
    expect(page.items.map((i) => i.assignee?.id)).toEqual([s.rep.id]);
    const rows = await prisma.auditLog.findMany({ where: { action: "MANAGEMENT_VIEW" } });
    expect(rows.map((r) => [r.actorId, r.entityId, r.afterData])).toEqual([[s.mgr.id, s.rep.id, { surface: "ISSUES" }]]);

    // A key naming someone else can't swap the person after the scope was
    // computed from rep (BR-2a): no deep rows, no Unassigned rows.
    for (const key of [s.deep.id, "none"]) {
      expect(await SavedViewService.queryGroupPage(mgr, { assigneeId: s.rep.id }, "assignee", key)).toEqual({
        items: [],
        nextCursor: null,
      });
    }
    // rep's own key is rep's group.
    const own = await SavedViewService.queryGroupPage(mgr, { assigneeId: s.rep.id }, "assignee", s.rep.id);
    expect(own.items.map((i) => i.assignee?.id)).toEqual([s.rep.id]);
  });

  it("writes one row per viewer, person and surface a day, and the log reads it", async () => {
    const s = await seed("au1");
    await s.issue(s.z.id, s.z.key, s.rep.id);
    const mgr = s.actor(s.mgr.id);

    await WorkloadService.getUserIssues(mgr, s.rep.id);
    await WorkloadService.getUserIssues(mgr, s.rep.id);
    await SavedViewService.queryIssues(mgr, { assigneeId: s.rep.id });
    await SavedViewService.queryIssues(mgr, { assigneeId: s.rep.id });
    // Their own queue is not a management read.
    await WorkloadService.getUserIssues(mgr, s.mgr.id);

    const rows = await prisma.auditLog.findMany({ where: { action: "MANAGEMENT_VIEW" }, orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => [r.actorId, r.entityType, r.entityId, r.afterData])).toEqual([
      [s.mgr.id, "User", s.rep.id, { surface: "WORKLOAD" }],
      [s.mgr.id, "User", s.rep.id, { surface: "ISSUES" }],
    ]);

    // Yesterday's row doesn't count against today.
    await prisma.auditLog.updateMany({
      where: { action: "MANAGEMENT_VIEW" },
      data: { createdAt: new Date(Date.now() - 2 * 24 * 3600 * 1000) },
    });
    await WorkloadService.getUserIssues(mgr, s.rep.id);
    expect(await prisma.auditLog.count({ where: { action: "MANAGEMENT_VIEW" } })).toBe(3);

    const page = await AuditLogService.list(
      s.actor(s.admin.id, "ADMIN"),
      auditLogQuerySchema.parse({ action: "MANAGEMENT_VIEW" }),
    );
    // Each names the person and links where it can.
    const read = page.data.map((i) => [i.summary.parts.map((p) => p.text).join(" "), i.entity.href]);
    expect(read.sort()).toEqual([
      ["viewed rep's issues", `/issues?assigneeId=${s.rep.id}`],
      ["viewed rep's workload", "/admin/users?q=rep"],
      ["viewed rep's workload", "/admin/users?q=rep"],
    ]);
  });

  it("a refused drill-in writes nothing", async () => {
    const s = await seed("au2");
    await expect(WorkloadService.getUserIssues(s.actor(s.peer.id), s.rep.id)).rejects.toThrow();
    expect(await prisma.auditLog.count({ where: { action: "MANAGEMENT_VIEW" } })).toBe(0);
  });
});

describe("one rule, each surface its own org-wide capability (ADR-0096 §2)", () => {
  it("never reaches into another organization, admin or not", async () => {
    const s = await seed("ow1");
    const other = await seed("ow2");
    for (const cap of [OrgWide.WORK, OrgWide.TIME, null]) {
      expect(await PeopleVisibility.canViewUserWork(s.actor(s.admin.id, "ADMIN"), other.rep.id, cap)).toBe(false);
    }
    expect(await PeopleVisibility.canViewUserWork(s.actor(s.admin.id, "ADMIN"), s.rep.id, OrgWide.WORK)).toBe(true);
    expect(await PeopleVisibility.canViewUserWork(s.actor(s.mgr.id), s.deep.id, null)).toBe(true);
    expect(await PeopleVisibility.canViewUserWork(s.actor(s.mgr.id), s.peer.id, OrgWide.WORK)).toBe(false);
  });
});
