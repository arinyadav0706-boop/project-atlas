import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses } from "./helpers/workflow";

// Integration, real Postgres: a status change keeps the issue's rank, which
// must not fail when the target column already holds that rank.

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

// Found through the drawer on the VERUS demo data, whose columns share ranks.
describe("Status change onto a taken rank", () => {
  it("moves the issue to the end of the target column instead of failing", async () => {
    const { asLead, project } = await seed("rank1");
    const p = await project("RNK");
    const inProgress = await prisma.workflowStatus.findFirstOrThrow({
      where: { projectId: p.id, category: "IN_PROGRESS" },
    });
    const a = await IssueService.create(asLead, p.id, {
      type: "TASK",
      title: "Already started",
      priority: "MEDIUM",
    });
    const moved = await IssueService.transition(asLead, a.id, inProgress.id, a.version);
    const b = await IssueService.create(asLead, p.id, {
      type: "TASK",
      title: "Same rank",
      priority: "MEDIUM",
    });
    // A rank without the random suffix, equal to one already In Progress.
    const { rank } = await prisma.issue.findUniqueOrThrow({ where: { id: a.id } });
    await prisma.issue.update({ where: { id: b.id }, data: { rank } });

    const after = await IssueService.transition(asLead, b.id, inProgress.id, b.version);
    expect(after.workflowStatus.id).toBe(inProgress.id);
    const row = await prisma.issue.findUniqueOrThrow({ where: { id: b.id } });
    expect(row.rank > rank).toBe(true);
    expect(moved.workflowStatus.id).toBe(inProgress.id);
  });
});

