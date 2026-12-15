import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import { IssueDrawerService } from "@/features/issues/services/issue-drawer.service";
import { CommentService } from "@/features/comments/services/comment.service";
import { NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses } from "./helpers/workflow";

// Integration, real Postgres: the drawer's one read by key (04_issues BR-15).

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}

async function seed(tag: string) {
  const org = await prisma.organization.create({
    data: { name: `Org ${tag}`, domain: `${tag}.example.com` },
  });
  const lead = await prisma.user.create({
    data: { organizationId: org.id, email: `${tag}-lead@x.com`, name: `Lead ${tag}` },
  });
  const project = async (key: string) => {
    const p = await createProjectWithStatuses({
      data: { organizationId: org.id, key, name: `P ${key}`, createdBy: lead.id },
    });
    await prisma.projectMember.create({
      data: { projectId: p.id, userId: lead.id, role: "LEAD", createdBy: lead.id },
    });
    return p;
  };
  const asLead: Actor = { userId: lead.id, orgRole: "MEMBER", organizationId: org.id };
  return { org, lead, asLead, project };
}

beforeEach(reset);
afterAll(() => prisma.$disconnect());

describe("Issue drawer", () => {
  it("loads the issue and its sections by key, whatever the key's case", async () => {
    const { asLead, project } = await seed("drw1");
    const p = await project("DRW");
    const issue = await IssueService.create(asLead, p.id, {
      type: "TASK",
      title: "Drawer me",
      priority: "HIGH",
    });
    await CommentService.create(asLead, issue.id, { body: "First" });

    const dto = await IssueDrawerService.load(asLead, p.id, issue.key.toLowerCase());
    expect(dto.issue).toMatchObject({
      id: issue.id,
      title: "Drawer me",
      priority: "HIGH",
    });
    expect(dto.comments.totalCount).toBe(1);
    expect(dto.members).toEqual([
      expect.objectContaining({ userId: asLead.userId, name: "Lead drw1" }),
    ]);
    expect(dto.attachments.items).toEqual([]);
    expect(dto.timeTracking.totalCount).toBe(0);
  });

  it("refuses a key from another project of the same organization", async () => {
    const { asLead, project } = await seed("drw2");
    const a = await project("AAA");
    const b = await project("BBB");
    const inB = await IssueService.create(asLead, b.id, {
      type: "TASK",
      title: "In B",
      priority: "MEDIUM",
    });
    await expect(IssueDrawerService.load(asLead, a.id, inB.key)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("refuses someone from another organization, and an unknown key", async () => {
    const { asLead, project } = await seed("drw3");
    const p = await project("OWN");
    const issue = await IssueService.create(asLead, p.id, {
      type: "TASK",
      title: "Private",
      priority: "MEDIUM",
    });
    const other = await seed("drw4");
    await expect(
      IssueDrawerService.load(other.asLead, p.id, issue.key),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(IssueDrawerService.load(asLead, p.id, "OWN-999")).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});
