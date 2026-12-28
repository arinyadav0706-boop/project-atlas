import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import { IssueActivityService } from "@/features/issues/services/issue-activity.service";
import { CommentService } from "@/features/comments/services/comment.service";
import { WorkLogService } from "@/features/time-tracking/services/work-log.service";
import { TimelineService } from "@/features/timeline/services/timeline.service";
import { NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import type { IssueActivityQuery } from "@/features/issues/validation/issue-activity.schemas";
import { createProjectWithStatuses } from "./helpers/workflow";

// Integration, real Postgres: an issue's Activity tab (04_issues BR-13,
// ADR-0061) and the previous/next arrows (BR-14) against the list they walk.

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
  const project = await createProjectWithStatuses({
    data: {
      organizationId: org.id,
      key: tag.toUpperCase().slice(0, 8),
      name: `P ${tag}`,
      createdBy: lead.id,
    },
  });
  await prisma.projectMember.create({
    data: { projectId: project.id, userId: lead.id, role: "LEAD", createdBy: lead.id },
  });
  const asLead: Actor = { userId: lead.id, orgRole: "MEMBER", organizationId: org.id };
  return { org, project, lead, asLead };
}

const all = (limit = 20): IssueActivityQuery => ({ type: "all", limit });

beforeEach(reset);
afterAll(() => prisma.$disconnect());

describe("Issue activity", () => {
  it("lists creation, edits, a comment and logged time, newest first, by filter", async () => {
    const { project, asLead } = await seed("act1");
    const issue = await IssueService.create(asLead, project.id, {
      type: "TASK",
      title: "Old",
      priority: "MEDIUM",
    });
    await IssueService.update(asLead, issue.id, {
      title: "New",
      priority: "HIGH",
      description: "Long text",
      expectedVersion: issue.version,
    });
    await CommentService.create(asLead, issue.id, { body: "Looks good" });
    await WorkLogService.create(asLead, issue.id, {
      minutes: 60,
      workDate: "2026-12-14",
    });

    const page = await IssueActivityService.list(asLead, issue.id, all());
    expect(page.items.map((i) => i.action)).toEqual([
      "WORKLOG_CREATED",
      "COMMENT_CREATED",
      "ISSUE_FIELDS_CHANGED",
      "ISSUE_CREATED",
    ]);
    const edit = page.items[2]!;
    expect(edit.actor).toMatchObject({ kind: "USER", name: "Lead act1" });
    expect(edit.changes).toEqual(
      expect.arrayContaining([
        { field: "title", from: "Old", to: "New" },
        { field: "priority", from: "MEDIUM", to: "HIGH" },
        // The text is on the issue; the history only says it changed.
        { field: "description", from: null, to: null },
      ]),
    );
    expect(page.items[0]).toMatchObject({ category: "time", minutes: 60 });
    expect(page.items[1]!.commentId).toBeTruthy();

    const comments = await IssueActivityService.list(asLead, issue.id, {
      type: "comments",
      limit: 20,
    });
    expect(comments.items.map((i) => i.action)).toEqual(["COMMENT_CREATED"]);
    const time = await IssueActivityService.list(asLead, issue.id, {
      type: "time",
      limit: 20,
    });
    expect(time.items.map((i) => i.action)).toEqual(["WORKLOG_CREATED"]);
  });

  it("pages with a cursor without repeating or skipping a row", async () => {
    const { project, asLead } = await seed("act2");
    let issue = await IssueService.create(asLead, project.id, {
      type: "TASK",
      title: "t0",
      priority: "MEDIUM",
    });
    for (let i = 1; i <= 4; i++) {
      issue = await IssueService.update(asLead, issue.id, {
        title: `t${i}`,
        expectedVersion: issue.version,
      });
    }
    const first = await IssueActivityService.list(asLead, issue.id, all(2));
    const second = await IssueActivityService.list(asLead, issue.id, {
      ...all(2),
      cursor: first.nextCursor!,
    });
    const third = await IssueActivityService.list(asLead, issue.id, {
      ...all(2),
      cursor: second.nextCursor!,
    });
    const ids = [...first.items, ...second.items, ...third.items].map((i) => i.id);
    expect(new Set(ids).size).toBe(5);
    expect(third.nextCursor).toBeNull();
  });

  it("records a date moved on the timeline", async () => {
    const { project, asLead } = await seed("act3");
    const issue = await IssueService.create(asLead, project.id, {
      type: "TASK",
      title: "Dated",
      priority: "MEDIUM",
    });
    await TimelineService.schedule(asLead, issue.id, {
      startDate: "2026-12-01",
      dueDate: "2026-12-05",
      expectedVersion: issue.version,
    });
    const page = await IssueActivityService.list(asLead, issue.id, all());
    expect(page.items[0]!.changes).toEqual([
      { field: "startDate", from: null, to: "2026-12-01" },
      { field: "dueDate", from: null, to: "2026-12-05" },
    ]);
  });

  it("is invisible to another organization", async () => {
    const { project, asLead } = await seed("act4");
    const other = await seed("act5");
    const issue = await IssueService.create(asLead, project.id, {
      type: "TASK",
      title: "Mine",
      priority: "MEDIUM",
    });
    await expect(
      IssueActivityService.list(other.asLead, issue.id, all()),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("Previous and next (BR-14)", () => {
  async function walk(
    actor: Actor,
    projectId: string,
    firstId: string,
    options: Parameters<typeof IssueService.neighbours>[3],
  ) {
    const seen: string[] = [];
    let id: string | null = firstId;
    while (id && seen.length < 50) {
      seen.push(id);
      const at: Awaited<ReturnType<typeof IssueService.neighbours>> =
        await IssueService.neighbours(actor, projectId, id, options);
      expect(at.position).toBe(seen.length);
      id = at.nextId;
    }
    return seen;
  }

  it("walks a due-date list with blanks and ties in the list's own order", async () => {
    const { project, asLead } = await seed("nb1");
    const dues = ["2026-12-03", null, "2026-12-01", "2026-12-03", null, "2026-12-02"];
    for (const [i, due] of dues.entries()) {
      await IssueService.create(asLead, project.id, {
        type: "TASK",
        title: `n${i}`,
        priority: "MEDIUM",
        ...(due ? { dueDate: due } : {}),
      });
    }
    const options = { filter: {}, sort: "DUE_DATE_ASC" as const, group: "none" as const };
    const list = await IssueService.list(asLead, project.id, {
      sort: "DUE_DATE_ASC",
      take: 50,
    });
    const order = list.items.map((i) => i.id);
    expect(await walk(asLead, project.id, order[0]!, options)).toEqual(order);

    const last = await IssueService.neighbours(
      asLead,
      project.id,
      order.at(-1)!,
      options,
    );
    expect(last).toMatchObject({
      position: 6,
      total: 6,
      nextId: null,
      previousId: order.at(-2),
    });
  });

  it("grouped by status, steps from one status's last row to the next status's first", async () => {
    const { project, asLead } = await seed("nb2");
    const statuses = await prisma.workflowStatus.findMany({
      where: { projectId: project.id, deletedAt: null },
      orderBy: { position: "asc" },
    });
    const made = [];
    for (let i = 0; i < 4; i++) {
      made.push(
        await IssueService.create(asLead, project.id, {
          type: "TASK",
          title: `g${i}`,
          priority: "MEDIUM",
        }),
      );
    }
    // Two in the first status, two in the second.
    await prisma.issue.updateMany({
      where: { id: { in: [made[2]!.id, made[3]!.id] } },
      data: { statusId: statuses[1]!.id, status: statuses[1]!.category },
    });
    const options = { filter: {}, sort: "KEY_ASC" as const, group: "status" as const };
    const order = await walk(asLead, project.id, made[0]!.id, options);
    expect(order).toEqual(made.map((m) => m.id));
  });

  // FILT-11: the arrows follow the groups in the order the page draws them.
  async function shownOrder(actor: Actor, projectId: string, by: "assignee" | "priority", sort: "KEY_ASC") {
    const grouped = await IssueService.listGroupedBy(actor, projectId, { by, sort, take: 50 });
    return grouped.groups.flatMap((g) => g.items.map((i) => i.id));
  }

  it("grouped by priority, walks most urgent first, group by group", async () => {
    const { project, asLead } = await seed("nb4");
    for (const [i, priority] of (["LOW", "HIGHEST", "MEDIUM", "HIGHEST", "LOW", "HIGH"] as const).entries()) {
      await IssueService.create(asLead, project.id, { type: "TASK", title: `p${i}`, priority });
    }
    const order = await shownOrder(asLead, project.id, "priority", "KEY_ASC");
    expect(order).toHaveLength(6);
    const options = { filter: {}, sort: "KEY_ASC" as const, group: "priority" as const };
    expect(await walk(asLead, project.id, order[0]!, options)).toEqual(order);
    const last = await IssueService.neighbours(asLead, project.id, order.at(-1)!, options);
    expect(last).toMatchObject({ position: 6, total: 6, nextId: null, previousId: order.at(-2) });
    // Not the flat key order: the first created (LOW) is not first.
    const flat = (await IssueService.list(asLead, project.id, { sort: "KEY_ASC", take: 50 })).items.map((i) => i.id);
    expect(order).not.toEqual(flat);
  });

  it("grouped by assignee, walks the most-loaded person first and Unassigned last", async () => {
    const { org, project, lead, asLead } = await seed("nb5");
    const other = await prisma.user.create({ data: { organizationId: org.id, email: "nb5-o@x.com", name: "Other" } });
    await prisma.projectMember.create({ data: { projectId: project.id, userId: other.id, role: "MEMBER", createdBy: lead.id } });
    // Created unassigned first, then the lead once, then Other twice: by load
    // the page draws Other, the lead, then Unassigned.
    const plan = [null, lead.id, other.id, null, other.id];
    for (const [i, assigneeId] of plan.entries()) {
      await IssueService.create(asLead, project.id, {
        type: "TASK",
        title: `a${i}`,
        priority: "MEDIUM",
        ...(assigneeId ? { assigneeId } : {}),
      });
    }
    const grouped = await IssueService.listGroupedBy(asLead, project.id, { by: "assignee", sort: "KEY_ASC", take: 50 });
    expect(grouped.groups.map((g) => g.key)).toEqual([other.id, lead.id, null]);
    const order = await shownOrder(asLead, project.id, "assignee", "KEY_ASC");
    const options = { filter: {}, sort: "KEY_ASC" as const, group: "assignee" as const };
    expect(await walk(asLead, project.id, order[0]!, options)).toEqual(order);
    // Narrowed to one status and filtered, it still walks exactly what is drawn.
    const filtered = { filter: { openOnly: true as const }, sort: "KEY_ASC" as const, group: "assignee" as const };
    expect(await walk(asLead, project.id, order[0]!, filtered)).toEqual(order);
  });

  it("a filtered-out issue gets no arrows rather than wrong ones", async () => {
    const { project, asLead } = await seed("nb3");
    await IssueService.create(asLead, project.id, {
      type: "BUG",
      title: "bug",
      priority: "MEDIUM",
    });
    const task = await IssueService.create(asLead, project.id, {
      type: "TASK",
      title: "task",
      priority: "MEDIUM",
    });
    const at = await IssueService.neighbours(asLead, project.id, task.id, {
      filter: { type: "BUG" },
      sort: "KEY_ASC",
      group: "none",
    });
    expect(at).toEqual({ position: null, total: 1, previousId: null, nextId: null });
  });
});
