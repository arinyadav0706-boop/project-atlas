import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import { SprintService } from "@/features/sprints/services/sprint.service";
import { ValidationError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import { ranksBetween } from "@/shared/lib/rank";
import { BacklogService } from "@/features/backlog/services/backlog.service";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Integration — real Postgres. Proves the backlog group-by-epic MOVES (ADR-0026):
// a backlog reorder and a sprint→backlog move can each reassign the parent epic
// in one atomic write, guards hold, and moving INTO a sprint leaves epic intact.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}

async function seed(tag: string) {
  const org = await prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
  const user = await prisma.user.create({ data: { organizationId: org.id, email: `${tag}@x.com`, name: tag } });
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: tag.toUpperCase().slice(0, 6), name: tag, createdBy: user.id },
  });
  await prisma.projectMember.create({ data: { projectId: project.id, userId: user.id, role: "LEAD", createdBy: user.id } });
  const actor: Actor = { userId: user.id, orgRole: "MEMBER", organizationId: org.id };
  return { org, user, project, actor };
}

beforeEach(reset);
afterAll(() => prisma.$disconnect());

describe("Backlog group-by-epic moves (ADR-0026)", () => {
  it("a backlog reorder reassigns the parent epic in one write", async () => {
    const s = await seed("bg1");
    const epic = await IssueService.create(s.actor, s.project.id, { type: "EPIC", title: "E", priority: "MEDIUM" });
    const task = await IssueService.create(s.actor, s.project.id, { type: "TASK", title: "t", priority: "MEDIUM" });
    expect(task.epicId).toBeNull();

    // Drop into the epic's backlog group.
    const moved = await IssueService.reorder(s.actor, task.id, {
      scope: "backlog",
      beforeId: null,
      afterId: null,
      epicId: epic.id,
      expectedVersion: task.version,
    });
    expect(moved.epicId).toBe(epic.id);

    // Drop into "No epic".
    const cleared = await IssueService.reorder(s.actor, task.id, {
      scope: "backlog",
      beforeId: null,
      afterId: null,
      epicId: null,
      expectedVersion: moved.version,
    });
    expect(cleared.epicId).toBeNull();
  });

  it("rejects dropping an Epic into an epic group (no nesting)", async () => {
    const s = await seed("bg2");
    const epicA = await IssueService.create(s.actor, s.project.id, { type: "EPIC", title: "A", priority: "MEDIUM" });
    const epicB = await IssueService.create(s.actor, s.project.id, { type: "EPIC", title: "B", priority: "MEDIUM" });
    await expect(
      IssueService.reorder(s.actor, epicB.id, {
        scope: "backlog",
        beforeId: null,
        afterId: null,
        epicId: epicA.id,
        expectedVersion: epicB.version,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("a sprint→backlog move can reassign the epic; a →sprint move leaves it intact", async () => {
    const s = await seed("bg3");
    const epic = await IssueService.create(s.actor, s.project.id, { type: "EPIC", title: "E", priority: "MEDIUM" });
    const task = await IssueService.create(s.actor, s.project.id, {
      type: "TASK", title: "t", priority: "MEDIUM", epicId: epic.id,
    });
    const sprint = await prisma.sprint.create({
      data: { projectId: s.project.id, name: "S1", status: "PLANNED", createdBy: s.user.id },
      select: { id: true },
    });

    // Into the sprint: epic must stay.
    const inSprint = await SprintService.moveIssue(s.actor, task.id, {
      sprintId: sprint.id,
      beforeId: null,
      afterId: null,
      expectedVersion: task.version,
    });
    expect(inSprint.epicId).toBe(epic.id);
    let row = await prisma.issue.findUnique({ where: { id: task.id } });
    expect(row?.sprintId).toBe(sprint.id);
    expect(row?.epicId).toBe(epic.id);

    // Out to the backlog "No epic" group: sprint cleared AND epic reassigned.
    await SprintService.moveIssue(s.actor, task.id, {
      sprintId: null,
      beforeId: null,
      afterId: null,
      epicId: null,
      expectedVersion: inSprint.version,
    });
    row = await prisma.issue.findUnique({ where: { id: task.id } });
    expect(row?.sprintId).toBeNull();
    expect(row?.epicId).toBeNull();
  });
});

describe("Backlog epic groups come a page at a time (PERF-31)", () => {
  it("pages every group epic in today's order, each one reachable and droppable", async () => {
    const s = await seed("bgp");
    const todo = await statusFor(s.project.id, "TODO");
    const done = await statusFor(s.project.id, "DONE");
    const base = Date.UTC(2026, 0, 1);
    const ranks = ranksBetween(null, null, 134);
    const epics = Array.from({ length: 130 }, (_, i) => ({
      id: `epic-${String(i).padStart(3, "0")}`,
      // Pairs share a createdAt, so the id breaks the tie as it did before.
      createdAt: new Date(base + Math.floor(i / 2) * 60_000),
      closed: i % 9 === 4,
      deleted: i === 7,
    }));
    await prisma.issue.createMany({
      data: epics.map((e, i) => ({
        id: e.id,
        projectId: s.project.id,
        key: `${s.project.key}-${1000 + i}`,
        type: "EPIC" as const,
        title: `Epic ${i + 1}`,
        status: e.closed ? ("DONE" as const) : ("TODO" as const),
        statusId: e.closed ? done : todo,
        priority: "MEDIUM" as const,
        reporterId: s.user.id,
        rank: ranks[i]!,
        createdAt: e.createdAt,
        deletedAt: e.deleted ? new Date() : null,
      })),
    });
    // A done epic with backlog work still heads a group; so does the deleted
    // one, as "Deleted epic".
    const withWork = ["epic-004", "epic-007", "epic-120"];
    await prisma.issue.createMany({
      data: [...withWork, null].map((epicId, i) => ({
        projectId: s.project.id,
        key: `${s.project.key}-T${i}`,
        type: "TASK" as const,
        title: i === 2 ? "late task" : `task ${i}`,
        status: "TODO" as const,
        statusId: todo,
        priority: "HIGH" as const,
        reporterId: s.user.id,
        rank: ranks[130 + i]!,
        epicId,
      })),
    });

    const readAll = async (filter: IssueFilter) => {
      const pages = [await BacklogService.getBacklog(s.actor, s.project.id, filter, {}, { group: "EPIC" })];
      while (pages.at(-1)!.epicCursor) {
        pages.push(
          await BacklogService.getBacklog(s.actor, s.project.id, filter, {}, {
            group: "EPIC",
            epicCursor: pages.at(-1)!.epicCursor!,
          }),
        );
      }
      return pages;
    };

    // Today's rule, over every epic at once.
    const live = epics.filter((e) => !e.deleted);
    const expected = live
      .filter((e) => withWork.includes(e.id) || !e.closed)
      .map((e) => `Epic ${epics.indexOf(e) + 1}`);

    const pages = await readAll({});
    expect(pages).toHaveLength(Math.ceil(expected.length / 50));
    expect(pages[0]!.moreEpics).toBe(expected.length - 50);
    const titles = pages.flatMap((p) => p.groups!.map((g) => g.title));
    expect(titles).toEqual([...expected.slice(0, 50), "Deleted epic", "No epic", ...expected.slice(50)]);
    // Four tasks, and the live epics themselves under No epic.
    expect(pages.map((p) => p.total)).toEqual(pages.map(() => 4 + live.length));

    // Under a filter only epics with matching work head a group.
    const filtered = await readAll({ priority: "HIGH" });
    expect(filtered).toHaveLength(1);
    expect(filtered[0]!.groups!.map((g) => g.title)).toEqual(["Epic 5", "Epic 121", "Deleted epic", "No epic"]);

    // A group past the first page reads its issues like any other, and an
    // issue can still be dropped into it.
    const epic121 = pages.flatMap((p) => p.groups!).find((g) => g.title === "Epic 121")!;
    expect(epic121.items).toBeNull();
    const page = await BacklogService.getBacklog(s.actor, s.project.id, { epicId: epic121.epicId! }, {});
    expect(page.items.map((i) => i.title)).toEqual(["late task"]);
    const loose = await IssueService.create(s.actor, s.project.id, { type: "TASK", title: "loose", priority: "MEDIUM" });
    const moved = await IssueService.reorder(s.actor, loose.id, {
      scope: "backlog",
      beforeId: null,
      afterId: null,
      epicId: epic121.epicId!,
      expectedVersion: loose.version,
    });
    expect(moved.epicId).toBe("epic-120");
  });
});
