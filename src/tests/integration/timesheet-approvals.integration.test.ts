import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { TimesheetService } from "@/features/timesheets/services/timesheet.service";
import { TimesheetApprovalService } from "@/features/timesheets/services/timesheet-approval.service";
import { TimesheetTeamService } from "@/features/timesheets/services/timesheet-team.service";
import { UserManagementService } from "@/features/user-management/services/user-management.service";
import { UserRepository } from "@/features/authentication/repositories/user.repository";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Tier 4 — module 38 against a REAL Postgres (ADR-0083): capability grants,
// who sees whose time, the approvals inbox (waiting / decided) and Team
// timesheets.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

let rankSeq = 0;
const nextRank = () => `r${(rankSeq++).toString().padStart(5, "0")}`;

// The actor as getActor builds it, grants included (ADR-0083 §1).
async function liveActor(userId: string): Promise<Actor> {
  const state = await UserRepository.findActorState(userId);
  if (!state) throw new Error("no user");
  return {
    userId,
    orgRole: state.orgRole,
    organizationId: state.organizationId,
    grants: state.capabilityGrants.map((g) => g.capability),
  };
}

async function seed(tag: string) {
  const org = await prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
  await prisma.timesheetPolicy.create({
    data: {
      organizationId: org.id,
      effectiveFrom: new Date("2000-01-03T00:00:00.000Z"),
      timezone: "UTC",
      approverRelations: ["REPORTING"],
    },
  });
  const mk = (n: string, role: "ADMIN" | "MEMBER" = "MEMBER") =>
    prisma.user.create({ data: { organizationId: org.id, email: `${n}-${tag}@x.com`, name: n, orgRole: role } });
  const admin = await mk("admin", "ADMIN");
  const mgr = await mk("mgr");
  const ana = await mk("ana");
  const bo = await mk("bo");
  const cy = await mk("cy");
  const hr = await mk("hr");

  // mgr manages Squad; Sub sits under Squad with no manager of its own, so
  // cy is in mgr's scope through the descendant (ADR-0032) but her approver
  // falls back to an admin (37 BR-30).
  const squad = await prisma.team.create({ data: { organizationId: org.id, name: "Squad", managerId: mgr.id } });
  const sub = await prisma.team.create({ data: { organizationId: org.id, name: "Sub", parentTeamId: squad.id } });
  await prisma.teamMembership.createMany({
    data: [
      { teamId: squad.id, userId: ana.id },
      { teamId: squad.id, userId: bo.id },
      { teamId: sub.id, userId: cy.id },
    ],
  });
  const alpha = await createProjectWithStatuses({ data: { organizationId: org.id, key: `A${tag}`, name: "Alpha" } });
  await prisma.projectMember.createMany({
    data: [ana, bo, cy].map((u) => ({ projectId: alpha.id, userId: u.id, role: "MEMBER" as const })),
  });
  const issue = await prisma.issue.create({
    data: {
      projectId: alpha.id,
      key: `A${tag}-1`,
      type: "TASK",
      title: "work",
      status: "TODO",
      statusId: await statusFor(alpha.id, "TODO"),
      priority: "MEDIUM",
      reporterId: admin.id,
      rank: nextRank(),
    },
  });
  const a = {
    admin: await liveActor(admin.id),
    mgr: await liveActor(mgr.id),
    ana: await liveActor(ana.id),
    bo: await liveActor(bo.id),
    cy: await liveActor(cy.id),
    hr: await liveActor(hr.id),
  };
  const period = await TimesheetService.currentPeriodStart(a.ana);
  return { org, admin, mgr, ana, bo, cy, hr, squad, sub, alpha, issue, period, a };
}

async function submitWeek(s: Awaited<ReturnType<typeof seed>>, who: Actor, minutes: number) {
  const row = await TimesheetService.addRow(who, s.period, { issueId: s.issue.id });
  await TimesheetService.saveCell(who, s.period, row.id!, s.period, { duration: minutes });
  const week = await TimesheetService.getWeek(who, s.period);
  return TimesheetService.submit(who, s.period, week.version);
}

describe("capability grants (ADR-0083 §1, 14 BR-10–BR-13)", () => {
  it("grants VIEW_TIME_REPORTS once, audits it, and the next request sees it", async () => {
    const s = await seed("g1");
    const first = await UserManagementService.grantCapability(s.a.admin, s.hr.id, "VIEW_TIME_REPORTS");
    const again = await UserManagementService.grantCapability(s.a.admin, s.hr.id, "VIEW_TIME_REPORTS");
    expect(first.grantedCapabilities).toEqual(["VIEW_TIME_REPORTS"]);
    expect(again.grantedCapabilities).toEqual(["VIEW_TIME_REPORTS"]);
    expect(await prisma.userCapabilityGrant.count({ where: { userId: s.hr.id } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: "CAPABILITY_GRANTED", entityId: s.hr.id } })).toBe(1);
    expect((await liveActor(s.hr.id)).grants).toEqual(["VIEW_TIME_REPORTS"]);

    // The Users filter "Time reports".
    const list = await UserManagementService.list(s.a.admin, { page: 1, pageSize: 25, capability: "VIEW_TIME_REPORTS" });
    expect(list.data.map((u) => u.id)).toEqual([s.hr.id]);
  });

  it("refuses off-list values (422), admins and the deactivated (409), and non-admins (403)", async () => {
    const s = await seed("g2");
    await expect(UserManagementService.grantCapability(s.a.admin, s.hr.id, "MANAGE_USERS")).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(
      UserManagementService.grantCapability(s.a.admin, s.admin.id, "VIEW_TIME_REPORTS"),
    ).rejects.toBeInstanceOf(ConflictError);
    await prisma.user.update({ where: { id: s.bo.id }, data: { isActive: false } });
    await expect(UserManagementService.grantCapability(s.a.admin, s.bo.id, "VIEW_TIME_REPORTS")).rejects.toThrow(
      "Reactivate bo first.",
    );
    await expect(UserManagementService.grantCapability(s.a.mgr, s.hr.id, "VIEW_TIME_REPORTS")).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    const other = await seed("g2b");
    await expect(
      UserManagementService.grantCapability(other.a.admin, s.hr.id, "VIEW_TIME_REPORTS"),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(await prisma.userCapabilityGrant.count()).toBe(0);
  });

  it("revokes by soft delete, idempotently; a re-grant writes a new row", async () => {
    const s = await seed("g3");
    await UserManagementService.grantCapability(s.a.admin, s.hr.id, "VIEW_TIME_REPORTS");
    const off = await UserManagementService.revokeCapability(s.a.admin, s.hr.id, "VIEW_TIME_REPORTS");
    await UserManagementService.revokeCapability(s.a.admin, s.hr.id, "VIEW_TIME_REPORTS");
    expect(off.grantedCapabilities).toEqual([]);
    expect(await prisma.auditLog.count({ where: { action: "CAPABILITY_REVOKED" } })).toBe(1);
    await UserManagementService.grantCapability(s.a.admin, s.hr.id, "VIEW_TIME_REPORTS");
    const rows = await prisma.userCapabilityGrant.findMany({ where: { userId: s.hr.id }, orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => r.deletedAt === null)).toEqual([false, true]);
    // The partial unique index holds even against a direct second live row.
    await expect(
      prisma.userCapabilityGrant.create({
        data: { organizationId: s.org.id, userId: s.hr.id, capability: "VIEW_TIME_REPORTS" },
      }),
    ).rejects.toThrow();
  });

  it("promotion to admin revokes the grant; a demotion brings nothing back", async () => {
    const s = await seed("g4");
    await UserManagementService.grantCapability(s.a.admin, s.hr.id, "VIEW_TIME_REPORTS");
    const promoted = await UserManagementService.update(s.a.admin, s.hr.id, { orgRole: "ADMIN" });
    expect(promoted.grantedCapabilities).toEqual([]);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "CAPABILITY_REVOKED", entityId: s.hr.id } });
    expect(audit.afterData).toMatchObject({ capability: "VIEW_TIME_REPORTS", reason: "promoted to admin" });
    const demoted = await UserManagementService.update(s.a.admin, s.hr.id, { orgRole: "MEMBER" });
    expect(demoted.grantedCapabilities).toEqual([]);
    expect((await liveActor(s.hr.id)).grants).toEqual([]);
  });

  it("deactivation keeps the grant, listed, and reactivation brings it back", async () => {
    const s = await seed("g5");
    await UserManagementService.grantCapability(s.a.admin, s.hr.id, "VIEW_TIME_REPORTS");
    const off = await UserManagementService.update(s.a.admin, s.hr.id, { isActive: false });
    expect(off.grantedCapabilities).toEqual(["VIEW_TIME_REPORTS"]);
    await UserManagementService.update(s.a.admin, s.hr.id, { isActive: true });
    expect((await liveActor(s.hr.id)).grants).toEqual(["VIEW_TIME_REPORTS"]);
  });
});

describe("who sees whose time (38 BR-1–BR-3)", () => {
  it("a manager reads a descendant team member's week read-only, and can't decide it", async () => {
    const s = await seed("v1");
    const sheet = await submitWeek(s, s.a.cy, 60);
    const view = await TimesheetApprovalService.viewWeek(s.a.mgr, sheet.id!);
    expect(view.week.permissions.canDecide).toBe(false);
    expect(view.week.totals.loggedMinutes).toBe(60);
    await expect(TimesheetApprovalService.approve(s.a.mgr, sheet.id!)).rejects.toBeInstanceOf(NotFoundError);
    // History is visible too.
    expect((await TimesheetApprovalService.history(s.a.mgr, sheet.id!)).length).toBeGreaterThan(0);

    // A management read, audited once that day however often it's opened
    // (ADR-0096 §4); the owner opening their own week writes nothing.
    await TimesheetApprovalService.viewWeek(s.a.mgr, sheet.id!);
    await TimesheetApprovalService.viewWeek(s.a.cy, sheet.id!);
    const views = await prisma.auditLog.findMany({ where: { action: "MANAGEMENT_VIEW" } });
    expect(views.map((v) => [v.actorId, v.entityId, v.afterData])).toEqual([
      [s.a.mgr.userId, s.a.cy.userId, { surface: "TIMESHEET", timesheetId: sheet.id, periodStart: sheet.periodStart }],
    ]);
  });

  it("a holder sees anyone's week; a revoke closes it on the next request", async () => {
    const s = await seed("v2");
    const sheet = await submitWeek(s, s.a.ana, 30);
    await expect(TimesheetApprovalService.viewWeek(s.a.hr, sheet.id!)).rejects.toBeInstanceOf(NotFoundError);
    await UserManagementService.grantCapability(s.a.admin, s.hr.id, "VIEW_TIME_REPORTS");
    const holder = await liveActor(s.hr.id);
    expect((await TimesheetApprovalService.viewWeek(holder, sheet.id!)).week.permissions.canDecide).toBe(false);
    expect((await TimesheetTeamService.week(holder, { status: "all", limit: 25 })).everyone).toBe(true);
    await UserManagementService.revokeCapability(s.a.admin, s.hr.id, "VIEW_TIME_REPORTS");
    const after = await liveActor(s.hr.id);
    await expect(TimesheetApprovalService.viewWeek(after, sheet.id!)).rejects.toBeInstanceOf(NotFoundError);
    await expect(TimesheetTeamService.week(after, { status: "all", limit: 25 })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("a plain member, and another org, get 404", async () => {
    const s = await seed("v3");
    const sheet = await submitWeek(s, s.a.ana, 30);
    await expect(TimesheetApprovalService.viewWeek(s.a.bo, sheet.id!)).rejects.toBeInstanceOf(NotFoundError);
    await expect(TimesheetTeamService.week(s.a.bo, { status: "all", limit: 25 })).rejects.toBeInstanceOf(NotFoundError);
    const other = await seed("v3b");
    await expect(TimesheetApprovalService.viewWeek(other.a.admin, sheet.id!)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("the approvals inbox (38 BR-9–BR-13)", () => {
  it("waiting carries the new fields, filters, and pages by cursor", async () => {
    const s = await seed("q1");
    await submitWeek(s, s.a.ana, 90);
    await submitWeek(s, s.a.bo, 60);
    const all = await TimesheetApprovalService.queue(s.a.mgr, 50, { view: "waiting" });
    expect(all.total).toBe(2);
    expect(all.totalCapped).toBe(false);
    expect(all.summary).toMatchObject({ late: 0, resubmitted: 0, weeks: [{ periodStart: s.period, count: 2 }] });
    expect(all.items[0]).toMatchObject({
      team: "Squad",
      status: "SUBMITTED",
      resubmitted: false,
      slots: [{ relation: "REPORTING", project: null, standIn: false }],
    });
    expect(all.items.map((i) => i.visibleBillableMinutes).every((m) => m >= 0)).toBe(true);

    const onlyAna = await TimesheetApprovalService.queue(s.a.mgr, 50, { view: "waiting", userId: s.ana.id });
    expect(onlyAna.items.map((i) => i.owner.id)).toEqual([s.ana.id]);

    const first = await TimesheetApprovalService.queue(s.a.mgr, 1, { view: "waiting" });
    expect(first.nextCursor).not.toBeNull();
    const second = await TimesheetApprovalService.queue(s.a.mgr, 1, { view: "waiting", cursor: first.nextCursor! });
    expect(second.items[0]!.timesheetId).not.toBe(first.items[0]!.timesheetId);
    expect(second.nextCursor).toBeNull();

    // Home's call is unchanged in shape.
    const home = await TimesheetApprovalService.queue(s.a.mgr, 5);
    expect(home.total).toBe(2);
  });

  it("decided lists my decisions newest first, including an admin stand-in's", async () => {
    const s = await seed("q2");
    const anaSheet = await submitWeek(s, s.a.ana, 90);
    const cySheet = await submitWeek(s, s.a.cy, 30); // Sub has no manager → an admin decides
    await TimesheetApprovalService.approve(s.a.mgr, anaSheet.id!);
    const decided = await TimesheetApprovalService.queue(s.a.mgr, 50, { view: "decided" });
    expect(decided.total).toBe(1);
    expect(decided.items[0]).toMatchObject({ timesheetId: anaSheet.id, decision: "APPROVED", status: "APPROVED" });

    await TimesheetApprovalService.approve(s.a.admin, cySheet.id!);
    const adminDecided = await TimesheetApprovalService.queue(s.a.admin, 50, { view: "decided" });
    expect(adminDecided.items.map((i) => i.timesheetId)).toEqual([cySheet.id]);
    expect(await TimesheetApprovalService.queue(s.a.mgr, 50, { view: "waiting" })).toMatchObject({ total: 0 });
  });

  it("bulk approve of a week resubmitted since loading says changed and approves nothing", async () => {
    const s = await seed("q3");
    const sheet = await submitWeek(s, s.a.ana, 90);
    const loaded = await TimesheetApprovalService.queue(s.a.mgr, 50, { view: "waiting" });
    const week = await TimesheetApprovalService.viewWeek(s.a.mgr, sheet.id!);
    await TimesheetApprovalService.returnLines(s.a.mgr, sheet.id!, {
      rows: [{ rowId: week.week.rows[0]!.id!, reason: "detail please" }],
    });
    const again = await TimesheetService.getWeek(s.a.ana, s.period);
    await TimesheetService.submit(s.a.ana, s.period, again.version);
    const { results } = await TimesheetApprovalService.approveMany(s.a.mgr, [
      { timesheetId: sheet.id!, round: loaded.items[0]!.round },
    ]);
    expect(results[0]!.outcome).toBe("CONFLICT");
    const now = await TimesheetApprovalService.queue(s.a.mgr, 50, { view: "waiting" });
    expect(now.items[0]).toMatchObject({ resubmitted: true });
    expect(now.summary?.resubmitted).toBe(1);
  });
});

describe("Team timesheets (38 BR-14–BR-19)", () => {
  it("a manager sees their teams and descendants, minus themselves, with whole-scope tiles", async () => {
    const s = await seed("t1");
    await submitWeek(s, s.a.ana, 120);
    const team = await TimesheetTeamService.week(s.a.mgr, { status: "all", limit: 25 });
    expect(team.everyone).toBe(false);
    expect(team.items.map((i) => i.user.name)).toEqual(["ana", "bo", "cy"]);
    expect(team.teams.map((t) => t.name)).toEqual(["Squad", "Sub"]);
    expect(team.summary).toMatchObject({ people: 3, waiting: 1, notSubmitted: 2 });
    const ana = team.items.find((i) => i.user.name === "ana")!;
    expect(ana).toMatchObject({ status: "SUBMITTED", loggedMinutes: 120, team: "Squad" });
    expect(ana.dayMinutes).toHaveLength(7);
    expect(team.items.find((i) => i.user.name === "bo")).toMatchObject({ status: "NOT_STARTED", timesheetId: null });

    // A team includes its descendants; a status filter narrows the rows, not the tiles.
    const sub = await TimesheetTeamService.week(s.a.mgr, { status: "all", limit: 25, teamId: s.sub.id });
    expect(sub.items.map((i) => i.user.name)).toEqual(["cy"]);
    const waiting = await TimesheetTeamService.week(s.a.mgr, { status: "waiting", limit: 25 });
    expect(waiting.items.map((i) => i.user.name)).toEqual(["ana"]);
    expect(waiting.summary.people).toBe(3);
    // "No team" and teams outside the scope are not a manager's to pick.
    await expect(TimesheetTeamService.week(s.a.mgr, { status: "all", limit: 25, teamId: "none" })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("an admin sees everyone (minus themselves), and No team; pages by name", async () => {
    const s = await seed("t2");
    const all = await TimesheetTeamService.week(s.a.admin, { status: "all", limit: 2 });
    expect(all.everyone).toBe(true);
    expect(all.summary.people).toBe(5);
    expect(all.items.map((i) => i.user.name)).toEqual(["ana", "bo"]);
    const next = await TimesheetTeamService.week(s.a.admin, { status: "all", limit: 2, cursor: all.nextCursor! });
    expect(next.items.map((i) => i.user.name)).toEqual(["cy", "hr"]);
    const none = await TimesheetTeamService.week(s.a.admin, { status: "all", limit: 25, teamId: "none" });
    expect(none.items.map((i) => i.user.name)).toEqual(["hr", "mgr"]);
  });
});
