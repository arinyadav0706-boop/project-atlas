import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { OrganizationService } from "@/features/admin/services/organization.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { ProjectRequestService } from "@/features/projects/services/project-request.service";
import { ConflictError, ForbiddenError, NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";

// Integration — real Postgres. Who can create projects and project requests
// (ADR-0090, 03_projects BR-14–BR-22): the policy, the grant, the one create
// path with the requester as LEAD, notifications, audit, F-1 and the race.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}

async function seed(tag: string) {
  const org = await prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
  const mk = (name: string, orgRole: "ADMIN" | "MEMBER") =>
    prisma.user.create({
      data: { organizationId: org.id, email: `${name}-${tag}@x.com`, name: `${name} ${tag}`, orgRole },
    });
  const [admin, member, granted, other] = await Promise.all([
    mk("admin", "ADMIN"),
    mk("member", "MEMBER"),
    mk("granted", "MEMBER"),
    mk("other", "MEMBER"),
  ]);
  await prisma.userCapabilityGrant.create({
    data: { organizationId: org.id, userId: granted.id, capability: "CREATE_PROJECTS", createdBy: admin.id },
  });
  const actor = (userId: string, orgRole: "ADMIN" | "MEMBER", grants: string[] = []): Actor => ({
    userId,
    orgRole,
    organizationId: org.id,
    grants,
  });
  return {
    org,
    admin,
    member,
    granted,
    other,
    asAdmin: actor(admin.id, "ADMIN"),
    asMember: actor(member.id, "MEMBER"),
    asGranted: actor(granted.id, "MEMBER", ["CREATE_PROJECTS"]),
    asOther: actor(other.id, "MEMBER"),
  };
}

type Seed = Awaited<ReturnType<typeof seed>>;

async function restrict(s: Seed) {
  await OrganizationService.updateSettings(s.asAdmin, { name: s.org.name, projectCreationPolicy: "RESTRICTED" });
}

const ask = (s: Seed, name = "Mobile App", key = "MOB") =>
  ProjectRequestService.create(s.asMember, { name, key, reason: "We are starting the app rebuild." });

beforeEach(reset);
afterAll(() => prisma.$disconnect());

describe("the policy (BR-14)", () => {
  it("defaults to Everyone: a member creates a project as before", async () => {
    const s = await seed("ev");
    expect((await OrganizationService.getSettings(s.asAdmin)).projectCreationPolicy).toBe("EVERYONE");
    const project = await ProjectService.create(s.asMember, { key: "ENG", name: "Engineering" });
    expect(project.myRole).toBe("LEAD");
    const context = await ProjectRequestService.context(s.asMember);
    expect(context).toMatchObject({ policy: "EVERYONE", canCreate: true, canReview: false, mine: [] });
  });

  it("Restricted: a member gets 403; an admin and a granted member can create", async () => {
    const s = await seed("rs");
    await restrict(s);
    await expect(ProjectService.create(s.asMember, { key: "ENG", name: "Eng" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(await prisma.project.count({ where: { organizationId: s.org.id } })).toBe(0);
    await ProjectService.create(s.asAdmin, { key: "ADM", name: "Admin's" });
    await ProjectService.create(s.asGranted, { key: "GRA", name: "Granted's" });
    expect(await prisma.project.count({ where: { organizationId: s.org.id } })).toBe(2);
  });

  it("changing it is audited with before and after", async () => {
    const s = await seed("au");
    const after = await OrganizationService.updateSettings(s.asAdmin, {
      name: s.org.name,
      projectCreationPolicy: "RESTRICTED",
    });
    expect(after.projectCreationPolicy).toBe("RESTRICTED");
    const row = await prisma.auditLog.findFirstOrThrow({
      where: { organizationId: s.org.id, action: "ORG_SETTINGS_CHANGED" },
    });
    expect(row.beforeData).toMatchObject({ projectCreationPolicy: "EVERYONE" });
    expect(row.afterData).toMatchObject({ projectCreationPolicy: "RESTRICTED" });

    // Saving the other settings without the field keeps it.
    await OrganizationService.updateSettings(s.asAdmin, { name: "Renamed" });
    expect((await OrganizationService.getSettings(s.asAdmin)).projectCreationPolicy).toBe("RESTRICTED");
  });

  it("only an org-settings holder can change it", async () => {
    const s = await seed("ow");
    await expect(
      OrganizationService.updateSettings(s.asGranted, { name: s.org.name, projectCreationPolicy: "RESTRICTED" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("asking (BR-15, BR-16)", () => {
  it("is refused under Everyone, and for someone who can create", async () => {
    const s = await seed("aske");
    await expect(ask(s)).rejects.toBeInstanceOf(ConflictError);
    await restrict(s);
    await expect(
      ProjectRequestService.create(s.asGranted, { name: "X", key: "", reason: "r" }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("notifies every reviewer and nobody else, and is audited", async () => {
    const s = await seed("askn");
    await restrict(s);
    const request = await ask(s);
    expect(request).toMatchObject({ status: "PENDING", name: "Mobile App", key: "MOB" });

    const notes = await prisma.notification.findMany({ where: { type: "PROJECT_REQUESTED" } });
    expect(notes.map((n) => n.userId).sort()).toEqual([s.admin.id, s.granted.id].sort());
    expect(notes[0]).toMatchObject({ entityType: "PROJECT_REQUEST", entityId: request.id });
    expect(notes[0]!.message).toContain("asked for a project: Mobile App");

    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "PROJECT_REQUESTED" } });
    expect(audit).toMatchObject({ entityType: "ProjectRequest", entityId: request.id, actorId: s.member.id });

    const context = await ProjectRequestService.context(s.asMember);
    expect(context).toMatchObject({ policy: "RESTRICTED", canCreate: false });
    expect(context.mine.map((r) => r.id)).toEqual([request.id]);
    expect((await ProjectRequestService.context(s.asGranted)).pendingToReview).toBe(1);
  });

  it("refuses a suggested key that a project already uses, and a sixth pending request", async () => {
    const s = await seed("askk");
    await ProjectService.create(s.asAdmin, { key: "MOB", name: "Mobile" });
    await restrict(s);
    await expect(ask(s, "Another mobile", "MOB")).rejects.toThrow(/MOB is already used/);
    for (let i = 0; i < 5; i += 1) await ask(s, `P${i}`, "");
    await expect(ask(s, "Sixth", "")).rejects.toThrow(/already have 5 requests/);
  });

  it("holds the cap when requests arrive in parallel", async () => {
    const s = await seed("askp");
    await restrict(s);
    const results = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => ask(s, `Par ${i}`, "")));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(5);
    expect(await prisma.projectRequest.count({ where: { requesterId: s.member.id } })).toBe(5);
  });
});

describe("approving (BR-19)", () => {
  it("creates the project with the requester as its only LEAD, notifies them, and audits it", async () => {
    const s = await seed("ap");
    await restrict(s);
    const request = await ask(s);

    const project = await ProjectRequestService.approve(s.asGranted, request.id, {
      name: "Mobile App v2",
      key: "MAPP",
    });
    expect(project).toMatchObject({ key: "MAPP", name: "Mobile App v2" });

    const members = await prisma.projectMember.findMany({ where: { projectId: project.id, deletedAt: null } });
    expect(members.map((m) => [m.userId, m.role])).toEqual([[s.member.id, "LEAD"]]);
    // The same create path: the workflow is seeded in the same transaction.
    expect(await prisma.workflowStatus.count({ where: { projectId: project.id } })).toBeGreaterThan(0);
    const created = await prisma.project.findUniqueOrThrow({ where: { id: project.id } });
    expect(created.createdBy).toBe(s.granted.id);

    const row = await prisma.projectRequest.findUniqueOrThrow({ where: { id: request.id } });
    expect(row).toMatchObject({ status: "APPROVED", decidedById: s.granted.id, projectId: project.id });
    expect(row.decidedAt).not.toBeNull();

    const note = await prisma.notification.findFirstOrThrow({ where: { type: "PROJECT_REQUEST_APPROVED" } });
    expect(note).toMatchObject({ userId: s.member.id, projectId: project.id, entityId: request.id });

    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "PROJECT_REQUEST_APPROVED" } });
    expect(audit.afterData).toMatchObject({ projectId: project.id, key: "MAPP", requesterId: s.member.id });

    // The requester's own view links the project; a second answer is refused.
    const mine = await ProjectRequestService.list(s.asMember, { view: "mine", page: 1, pageSize: 25 });
    expect(mine.data[0]!.project).toMatchObject({ id: project.id, key: "MAPP" });
    await expect(
      ProjectRequestService.decline(s.asAdmin, request.id, {}),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("a taken key is a 409 and the request stays pending", async () => {
    const s = await seed("apk");
    await ProjectService.create(s.asAdmin, { key: "TAKEN", name: "Existing" });
    await restrict(s);
    const request = await ask(s, "New", "");
    await expect(
      ProjectRequestService.approve(s.asAdmin, request.id, { name: "New", key: "TAKEN" }),
    ).rejects.toThrow(/TAKEN is already used/);
    expect((await prisma.projectRequest.findUniqueOrThrow({ where: { id: request.id } })).status).toBe("PENDING");
    expect(await prisma.project.count({ where: { organizationId: s.org.id } })).toBe(1);
  });

  it("two reviewers approving at once make one project", async () => {
    const s = await seed("race");
    await restrict(s);
    const request = await ask(s);
    const results = await Promise.allSettled([
      ProjectRequestService.approve(s.asAdmin, request.id, { name: "A", key: "RACEA" }),
      ProjectRequestService.approve(s.asGranted, request.id, { name: "B", key: "RACEB" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected");
    expect(rejected && rejected.status === "rejected" && rejected.reason).toBeInstanceOf(ConflictError);
    expect(await prisma.project.count({ where: { organizationId: s.org.id } })).toBe(1);
  });

  it("the loser of a same-key race hears the request was answered, not that the key is taken", async () => {
    const s = await seed("racek");
    await restrict(s);
    const request = await ask(s);
    const results = await Promise.allSettled([
      ProjectRequestService.approve(s.asAdmin, request.id, { name: "A", key: "SAME" }),
      ProjectRequestService.approve(s.asGranted, request.id, { name: "A", key: "SAME" }),
    ]);
    const rejected = results.find((r) => r.status === "rejected");
    expect(rejected && rejected.status === "rejected" && String(rejected.reason)).toMatch(/already approved/);
    expect(await prisma.project.count({ where: { organizationId: s.org.id } })).toBe(1);
  });

  it("refuses a requester who has been deactivated since", async () => {
    const s = await seed("apd");
    await restrict(s);
    const request = await ask(s);
    await prisma.user.update({ where: { id: s.member.id }, data: { isActive: false } });
    await expect(
      ProjectRequestService.approve(s.asAdmin, request.id, { name: "Mobile", key: "MOB" }),
    ).rejects.toThrow(/deactivated/);
  });

  it("a non-reviewer can't approve, decline or see the review list", async () => {
    const s = await seed("nr");
    await restrict(s);
    const request = await ask(s);
    await expect(
      ProjectRequestService.approve(s.asOther, request.id, { name: "M", key: "MOB" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    // The requester can't approve their own either.
    await expect(
      ProjectRequestService.approve(s.asMember, request.id, { name: "M", key: "MOB" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(ProjectRequestService.decline(s.asOther, request.id, {})).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      ProjectRequestService.list(s.asOther, { view: "review", page: 1, pageSize: 25 }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("declining and cancelling (BR-18)", () => {
  it("decline records the reason and tells the requester", async () => {
    const s = await seed("de");
    await restrict(s);
    const request = await ask(s);
    const declined = await ProjectRequestService.decline(s.asAdmin, request.id, {
      reason: "Use the existing Mobile project.",
    });
    expect(declined).toMatchObject({
      status: "DECLINED",
      declineReason: "Use the existing Mobile project.",
      decidedBy: { id: s.admin.id },
    });
    const note = await prisma.notification.findFirstOrThrow({ where: { type: "PROJECT_REQUEST_DECLINED" } });
    expect(note.userId).toBe(s.member.id);
    expect(note.message).toContain("Use the existing Mobile project.");
    expect(await prisma.auditLog.count({ where: { action: "PROJECT_REQUEST_DECLINED" } })).toBe(1);
    await expect(
      ProjectRequestService.approve(s.asAdmin, request.id, { name: "M", key: "MOB" }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("only the requester cancels; afterwards nobody can approve", async () => {
    const s = await seed("ca");
    await restrict(s);
    const request = await ask(s);
    await expect(ProjectRequestService.cancel(s.asOther, request.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(ProjectRequestService.cancel(s.asAdmin, request.id)).rejects.toBeInstanceOf(ForbiddenError);

    const cancelled = await ProjectRequestService.cancel(s.asMember, request.id);
    expect(cancelled.status).toBe("CANCELLED");
    expect(await prisma.auditLog.count({ where: { action: "PROJECT_REQUEST_CANCELLED" } })).toBe(1);
    await expect(
      ProjectRequestService.approve(s.asAdmin, request.id, { name: "M", key: "MOB" }),
    ).rejects.toBeInstanceOf(ConflictError);
    await expect(ProjectRequestService.cancel(s.asMember, request.id)).rejects.toBeInstanceOf(ConflictError);

    const review = await ProjectRequestService.list(s.asAdmin, { view: "review", page: 1, pageSize: 25 });
    expect(review.counts).toEqual({ PENDING: 0, APPROVED: 0, DECLINED: 0, CANCELLED: 1 });
  });

  it("requests made while restricted can still be answered after switching back to Everyone", async () => {
    const s = await seed("back");
    await restrict(s);
    const request = await ask(s);
    await OrganizationService.updateSettings(s.asAdmin, { name: s.org.name, projectCreationPolicy: "EVERYONE" });
    const project = await ProjectRequestService.approve(s.asAdmin, request.id, { name: "Mobile", key: "MOB" });
    expect(project.key).toBe("MOB");
  });
});

describe("organization scope (F-1, BR-20)", () => {
  it("another organization's reviewers can't see or answer a request", async () => {
    const a = await seed("orga");
    const b = await seed("orgb");
    await restrict(a);
    const request = await ask(a);

    await expect(
      ProjectRequestService.approve(b.asAdmin, request.id, { name: "M", key: "MOB" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(ProjectRequestService.decline(b.asAdmin, request.id, {})).rejects.toBeInstanceOf(NotFoundError);
    await expect(ProjectRequestService.cancel(b.asMember, request.id)).rejects.toBeInstanceOf(NotFoundError);
    const review = await ProjectRequestService.list(b.asAdmin, { view: "review", page: 1, pageSize: 25 });
    expect(review.data).toEqual([]);
    expect(review.pagination.total).toBe(0);
    // Org B's reviewers heard nothing about it.
    expect(await prisma.notification.count({ where: { userId: { in: [b.admin.id, b.granted.id] } } })).toBe(0);
    // Org B's policy is its own.
    await ProjectService.create(b.asMember, { key: "BEE", name: "Org B project" });
  });
});
