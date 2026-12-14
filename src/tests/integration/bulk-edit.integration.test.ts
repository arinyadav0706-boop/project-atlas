import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { BulkEditService } from "@/features/bulk-edit/services/bulk-edit.service";
import { bulkEditSchema } from "@/features/bulk-edit/validation/bulk-edit.schemas";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Integration — real Postgres. Bulk edit must obey the same sprint rules a
// single move does (07_sprint BR-5, 26_subtasks BR-4), or it becomes the way
// round them (23_bulk_edit BR-9).

beforeEach(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
});
afterAll(() => prisma.$disconnect());

async function seed() {
  const org = await prisma.organization.create({ data: { name: "Org", domain: "org.example.com" } });
  const user = await prisma.user.create({
    data: { organizationId: org.id, email: "u@example.com", name: "User" },
  });
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: "BE", name: "Bulk", createdBy: user.id },
  });
  await prisma.projectMember.create({
    data: { projectId: project.id, userId: user.id, role: "MEMBER", createdBy: user.id },
  });
  const sprint = (name: string, status: "PLANNED" | "ACTIVE" | "COMPLETED") =>
    prisma.sprint.create({
      data: { projectId: project.id, name, status, createdBy: user.id },
      select: { id: true },
    });
  let n = 0;
  const issue = async (over: { sprintId?: string; parentId?: string; status?: "TODO" | "DONE" } = {}) => {
    n += 1;
    const status = over.status ?? "TODO";
    return prisma.issue.create({
      data: {
        projectId: project.id,
        key: `BE-${n}`,
        type: over.parentId ? "SUBTASK" : "TASK",
        title: `Issue ${n}`,
        reporterId: user.id,
        status,
        statusId: await statusFor(project.id, status),
        rank: `a${n}`,
        parentId: over.parentId ?? null,
        sprintId: over.sprintId ?? null,
      },
      select: { id: true },
    });
  };
  const actor: Actor = { userId: user.id, orgRole: "MEMBER", organizationId: org.id };
  const move = (ids: string[], sprintId: string | null) =>
    BulkEditService.apply(actor, bulkEditSchema.parse({ issueIds: ids, changes: { sprintId } }));
  const sprintOf = async (id: string) =>
    (await prisma.issue.findUniqueOrThrow({ where: { id }, select: { sprintId: true } })).sprintId;
  return { actor, sprint, issue, move, sprintOf };
}

describe("bulk sprint moves", () => {
  it("refuses to move an issue into a completed sprint", async () => {
    const { sprint, issue, move, sprintOf } = await seed();
    const done = await sprint("Sprint 1", "COMPLETED");
    const a = await issue();

    const result = await move([a.id], done.id);
    expect(result.results[0]).toMatchObject({ outcome: "failed", reason: "sprint_completed" });
    expect(await sprintOf(a.id)).toBeNull();
  });

  it("refuses to take finished work out of a completed sprint, where velocity counts it", async () => {
    const { sprint, issue, move, sprintOf } = await seed();
    const done = await sprint("Sprint 1", "COMPLETED");
    const next = await sprint("Sprint 2", "PLANNED");
    const a = await issue({ sprintId: done.id, status: "DONE" });

    for (const target of [next.id, null]) {
      const result = await move([a.id], target);
      expect(result.results[0]).toMatchObject({ outcome: "failed", reason: "sprint_completed" });
    }
    expect(await sprintOf(a.id)).toBe(done.id);
  });

  it("carries a parent's subtasks with it and records the move once", async () => {
    const { sprint, issue, move, sprintOf } = await seed();
    const next = await sprint("Sprint 1", "PLANNED");
    const parent = await issue();
    const child = await issue({ parentId: parent.id });

    expect((await move([parent.id], next.id)).updated).toBe(1);
    expect(await sprintOf(parent.id)).toBe(next.id);
    expect(await sprintOf(child.id)).toBe(next.id);

    const audit = await prisma.auditLog.findMany({ where: { action: "ISSUE_SPRINT_CHANGED" } });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      entityType: "Issue",
      entityId: parent.id,
      beforeData: { sprintId: null },
      afterData: { sprintId: next.id },
    });
  });

  it("refuses to move a subtask away from its parent", async () => {
    const { sprint, issue, move, sprintOf } = await seed();
    const next = await sprint("Sprint 1", "PLANNED");
    const parent = await issue();
    const child = await issue({ parentId: parent.id });

    const result = await move([child.id], next.id);
    expect(result.results[0]).toMatchObject({ outcome: "failed", reason: "subtask_sprint" });
    expect(await sprintOf(child.id)).toBeNull();
  });

  it("moves a family selected together without reporting the subtask as a failure, in any order", async () => {
    const { sprint, issue, move, sprintOf } = await seed();
    const next = await sprint("Sprint 1", "PLANNED");
    for (const childFirst of [true, false]) {
      const parent = await issue();
      const child = await issue({ parentId: parent.id });
      const ids = childFirst ? [child.id, parent.id] : [parent.id, child.id];
      expect(await move(ids, next.id)).toMatchObject({ updated: 1, skipped: 1, failed: 0 });
      expect(await sprintOf(child.id)).toBe(next.id);
    }
  });
});
