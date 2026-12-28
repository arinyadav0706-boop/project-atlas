import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { ProjectService } from "@/features/projects/services/project.service";
import { PROJECT_HEADER_FACES } from "@/features/projects/types/project.types";
import { NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses } from "./helpers/workflow";

// PERF-17: the project header reads a few faces, a count and the lead, not
// the whole member list; the settings nav reads a count.

beforeEach(() => prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE'));
afterAll(() => prisma.$disconnect());

async function seed(memberCount: number) {
  const org = await prisma.organization.create({ data: { name: "ph", domain: "ph.example.com" } });
  const users = [];
  for (let i = 0; i < memberCount; i++) {
    users.push(
      await prisma.user.create({
        data: { organizationId: org.id, email: `u${i}@ph.example.com`, name: `User ${i}` },
      }),
    );
  }
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: "PH", name: "ph", createdBy: users[0]!.id },
  });
  for (const [i, user] of users.entries()) {
    await prisma.projectMember.create({
      data: {
        projectId: project.id,
        userId: user.id,
        // The third member is the first lead; the sixth is a later one.
        role: i === 2 || i === 5 ? "LEAD" : "MEMBER",
        createdBy: users[0]!.id,
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)),
      },
    });
  }
  const actor: Actor = { userId: users[0]!.id, orgRole: "MEMBER", organizationId: org.id };
  return { org, users, project, actor };
}

describe("project header members (PERF-17)", () => {
  it("matches what the full member list would show", async () => {
    const s = await seed(8);
    await prisma.projectMember.updateMany({
      where: { projectId: s.project.id, userId: s.users[1]!.id },
      data: { deletedAt: new Date() },
    });
    const all = await ProjectService.listMembers(s.actor, s.project.id);
    const header = await ProjectService.headerMembers(s.actor, s.project.id);
    expect(header.total).toBe(all.length);
    expect(header.total).toBe(7);
    expect(header.shown).toEqual(
      all.slice(0, PROJECT_HEADER_FACES).map((m) => ({ userId: m.userId, name: m.name, avatarUrl: m.avatarUrl })),
    );
    expect(header.leadName).toBe(all.find((m) => m.role === "LEAD")?.name);
    expect(header.leadName).toBe("User 2");
    expect(await ProjectService.countMembers(s.actor, s.project.id)).toBe(7);
  });

  it("has no lead name when nobody leads, and fewer faces than the stack holds", async () => {
    const s = await seed(2);
    await prisma.projectMember.updateMany({ where: { projectId: s.project.id }, data: { role: "MEMBER" } });
    const header = await ProjectService.headerMembers(s.actor, s.project.id);
    expect(header).toMatchObject({ total: 2, leadName: null });
    expect(header.shown).toHaveLength(2);
  });

  it("is 404 from another organization", async () => {
    const s = await seed(1);
    const other = await prisma.organization.create({ data: { name: "o", domain: "o.example.com" } });
    const stranger: Actor = { userId: "nobody", orgRole: "ADMIN", organizationId: other.id };
    await expect(ProjectService.headerMembers(stranger, s.project.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(ProjectService.countMembers(stranger, s.project.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});
