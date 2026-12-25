import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { TimesheetService } from "@/features/timesheets/services/timesheet.service";
import { TimesheetAdminService } from "@/features/timesheets/services/timesheet-admin.service";
import { TimesheetPolicyService } from "@/features/timesheets/services/timesheet-policy.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/shared/lib/errors";
import { activityInputSchema, clientsQuerySchema, policyChangeSchema } from "@/features/timesheets/validation/timesheet-admin.schemas";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses } from "./helpers/workflow";

// Tier 4 — module 39 against a REAL Postgres (ADR-0084): the activity and
// client catalogues, the effective-dated policy, "client required" and a
// project's client.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

const actorOf = (u: { id: string; orgRole: "ADMIN" | "MEMBER"; organizationId: string }): Actor => ({
  userId: u.id,
  orgRole: u.orgRole,
  organizationId: u.organizationId,
});

async function seed(tag: string) {
  const org = await prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
  await prisma.timesheetPolicy.create({
    data: { organizationId: org.id, effectiveFrom: new Date("2000-01-03T00:00:00.000Z"), timezone: "UTC", approverRelations: ["REPORTING"] },
  });
  const mk = (n: string, role: "ADMIN" | "MEMBER" = "MEMBER") =>
    prisma.user.create({ data: { organizationId: org.id, email: `${n}-${tag}@x.com`, name: n, orgRole: role } });
  const admin = await mk("admin", "ADMIN");
  const ana = await mk("ana");
  const cy = await mk("cy");
  const lee = await mk("lee");
  const outsider = await mk("out");
  // Sub sits under Squad: an activity for Squad reaches Sub's members (39 BR-6).
  const squad = await prisma.team.create({ data: { organizationId: org.id, name: "Squad" } });
  const sub = await prisma.team.create({ data: { organizationId: org.id, name: "Sub", parentTeamId: squad.id } });
  const other = await prisma.team.create({ data: { organizationId: org.id, name: "Other" } });
  await prisma.teamMembership.createMany({
    data: [
      { teamId: squad.id, userId: ana.id },
      { teamId: sub.id, userId: cy.id },
      { teamId: other.id, userId: outsider.id },
    ],
  });
  const alpha = await createProjectWithStatuses({ data: { organizationId: org.id, key: `A${tag}`, name: "Alpha" } });
  await prisma.projectMember.createMany({
    data: [
      { projectId: alpha.id, userId: ana.id, role: "MEMBER" },
      { projectId: alpha.id, userId: lee.id, role: "LEAD" },
    ],
  });
  return {
    org, squad, sub, other, alpha,
    a: { admin: actorOf(admin), ana: actorOf(ana), cy: actorOf(cy), lee: actorOf(lee), outsider: actorOf(outsider) },
  };
}

const activity = (categoryId: string, name: string, over: Record<string, unknown> = {}) =>
  activityInputSchema.parse({ categoryId, name, ...over });

describe("activities and categories (39 BR-3..BR-8)", () => {
  it("creates, refuses a duplicate, archives and restores — never deletes", async () => {
    const s = await seed("act");
    const { id: cat } = await TimesheetAdminService.createCategory(s.a.admin, { name: "Client work" });
    const { id } = await TimesheetAdminService.createActivity(s.a.admin, activity(cat, "Client meeting", { billable: true, requiresClient: true }));

    let list = await TimesheetAdminService.activities(s.a.admin);
    const group = list.categories.find((c) => c.id === cat)!;
    expect(group.activities.map((a) => [a.name, a.billable, a.requiresClient, a.usageMinutes30d])).toEqual([["Client meeting", true, true, 0]]);
    expect(list.summary.clientRequired).toBe(1);

    await expect(TimesheetAdminService.createActivity(s.a.admin, activity(cat, "client MEETING"))).rejects.toBeInstanceOf(ConflictError);

    await TimesheetAdminService.updateActivity(s.a.admin, id, { archived: true });
    list = await TimesheetAdminService.activities(s.a.admin);
    expect(list.summary.archivedNames).toContain("Client meeting");

    // A clash with an archived name answers 409 and names it, so the screen can offer Restore.
    const clash = await TimesheetAdminService.createActivity(s.a.admin, activity(cat, "Client meeting")).catch((e: unknown) => e);
    expect(clash).toBeInstanceOf(ConflictError);
    expect((clash as ConflictError).extra).toMatchObject({ archived: { kind: "activity", id } });

    await TimesheetAdminService.updateActivity(s.a.admin, id, { archived: false });
    expect((await prisma.activity.findUniqueOrThrow({ where: { id } })).archivedAt).toBeNull();
    expect(await prisma.auditLog.count({ where: { entityId: id } })).toBeGreaterThanOrEqual(3);
  });

  it("archives a category only once it has no active activities", async () => {
    const s = await seed("cat");
    const { id: cat } = await TimesheetAdminService.createCategory(s.a.admin, { name: "Internal" });
    const { id } = await TimesheetAdminService.createActivity(s.a.admin, activity(cat, "Research"));
    await expect(TimesheetAdminService.updateCategory(s.a.admin, cat, { archived: true })).rejects.toBeInstanceOf(ConflictError);
    await TimesheetAdminService.updateActivity(s.a.admin, id, { archived: true });
    await TimesheetAdminService.updateCategory(s.a.admin, cat, { archived: true });
    expect((await prisma.activityCategory.findUniqueOrThrow({ where: { id: cat } })).archivedAt).not.toBeNull();
  });

  it("caps categories at 50 and activities at 500 (BR-3)", async () => {
    const s = await seed("cap");
    const existing = await prisma.activityCategory.count({ where: { organizationId: s.org.id } });
    await prisma.activityCategory.createMany({
      data: Array.from({ length: 50 - existing }, (_, i) => ({ organizationId: s.org.id, name: `C${i}`, position: 100 + i })),
    });
    await expect(TimesheetAdminService.createCategory(s.a.admin, { name: "One more" })).rejects.toBeInstanceOf(ValidationError);

    const cat = await prisma.activityCategory.findFirstOrThrow({ where: { organizationId: s.org.id } });
    const acts = await prisma.activity.count({ where: { organizationId: s.org.id } });
    await prisma.activity.createMany({
      data: Array.from({ length: 500 - acts }, (_, i) => ({ organizationId: s.org.id, categoryId: cat.id, name: `A${i}`, position: i })),
    });
    await expect(TimesheetAdminService.createActivity(s.a.admin, activity(cat.id, "One more"))).rejects.toBeInstanceOf(ValidationError);
  });

  it("an activity for a team reaches its sub-teams, not other teams (BR-6)", async () => {
    const s = await seed("vis");
    const { id: cat } = await TimesheetAdminService.createCategory(s.a.admin, { name: "Ops" });
    await TimesheetAdminService.createActivity(s.a.admin, activity(cat, "On-call", { visibleToAllTeams: false, teamIds: [s.squad.id] }));
    const names = async (a: Actor) =>
      (await TimesheetService.activityOptions(a)).categories.flatMap((c) => c.activities.map((x) => x.name));
    expect(await names(s.a.ana)).toContain("On-call");
    expect(await names(s.a.cy)).toContain("On-call");
    expect(await names(s.a.outsider)).not.toContain("On-call");
  });
});

describe("clients (39 BR-11..BR-16)", () => {
  it("pages by keyset, refuses a duplicate, and the picker shows active ones only, at most 20", async () => {
    const s = await seed("cli");
    await prisma.client.createMany({
      data: Array.from({ length: 27 }, (_, i) => ({ organizationId: s.org.id, name: `Client ${String(i).padStart(2, "0")}`, currency: "USD" })),
    });
    const first = await TimesheetAdminService.clients(s.a.admin, clientsQuerySchema.parse({}));
    expect(first.items).toHaveLength(25);
    expect(first.total).toBe(27);
    const second = await TimesheetAdminService.clients(s.a.admin, clientsQuerySchema.parse({ cursor: first.nextCursor! }));
    expect(second.items.map((c) => c.name)).toEqual(["Client 25", "Client 26"]);
    expect(second.nextCursor).toBeNull();

    await expect(TimesheetAdminService.createClient(s.a.admin, { name: "client 03", currency: "EUR", defaultBillable: true })).rejects.toBeInstanceOf(ConflictError);

    const victim = first.items[0]!;
    await TimesheetAdminService.updateClient(s.a.admin, victim.id, { archived: true });
    const picker = await TimesheetAdminService.clientOptions(s.a.ana, "");
    expect(picker).toHaveLength(20);
    expect(picker.map((c) => c.id)).not.toContain(victim.id);
    expect((await TimesheetAdminService.clients(s.a.admin, clientsQuerySchema.parse({}))).summary).toEqual({ active: 26, archived: 1 });
  });

  it("a member can't reach the admin screens (BR-1)", async () => {
    const s = await seed("rbac");
    await expect(TimesheetAdminService.activities(s.a.ana)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(TimesheetAdminService.createClient(s.a.ana, { name: "X", currency: "INR", defaultBillable: true })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(TimesheetPolicyService.view(s.a.ana)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(TimesheetPolicyService.cancel(s.a.ana)).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("client required (39 BR-17, 37 BR-24)", () => {
  it("is enforced only once the organization has an active client", async () => {
    const s = await seed("req");
    const { id: cat } = await TimesheetAdminService.createCategory(s.a.admin, { name: "Client work" });
    const { id: act } = await TimesheetAdminService.createActivity(s.a.admin, activity(cat, "Client support", { requiresClient: true }));
    const period = await TimesheetService.currentPeriodStart(s.a.ana);

    const row = await TimesheetService.addRow(s.a.ana, period, { activityId: act });
    await TimesheetService.saveCell(s.a.ana, period, row.id!, period, { duration: 60 });
    let week = await TimesheetService.getWeek(s.a.ana, period);
    expect(week.problems.map((p) => p.code)).not.toContain("CLIENT_REQUIRED");

    const client = await TimesheetAdminService.createClient(s.a.admin, { name: "Northwind", currency: "INR", defaultBillable: true });
    week = await TimesheetService.getWeek(s.a.ana, period);
    expect(week.problems.map((p) => p.code)).toContain("CLIENT_REQUIRED");
    await expect(TimesheetService.submit(s.a.ana, period, week.version)).rejects.toBeInstanceOf(ValidationError);

    await TimesheetService.updateRow(s.a.ana, row.id!, { clientId: client.id, expectedVersion: week.version });
    week = await TimesheetService.getWeek(s.a.ana, period);
    expect(week.problems).toEqual([]);

    // An archived client can't be tagged on a new row (39 BR-13).
    await TimesheetAdminService.updateClient(s.a.admin, client.id, { archived: true });
    await expect(TimesheetService.addRow(s.a.ana, period, { activityId: act, clientId: client.id })).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("policy (39 BR-18..BR-25)", () => {
  const change = (over: Record<string, unknown> = {}) =>
    policyChangeSchema.parse({
      timezone: "Asia/Kolkata",
      weekStartDay: 1,
      dueWeekday: 1,
      dueTime: "11:00",
      autoLockOnApproval: true,
      lockAfterDays: 30,
      overtimeDailyMinutes: null,
      notesRequired: "NONE",
      defaultBillable: false,
      employeesMayOverrideBillable: true,
      approverRelations: ["REPORTING"],
      approvalMode: "PARALLEL",
      ...over,
    });

  it("schedules one change at the next period, replaces it, cancels it, and keeps the history", async () => {
    const s = await seed("pol");
    const before = await TimesheetPolicyService.view(s.a.admin);
    expect(before.scheduled).toBeNull();
    expect(before.current.timezone).toBe("UTC");

    const first = await TimesheetPolicyService.schedule(s.a.admin, change());
    expect(first.scheduled?.effectiveFrom).toBe(before.nextEffectiveFrom);
    expect(first.scheduled?.changes.map((c) => c.field)).toEqual(["timezone", "lockAfterDays"]);
    expect(first.current.id).toBe(before.current.id);

    const replaced = await TimesheetPolicyService.schedule(s.a.admin, change({ lockAfterDays: 14 }));
    expect(replaced.scheduled?.lockAfterDays).toBe(14);
    expect(await prisma.timesheetPolicy.count({ where: { organizationId: s.org.id, deletedAt: null } })).toBe(2);

    const cancelled = await TimesheetPolicyService.cancel(s.a.admin);
    expect(cancelled.scheduled).toBeNull();
    await expect(TimesheetPolicyService.cancel(s.a.admin)).rejects.toBeInstanceOf(NotFoundError);

    const history = await TimesheetPolicyService.history(s.a.admin, { limit: 25 });
    expect(history.items.map((r) => r.state)).toContain("CANCELLED");
    expect(history.items.map((r) => r.state)).toContain("IN_FORCE");
    expect(
      await prisma.auditLog.count({
        where: { organizationId: s.org.id, action: { in: ["TIMESHEET_POLICY_CREATED", "TIMESHEET_POLICY_UPDATED", "TIMESHEET_POLICY_CANCELLED"] } },
      }),
    ).toBe(3);
  });

  it("refuses to replace or cancel a change a submitted week already uses", async () => {
    const s = await seed("ref");
    const view = await TimesheetPolicyService.schedule(s.a.admin, change());
    const sheet = await prisma.timesheet.create({
      data: {
        organizationId: s.org.id,
        userId: s.a.ana.userId,
        periodStart: new Date(`${view.scheduled!.effectiveFrom}T00:00:00.000Z`),
        periodEnd: new Date(`${view.scheduled!.effectiveFrom}T00:00:00.000Z`),
        policyId: view.scheduled!.id,
        status: "SUBMITTED",
      },
    });
    await expect(TimesheetPolicyService.schedule(s.a.admin, change({ lockAfterDays: 7 }))).rejects.toBeInstanceOf(ConflictError);
    await expect(TimesheetPolicyService.cancel(s.a.admin)).rejects.toBeInstanceOf(ConflictError);
    await prisma.timesheet.update({ where: { id: sheet.id }, data: { status: "DRAFT" } });
    await expect(TimesheetPolicyService.cancel(s.a.admin)).resolves.toMatchObject({ scheduled: null });
  });
});

describe("a project's client (03 BR-11, 39 BR-15)", () => {
  it("the lead sets an active client and a billable default; an archived one may stay but not be chosen", async () => {
    const s = await seed("prj");
    const north = await TimesheetAdminService.createClient(s.a.admin, { name: "Northwind", currency: "INR", defaultBillable: true });
    const tail = await TimesheetAdminService.createClient(s.a.admin, { name: "Tailspin", currency: "USD", defaultBillable: false });

    const dto = await ProjectService.update(s.a.lee, s.alpha.id, { clientId: north.id, defaultBillable: false });
    expect([dto.clientId, dto.defaultBillable]).toEqual([north.id, false]);
    expect(await prisma.auditLog.count({ where: { entityId: s.alpha.id, action: "PROJECT_UPDATED" } })).toBe(1);

    await TimesheetAdminService.updateClient(s.a.admin, tail.id, { archived: true });
    await expect(ProjectService.update(s.a.lee, s.alpha.id, { clientId: tail.id })).rejects.toBeInstanceOf(ValidationError);

    await TimesheetAdminService.updateClient(s.a.admin, north.id, { archived: true });
    await expect(ProjectService.update(s.a.lee, s.alpha.id, { name: "Alpha 2", clientId: north.id })).resolves.toMatchObject({ clientId: north.id });

    await expect(ProjectService.update(s.a.ana, s.alpha.id, { defaultBillable: true })).rejects.toBeInstanceOf(ForbiddenError);
  });
});
