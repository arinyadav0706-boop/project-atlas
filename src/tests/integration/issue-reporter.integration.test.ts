import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import { IssueActivityService } from "@/features/issues/services/issue-activity.service";
import { issueAudience } from "@/features/issues/services/issue-audience";
import { ForbiddenError, ValidationError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses } from "./helpers/workflow";

// Integration, real Postgres: changing an issue's reporter (04_issues BR-16).

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}

async function seed(tag: string) {
  const org = await prisma.organization.create({
    data: { name: `Org ${tag}`, domain: `${tag}.example.com` },
  });
  const user = (name: string, extra: { isActive?: boolean; orgRole?: "ADMIN" } = {}) =>
    prisma.user.create({
      data: { organizationId: org.id, email: `${tag}-${name}@x.com`, name, ...extra },
    });
  const [lead, member, other, outsider, inactive, admin] = await Promise.all([
    user("Lead"),
    user("Member"),
    user("Other"),
    user("Outsider"),
    user("Inactive", { isActive: false }),
    user("Admin", { orgRole: "ADMIN" }),
  ]);
  const project = await createProjectWithStatuses({
    data: {
      organizationId: org.id,
      key: tag.toUpperCase().slice(0, 8),
      name: `P ${tag}`,
      createdBy: lead.id,
    },
  });
  const join = (userId: string, role: "LEAD" | "MEMBER") =>
    prisma.projectMember.create({
      data: { projectId: project.id, userId, role, createdBy: lead.id },
    });
  await join(lead.id, "LEAD");
  await join(member.id, "MEMBER");
  await join(other.id, "MEMBER");
  await join(inactive.id, "MEMBER");

  const actor = (userId: string, orgRole: Actor["orgRole"] = "MEMBER"): Actor => ({
    userId,
    orgRole,
    organizationId: org.id,
  });
  const issue = await IssueService.create(actor(member.id), project.id, {
    type: "TASK",
    title: "Reported by Member",
    priority: "MEDIUM",
  });
  return { org, project, lead, member, other, outsider, inactive, admin, actor, issue };
}

beforeEach(reset);
afterAll(() => prisma.$disconnect());

describe("Changing the reporter (04_issues BR-16)", () => {
  it("a lead changes it; it is audited, shown in Activity, and the new reporter is a participant", async () => {
    const { lead, member, other, actor, issue, org } = await seed("rep1");
    expect(issue.reporter?.id).toBe(member.id);

    const updated = await IssueService.update(actor(lead.id), issue.id, {
      reporterId: other.id,
      expectedVersion: issue.version,
    });
    expect(updated.reporter).toMatchObject({ id: other.id, name: "Other" });
    expect(updated.canChangeReporter).toBe(true);

    const audit = await prisma.auditLog.findMany({
      where: { organizationId: org.id, entityId: issue.id, action: "ISSUE_FIELDS_CHANGED" },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actorId: lead.id,
      beforeData: { reporterId: member.id },
      afterData: { reporterId: other.id },
    });

    const page = await IssueActivityService.list(actor(lead.id), issue.id, {
      type: "all",
      limit: 20,
    });
    expect(page.items[0]!.changes).toEqual([
      { field: "reporter", from: "Member", to: "Other" },
    ]);

    // The reporter is a participant (ADR-0063): the new one hears, the old
    // one (who neither commented nor pressed Watch) stops.
    const audience = await issueAudience(issue.id, {
      assigneeId: null,
      reporterId: updated.reporter!.id,
    });
    expect(audience).toContain(other.id);
    expect(audience).not.toContain(member.id);
  });

  it("an org admin with no project role may change it (ADR-0024)", async () => {
    const { admin, other, actor, issue } = await seed("rep2");
    const updated = await IssueService.update(actor(admin.id, "ADMIN"), issue.id, {
      reporterId: other.id,
      expectedVersion: issue.version,
    });
    expect(updated.reporter?.id).toBe(other.id);
  });

  it("a member is refused (403), even the reporter themself, and nothing changes", async () => {
    const { member, other, actor, issue } = await seed("rep3");
    await expect(
      IssueService.update(actor(member.id), issue.id, {
        reporterId: other.id,
        expectedVersion: issue.version,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    const after = await IssueService.get(actor(member.id), issue.id);
    expect(after.reporter?.id).toBe(member.id);
    expect(after.version).toBe(issue.version);
    expect(after.canChangeReporter).toBe(false);
  });

  it("a member re-sending the current reporter with another edit is not refused", async () => {
    const { member, actor, issue } = await seed("rep4");
    const updated = await IssueService.update(actor(member.id), issue.id, {
      title: "Renamed",
      reporterId: member.id,
      expectedVersion: issue.version,
    });
    expect(updated.title).toBe("Renamed");
    expect(updated.reporter?.id).toBe(member.id);
  });

  it("refuses a new reporter who isn't a member of the project (422)", async () => {
    const { lead, outsider, actor, issue } = await seed("rep5");
    await expect(
      IssueService.update(actor(lead.id), issue.id, {
        reporterId: outsider.id,
        expectedVersion: issue.version,
      }),
    ).rejects.toThrow(
      new ValidationError("Reporter must be an active member of this project."),
    );
  });

  it("refuses a deactivated member (422)", async () => {
    const { lead, inactive, actor, issue } = await seed("rep6");
    await expect(
      IssueService.update(actor(lead.id), issue.id, {
        reporterId: inactive.id,
        expectedVersion: issue.version,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("refuses a user of another org, even one with a stray membership row (422)", async () => {
    const { lead, project, actor, issue } = await seed("rep7");
    const elsewhere = await prisma.organization.create({
      data: { name: "Elsewhere", domain: "elsewhere.example.com" },
    });
    const stranger = await prisma.user.create({
      data: { organizationId: elsewhere.id, email: "stranger@x.com", name: "Stranger" },
    });
    const attempt = () =>
      IssueService.update(actor(lead.id), issue.id, {
        reporterId: stranger.id,
        expectedVersion: issue.version,
      });
    // Same answer as for a non-member: nothing about the other org leaks.
    await expect(attempt()).rejects.toThrow(
      new ValidationError("Reporter must be an active member of this project."),
    );
    await prisma.projectMember.create({
      data: { projectId: project.id, userId: stranger.id, role: "MEMBER", createdBy: lead.id },
    });
    await expect(attempt()).rejects.toBeInstanceOf(ValidationError);
  });
});
