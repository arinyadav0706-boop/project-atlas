import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import { BoardService } from "@/features/board/services/board.service";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses } from "./helpers/workflow";

// Integration — real Postgres. The board's sort and swimlanes (ADR-0064,
// 05_board BR-10, BR-11): what a mock can't prove is that the grouped counts,
// the lane conditions and the keyset paging agree with each other.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}

async function seed(tag: string) {
  const org = await prisma.organization.create({
    data: { name: `Org ${tag}`, domain: `${tag}.example.com` },
  });
  const user = (name: string) =>
    prisma.user.create({
      data: { organizationId: org.id, email: `${tag}-${name}@example.com`, name },
    });
  const lead = await user("Lead");
  const amy = await user("Amy");
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: tag.toUpperCase(), name: `Project ${tag}`, createdBy: lead.id },
  });
  await prisma.projectMember.createMany({
    data: [
      { projectId: project.id, userId: lead.id, role: "LEAD", createdBy: lead.id },
      { projectId: project.id, userId: amy.id, role: "MEMBER", createdBy: lead.id },
    ],
  });
  const actor: Actor = { userId: lead.id, orgRole: "MEMBER", organizationId: org.id };
  return { project, lead, amy, actor };
}

const titles = (items: { title: string }[]) => items.map((i) => i.title);

beforeEach(reset);
afterAll(() => prisma.$disconnect());

describe("board swimlanes", () => {
  it("puts a subtask in its parent's epic lane, and counts it there", async () => {
    const { project, actor } = await seed("lanes1");
    const epic = await IssueService.create(actor, project.id, { type: "EPIC", title: "Billing", priority: "MEDIUM" });
    const story = await IssueService.create(actor, project.id, {
      type: "STORY",
      title: "Invoices",
      priority: "MEDIUM",
      epicId: epic.id,
    });
    await IssueService.createSubtask(actor, story.id, { title: "Invoice PDF", priority: "MEDIUM" });
    await IssueService.create(actor, project.id, { type: "TASK", title: "Loose", priority: "MEDIUM" });

    const board = await BoardService.getBoard(actor, project.id, {}, { sort: "RANK", group: "EPIC" });
    const billing = board.lanes!.find((l) => l.key === epic.id)!;
    const none = board.lanes!.find((l) => l.key === "none")!;

    expect(billing).toMatchObject({ label: "Billing", issueKey: epic.key, count: 2 });
    expect(billing.columns!.flatMap((c) => titles(c.items)).sort()).toEqual(["Invoice PDF", "Invoices"]);
    // The epic itself and the loose task have no epic.
    expect(none.count).toBe(2);
    expect(none.columns!.flatMap((c) => titles(c.items)).sort()).toEqual(["Billing", "Loose"]);
    expect(board.lanes!.at(-1)!.key).toBe("none");
  });

  it("splits assignee lanes the way the counts say, and pages a lane's column", async () => {
    const { project, amy, actor } = await seed("lanes2");
    for (let i = 0; i < 23; i++) {
      await IssueService.create(actor, project.id, {
        type: "TASK",
        title: `Amy ${String(i).padStart(2, "0")}`,
        priority: "MEDIUM",
        assigneeId: amy.id,
      });
    }
    await IssueService.create(actor, project.id, { type: "TASK", title: "Nobody's", priority: "MEDIUM" });

    const board = await BoardService.getBoard(actor, project.id, {}, { sort: "RANK", group: "ASSIGNEE" });
    expect(board.lanes!.map((l) => [l.label, l.count])).toEqual([
      ["Amy", 23],
      ["Unassigned", 1],
    ]);
    const todo = board.lanes![0]!.columns!.find((c) => c.status.category === "TODO")!;
    expect(todo.items).toHaveLength(20);
    expect(todo.count).toBe(23);

    const next = await BoardService.getColumnPage(actor, project.id, todo.status.id, {}, todo.nextCursor!, 20, {
      sort: "RANK",
      lane: { group: "ASSIGNEE", key: amy.id },
    });
    expect(next.items).toHaveLength(3);
    expect(next.nextCursor).toBeNull();
    expect([...titles(todo.items), ...titles(next.items)]).toEqual(
      Array.from({ length: 23 }, (_, i) => `Amy ${String(i).padStart(2, "0")}`),
    );
  });
});

describe("board sort", () => {
  it("reads due soonest with undated cards last, and pages without a gap or repeat", async () => {
    const { project, actor } = await seed("sort1");
    const day = (d: number) => new Date(Date.UTC(2027, 0, d)).toISOString();
    await IssueService.create(actor, project.id, { type: "TASK", title: "No date", priority: "MEDIUM" });
    await IssueService.create(actor, project.id, { type: "TASK", title: "Jan 9", priority: "MEDIUM", dueDate: day(9) });
    await IssueService.create(actor, project.id, { type: "TASK", title: "Jan 2", priority: "MEDIUM", dueDate: day(2) });
    await IssueService.create(actor, project.id, { type: "TASK", title: "Jan 5", priority: "MEDIUM", dueDate: day(5) });

    const board = await BoardService.getBoard(actor, project.id, {}, { sort: "DUE_DATE_ASC", group: "NONE" });
    const todo = board.columns.find((c) => c.status.category === "TODO")!;
    expect(titles(todo.items)).toEqual(["Jan 2", "Jan 5", "Jan 9", "No date"]);

    const first = await BoardService.getColumnPage(actor, project.id, todo.status.id, {}, undefined, 2, {
      sort: "DUE_DATE_ASC",
    });
    const rest = await BoardService.getColumnPage(actor, project.id, todo.status.id, {}, first.nextCursor!, 2, {
      sort: "DUE_DATE_ASC",
    });
    expect([...titles(first.items), ...titles(rest.items)]).toEqual(["Jan 2", "Jan 5", "Jan 9", "No date"]);
  });

  it("reads highest priority first", async () => {
    const { project, actor } = await seed("sort2");
    for (const priority of ["LOW", "HIGHEST", "MEDIUM"] as const) {
      await IssueService.create(actor, project.id, { type: "TASK", title: priority, priority });
    }
    const board = await BoardService.getBoard(actor, project.id, {}, { sort: "PRIORITY_DESC", group: "NONE" });
    const todo = board.columns.find((c) => c.status.category === "TODO")!;
    expect(titles(todo.items)).toEqual(["HIGHEST", "MEDIUM", "LOW"]);
  });
});
