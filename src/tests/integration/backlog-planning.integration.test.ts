import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import { SprintService } from "@/features/sprints/services/sprint.service";
import { BacklogService } from "@/features/backlog/services/backlog.service";
import { NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Integration — real Postgres. The Stitch 08/09 planning reads (ADR-0065):
// server epic groups with true counts (06_backlog BR-11), filtered + paged
// sprint sections and the sprint issues read (07_sprint BR-13), and the
// progress the start/complete dialogs show (BR-7, BR-14, BR-15).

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

async function task(actor: Actor, projectId: string, title: string, extra: { epicId?: string; priority?: "HIGH" | "MEDIUM" } = {}) {
  return IssueService.create(actor, projectId, { type: "TASK", title, priority: extra.priority ?? "MEDIUM", epicId: extra.epicId });
}

async function setCategory(projectId: string, issueId: string, category: "IN_REVIEW" | "DONE") {
  await prisma.issue.update({
    where: { id: issueId },
    data: { status: category, statusId: await statusFor(projectId, category) },
  });
}

beforeEach(reset);
afterAll(() => prisma.$disconnect());

describe("Backlog epic groups (06_backlog BR-11)", () => {
  it("returns one group per epic plus No epic, with true counts and first pages", async () => {
    const s = await seed("pg1");
    const epic = await IssueService.create(s.actor, s.project.id, { type: "EPIC", title: "Checkout", priority: "MEDIUM" });
    const a = await task(s.actor, s.project.id, "a", { epicId: epic.id });
    const b = await task(s.actor, s.project.id, "b", { epicId: epic.id, priority: "HIGH" });
    const loose = await task(s.actor, s.project.id, "loose");

    const page = await BacklogService.getBacklog(s.actor, s.project.id, {}, { take: 25 }, { group: "EPIC" });
    expect(page.items).toEqual([]);
    const groups = page.groups!;
    expect(groups.map((g) => g.epicId)).toEqual([epic.id, null]);
    expect(groups[0]!.count).toBe(2);
    expect(groups[0]!.items!.map((x) => x.id).sort()).toEqual([a.id, b.id].sort());
    // The epic itself has no epic, so it sits under No epic with the orphan.
    expect(groups[1]!.count).toBe(2);
    expect(groups[1]!.items!.map((x) => x.id)).toContain(loose.id);
    expect(page.total).toBe(4);

    // Filtered: counts narrow, and an emptied No epic group is hidden.
    const high = await BacklogService.getBacklog(s.actor, s.project.id, { priority: "HIGH" }, { take: 25 }, { group: "EPIC" });
    expect(high.groups!.map((g) => [g.epicId, g.count])).toEqual([[epic.id, 1]]);
    expect(high.groups![0]!.items!.map((x) => x.id)).toEqual([b.id]);
  });

  it("noEpic pages only issues without an epic, and epicId wins over it", async () => {
    const s = await seed("pg2");
    const epic = await IssueService.create(s.actor, s.project.id, { type: "EPIC", title: "E", priority: "MEDIUM" });
    const inEpic = await task(s.actor, s.project.id, "in", { epicId: epic.id });
    const loose = await task(s.actor, s.project.id, "loose");

    const none = await BacklogService.getBacklog(s.actor, s.project.id, { noEpic: true });
    expect(none.items.map((x) => x.id).sort()).toEqual([epic.id, loose.id].sort());

    const named = await BacklogService.getBacklog(s.actor, s.project.id, { epicId: epic.id, noEpic: true });
    expect(named.items.map((x) => x.id)).toEqual([inEpic.id]);
  });
});

describe("Sprint sections and issues (07_sprint BR-13)", () => {
  it("pages a sprint under the filter with a filtered total", async () => {
    const s = await seed("pg3");
    const sprint = await SprintService.create(s.actor, s.project.id, { name: "S" });
    const made = [];
    for (const [i, priority] of (["HIGH", "MEDIUM", "HIGH", "HIGH"] as const).entries()) {
      made.push(await task(s.actor, s.project.id, `t${i}`, { priority }));
    }
    await prisma.issue.updateMany({ where: { id: { in: made.map((m) => m.id) } }, data: { sprintId: sprint.id } });

    const panel = await SprintService.getPanel(s.actor, s.project.id, { priority: "HIGH" }, 2);
    const section = panel.sprints.find((x) => x.sprint.id === sprint.id)!;
    expect(section.total).toBe(3);
    expect(section.items).toHaveLength(2);
    expect(section.nextCursor).not.toBeNull();
    // The sprint's own progress ignores the page filter.
    expect(section.sprint.progress.totalIssues).toBe(4);
    // backlogIssues is the unfiltered backlog size (nothing left there).
    expect(panel.backlogIssues).toBe(0);

    const next = await SprintService.listIssues(s.actor, sprint.id, { priority: "HIGH" }, { cursor: section.nextCursor!, take: 2 });
    expect(next.items).toHaveLength(1);
    expect(next.nextCursor).toBeNull();
    expect(next.total).toBe(3);
    const seen = [...section.items, ...next.items].map((x) => x.id);
    expect(new Set(seen).size).toBe(3);
  });

  it("openOnly lists the complete dialog's open issues", async () => {
    const s = await seed("pg4");
    const sprint = await SprintService.create(s.actor, s.project.id, { name: "S" });
    const [open, done] = [await task(s.actor, s.project.id, "open"), await task(s.actor, s.project.id, "done")];
    await prisma.issue.updateMany({ where: { id: { in: [open.id, done.id] } }, data: { sprintId: sprint.id } });
    await setCategory(s.project.id, done.id, "DONE");

    const page = await SprintService.listIssues(s.actor, sprint.id, { openOnly: true });
    expect(page.items.map((x) => x.id)).toEqual([open.id]);
    expect(page.total).toBe(1);
  });

  it("does not read another organization's sprint", async () => {
    const s = await seed("pg5");
    const other = await seed("pg6");
    const sprint = await SprintService.create(s.actor, s.project.id, { name: "S" });
    await expect(SprintService.listIssues(other.actor, sprint.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("Sprint progress for the dialogs (07_sprint BR-7)", () => {
  it("counts by status category and open unassigned issues", async () => {
    const s = await seed("pg7");
    const sprint = await SprintService.create(s.actor, s.project.id, { name: "S" });
    const [a, b, c] = [
      await task(s.actor, s.project.id, "a"),
      await task(s.actor, s.project.id, "b"),
      await task(s.actor, s.project.id, "c"),
    ];
    await prisma.issue.updateMany({ where: { id: { in: [a.id, b.id, c.id] } }, data: { sprintId: sprint.id } });
    await setCategory(s.project.id, b.id, "IN_REVIEW");
    await setCategory(s.project.id, c.id, "DONE");
    await prisma.issue.update({ where: { id: a.id }, data: { assigneeId: s.user.id } });

    const panel = await SprintService.getPanel(s.actor, s.project.id);
    const { progress } = panel.sprints.find((x) => x.sprint.id === sprint.id)!.sprint;
    expect(progress.byCategory).toEqual({ TODO: 1, IN_PROGRESS: 0, IN_REVIEW: 1, DONE: 1 });
    // b is open and unassigned; c is unassigned but done; a is assigned.
    expect(progress.unassignedOpen).toBe(1);
  });
});
