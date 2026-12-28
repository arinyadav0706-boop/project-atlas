import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { issueFilterWhere } from "@/features/issues/repositories/issue-filter.repository";
import { BacklogService } from "@/features/backlog/services/backlog.service";
import { BoardService } from "@/features/board/services/board.service";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import { SprintService } from "@/features/sprints/services/sprint.service";
import { TimelineService } from "@/features/timeline/services/timeline.service";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Real Postgres. Unit tests pin what the filter asks for; these pin which rows
// come back, and that the four places that show an issue card show the same one.

// A Wednesday, as the service resolves it (ADR-0095). The week runs Monday 14
// to Sunday 20 December 2026.
const TODAY = "2026-12-16";

beforeEach(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
});
afterAll(() => prisma.$disconnect());

async function seed() {
  const org = await prisma.organization.create({
    data: { name: "Filters", domain: "filters.example.com" },
  });
  const lead = await prisma.user.create({
    data: { organizationId: org.id, email: "lead@filters.example.com", name: "Lead" },
  });
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: "LOG", name: "Logistics" },
  });
  await prisma.projectMember.create({
    data: { projectId: project.id, userId: lead.id, role: "LEAD" },
  });

  let n = 0;
  const issue = async (data: {
    title?: string;
    due?: string;
    status?: "TODO" | "DONE";
    type?: "EPIC" | "TASK" | "SUBTASK";
    assigneeId?: string;
    epicId?: string;
    parentId?: string;
    sprintId?: string;
    deletedAt?: Date;
  }) => {
    n += 1;
    const { due, status = "TODO", type = "TASK", title = `Issue ${n}`, ...rest } = data;
    return prisma.issue.create({
      data: {
        ...rest,
        title,
        type,
        status,
        projectId: project.id,
        key: `LOG-${n}`,
        statusId: await statusFor(project.id, status),
        dueDate: due ? new Date(due) : null,
        priority: "MEDIUM",
        reporterId: lead.id,
        rank: `r${String(n).padStart(4, "0")}`,
      },
    });
  };
  const actor: Actor = { userId: lead.id, orgRole: "MEMBER", organizationId: org.id };
  const titles = async (filter: IssueFilter) =>
    (
      await prisma.issue.findMany({
        where: issueFilterWhere({ projectIds: [project.id] }, { today: TODAY, ...filter }),
        select: { title: true },
        orderBy: { rank: "asc" },
      })
    ).map((row) => row.title);
  return { project, lead, actor, issue, titles };
}

describe("IssueFilter, the new questions", () => {
  it("answers overdue, this week, a range and no date", async () => {
    const s = await seed();
    await s.issue({ title: "last week, open", due: "2026-12-10" });
    await s.issue({ title: "last week, done", due: "2026-12-10", status: "DONE" });
    await s.issue({ title: "monday, done", due: "2026-12-14", status: "DONE" });
    await s.issue({ title: "today", due: "2026-12-16" });
    // Saved with a time of day, as an API client may.
    await s.issue({ title: "sunday evening", due: "2026-12-20T18:00:00.000Z" });
    await s.issue({ title: "next monday", due: "2026-12-21" });
    await s.issue({ title: "undated" });

    expect(await s.titles({ due: "OVERDUE" })).toEqual(["last week, open"]);
    expect(await s.titles({ due: "THIS_WEEK" })).toEqual([
      "monday, done",
      "today",
      "sunday evening",
    ]);
    expect(await s.titles({ due: "THIS_WEEK", openOnly: true })).not.toContain("monday, done");
    expect(await s.titles({ dueFrom: "2026-12-16", dueTo: "2026-12-20" })).toEqual([
      "today",
      "sunday evening",
    ]);
    expect(await s.titles({ dueFrom: "2026-12-21" })).toEqual(["next monday"]);
    expect(await s.titles({ due: "NONE" })).toEqual(["undated"]);
  });

  it("answers unassigned, one issue's subtasks, and a key or number", async () => {
    const s = await seed();
    const parent = await s.issue({ title: "parent", assigneeId: s.lead.id });
    await s.issue({ title: "child", type: "SUBTASK", parentId: parent.id });
    for (let i = 3; i <= 12; i++) await s.issue({ title: `filler ${i}`, assigneeId: s.lead.id });
    await s.issue({ title: "error log is empty", assigneeId: s.lead.id });

    expect(await s.titles({ unassigned: true })).toEqual(["child"]);
    expect(await s.titles({ parentId: parent.id })).toEqual(["child"]);
    // LOG-1 also starts LOG-10 to LOG-13: the list narrows as the number is typed.
    expect(await s.titles({ search: "log-1" })).toHaveLength(5);
    expect(await s.titles({ search: "2" })).toEqual(["child", "filler 12"]);
    // LOG is the project's key, and still an ordinary word.
    expect(await s.titles({ search: "log" })).toEqual(["error log is empty"]);
  });

  it("searches titles for %, _ and \\ literally (SEC-7)", async () => {
    const s = await seed();
    await s.issue({ title: "Discount 100% off" });
    await s.issue({ title: "snake_case name" });
    await s.issue({ title: "snakeXcase name" });
    await s.issue({ title: "path C:\\temp" });

    expect(await s.titles({ search: "%" })).toEqual(["Discount 100% off"]);
    expect(await s.titles({ search: "e_c" })).toEqual(["snake_case name"]);
    expect(await s.titles({ search: "\\" })).toEqual(["path C:\\temp"]);
  });

  it("answers reported by and mentioned, as Home's tabs count them (BR-14b)", async () => {
    const s = await seed();
    const other = await prisma.user.create({
      data: { organizationId: s.project.organizationId, email: "other@filters.example.com", name: "Other" },
    });
    const mine = await s.issue({ title: "reported by lead" });
    const theirs = await prisma.issue.update({ where: { id: (await s.issue({ title: "reported by other" })).id }, data: { reporterId: other.id } });
    const comment = (issueId: string, deletedAt: Date | null = null) =>
      prisma.comment.create({ data: { issueId, authorId: other.id, body: "@Lead look", deletedAt } });
    // A live mention, a mention on a deleted comment, and a deleted mention.
    const live = await comment(theirs.id);
    await prisma.commentMention.create({ data: { commentId: live.id, userId: s.lead.id } });
    const gone = await comment(mine.id, new Date());
    await prisma.commentMention.create({ data: { commentId: gone.id, userId: s.lead.id } });
    const withdrawn = await comment(mine.id);
    await prisma.commentMention.create({ data: { commentId: withdrawn.id, userId: s.lead.id, deletedAt: new Date() } });

    expect(await s.titles({ reporterId: s.lead.id })).toEqual(["reported by lead"]);
    expect(await s.titles({ reporterId: other.id })).toEqual(["reported by other"]);
    expect(await s.titles({ mentionedUserId: s.lead.id })).toEqual(["reported by other"]);
    expect(await s.titles({ mentionedUserId: other.id })).toEqual([]);
  });

  it("never lets a filter reach another project", async () => {
    const s = await seed();
    await s.issue({ title: "mine" });
    const outsider: Actor = { ...s.actor, userId: "someone-else" };
    for (const filter of [{ search: "LOG-1" }, { due: "NONE" }, { unassigned: true }] as const) {
      expect((await SavedViewService.queryIssues(s.actor, filter)).totalCount).toBe(1);
      expect((await SavedViewService.queryIssues(outsider, filter)).totalCount).toBe(0);
    }
  });

  it("stores the word, not the dates behind it", async () => {
    const s = await seed();
    const view = await SavedViewService.create(s.actor, {
      name: "Due this week",
      filter: { due: "THIS_WEEK" },
      sort: "DUE_DATE_ASC",
      visibility: "PRIVATE",
    });
    const row = await prisma.savedView.findUniqueOrThrow({ where: { id: view.id } });
    expect(row.filter).toEqual({ due: "THIS_WEEK" });
  });
});

describe("Timeline", () => {
  it("leaves epics out when only subtasks were asked for", async () => {
    const s = await seed();
    const epic = await s.issue({ title: "Billing", type: "EPIC" });
    const child = await s.issue({ due: "2026-12-16", epicId: epic.id });
    await s.issue({ title: "sub", type: "SUBTASK", parentId: child.id, due: "2026-12-15" });

    const bars = async (filter: IssueFilter) =>
      (await TimelineService.get(s.actor, s.project.id, filter)).rows.map((row) => row.title);
    expect(await bars({ subtask: "only" })).toEqual(["sub"]);
    expect(await bars({})).toContain("Billing");
  });
});

describe("one issue card everywhere (04_issues BR-9)", () => {
  it("shows the same fields on the board, in the backlog and in a sprint", async () => {
    const s = await seed();
    const epic = await s.issue({ title: "Billing", type: "EPIC" });
    const sprint = await SprintService.create(s.actor, s.project.id, { name: "Sprint 1" });
    const label = await prisma.label.create({
      data: { organizationId: s.actor.organizationId, name: "backend", color: "#2563eb" },
    });
    const make = async (sprintId?: string) => {
      const row = await s.issue({ due: "2020-01-01", epicId: epic.id, sprintId });
      await prisma.issueLabel.create({ data: { issueId: row.id, labelId: label.id } });
      await s.issue({ type: "SUBTASK", parentId: row.id, sprintId, status: "DONE" });
      await s.issue({ type: "SUBTASK", parentId: row.id, sprintId });
      await s.issue({ type: "SUBTASK", parentId: row.id, sprintId, deletedAt: new Date() });
      return row.id;
    };
    const inBacklog = await make();
    const inSprint = await make(sprint.id);

    const expected = {
      dueDate: "2020-01-01T00:00:00.000Z",
      dueOverdue: true,
      epicKey: epic.key,
      epicTitle: "Billing",
      subtaskProgress: { done: 1, total: 2 },
      workflowStatus: { name: "To Do", category: "TODO" },
      labels: [{ name: "backend" }],
    };
    const backlog = await BacklogService.getBacklog(s.actor, s.project.id);
    expect(backlog.items.find((i) => i.id === inBacklog)).toMatchObject(expected);

    const panel = await SprintService.getPanel(s.actor, s.project.id);
    expect(panel.sprints[0]!.items).toHaveLength(1);
    expect(panel.sprints[0]!.items[0]).toMatchObject({ id: inSprint, ...expected });

    const board = await BoardService.getBoard(s.actor, s.project.id, {});
    const cards = board.columns.flatMap((c) => c.items);
    expect(cards.find((i) => i.id === inBacklog)).toMatchObject(expected);
    expect(cards.find((i) => i.id === inSprint)).toMatchObject(expected);
  });
});
