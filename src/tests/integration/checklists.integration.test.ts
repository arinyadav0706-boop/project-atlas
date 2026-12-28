import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import { IssueActivityService } from "@/features/issues/services/issue-activity.service";
import { IssueDrawerService } from "@/features/issues/services/issue-drawer.service";
import { BoardService } from "@/features/board/services/board.service";
import { ChecklistService } from "@/features/checklists/services/checklist.service";
import {
  MAX_CHECKLIST_ITEMS,
  createChecklistItemsSchema,
} from "@/features/checklists/validation/checklist.schemas";
import { POST as addRoute } from "@/app/api/issues/[issueId]/checklist/route";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses } from "./helpers/workflow";

// The route tests call the real handler; only the session lookup is stubbed.
const session = vi.hoisted(() => ({ actor: null as Actor | null }));
vi.mock("@/features/authentication/services/actor.service", () => {
  const current = async () => {
    if (!session.actor) throw new Error("no session");
    return session.actor;
  };
  return { requireActor: current, requireMutationActor: current };
});

// Integration — real Postgres. Checklists end to end (41_checklists.md,
// ADR-0094): RBAC, the cap, ordering, Undo, conversion to a subtask, archived
// read-only, the card's progress and the Activity lines.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}

async function seed(tag: string) {
  const org = await prisma.organization.create({
    data: { name: tag, domain: `${tag}.example.com` },
  });
  const person = async (name: string, role: "LEAD" | "MEMBER" | "VIEWER" | null) => {
    const user = await prisma.user.create({
      data: { organizationId: org.id, email: `${name}-${tag}@x.com`, name },
    });
    return { user, role };
  };
  const lead = await person("lead", "LEAD");
  const member = await person("member", "MEMBER");
  const viewer = await person("viewer", "VIEWER");
  const outsider = await person("outsider", null);
  const admin = await person("admin", null);
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: tag.toUpperCase().slice(0, 6), name: tag, createdBy: lead.user.id },
  });
  for (const p of [lead, member, viewer]) {
    await prisma.projectMember.create({
      data: { projectId: project.id, userId: p.user.id, role: p.role!, createdBy: lead.user.id },
    });
  }
  const as = (id: string, orgRole: "MEMBER" | "ADMIN" = "MEMBER"): Actor => ({
    userId: id,
    orgRole,
    organizationId: org.id,
  });
  return {
    org,
    project,
    lead: as(lead.user.id),
    member: as(member.user.id),
    viewer: as(viewer.user.id),
    outsider: as(outsider.user.id),
    admin: as(admin.user.id, "ADMIN"),
  };
}

async function task(actor: Actor, projectId: string, type: "TASK" | "EPIC" | "STORY" = "TASK") {
  return IssueService.create(actor, projectId, { type, title: `A ${type}`, priority: "MEDIUM" });
}

const texts = (c: { items: { text: string }[] }) => c.items.map((i) => i.text);

beforeEach(reset);
afterAll(() => prisma.$disconnect());

describe("Checklists (41_checklists)", () => {
  it("adds in order, ticks with who and when, and shows 1/3 on the board card", async () => {
    const s = await seed("ck1");
    const issue = await task(s.member, s.project.id);
    await ChecklistService.add(s.member, issue.id, { text: "Write tests" });
    await ChecklistService.add(s.member, issue.id, { text: "Update runbook" });
    const list = await ChecklistService.add(s.member, issue.id, { text: "Ping security" });
    expect(texts(list)).toEqual(["Write tests", "Update runbook", "Ping security"]);
    expect(list.items.map((i) => i.position)).toEqual([0, 1, 2]);

    const ticked = await ChecklistService.update(s.member, list.items[0]!.id, { done: true });
    expect(ticked.items[0]).toMatchObject({ done: true, doneBy: { name: "member" } });
    expect(ticked.items[0]!.doneAt).not.toBeNull();
    expect(ticked.progress).toEqual({ done: 1, total: 3 });

    const board = await BoardService.getBoard(s.member, s.project.id, {});
    const card = board.columns.flatMap((c) => c.items).find((i) => i.id === issue.id);
    expect(card?.checklistProgress).toEqual({ done: 1, total: 3 });

    const unticked = await ChecklistService.update(s.member, list.items[0]!.id, { done: false });
    expect(unticked.items[0]).toMatchObject({ done: false, doneBy: null, doneAt: null });
  });

  it("gives a card with no checklist no progress", async () => {
    const s = await seed("ck2");
    const issue = await task(s.member, s.project.id);
    const board = await BoardService.getBoard(s.member, s.project.id, {});
    const card = board.columns.flatMap((c) => c.items).find((i) => i.id === issue.id);
    expect(card?.checklistProgress).toBeUndefined();
  });

  it("enforces issue-edit RBAC server-side (BR-5)", async () => {
    const s = await seed("ck3");
    const issue = await task(s.member, s.project.id);
    const { items } = await ChecklistService.add(s.member, issue.id, { text: "Step" });
    const id = items[0]!.id;

    // A VIEWER reads it, read-only, and every write is refused.
    const seen = await ChecklistService.get(s.viewer, issue.id);
    expect(seen).toMatchObject({ canEdit: false, progress: { done: 0, total: 1 } });
    await expect(ChecklistService.add(s.viewer, issue.id, { text: "x" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(ChecklistService.update(s.viewer, id, { done: true })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(ChecklistService.move(s.viewer, id, { toIndex: 0 })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(ChecklistService.remove(s.viewer, id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(ChecklistService.convert(s.viewer, id)).rejects.toBeInstanceOf(ForbiddenError);

    // Not a member: no role, no writes. An org admin acts as LEAD (ADR-0024).
    await expect(ChecklistService.add(s.outsider, issue.id, { text: "x" })).rejects.toBeInstanceOf(ForbiddenError);
    await ChecklistService.update(s.admin, id, { done: true });

    // Another organisation can't even tell it exists (F-1).
    const other = await seed("ck3b");
    await expect(ChecklistService.get(other.lead, issue.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(ChecklistService.update(other.lead, id, { done: false })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("makes an archived project read-only (BR-5)", async () => {
    const s = await seed("ck4");
    const issue = await task(s.member, s.project.id);
    const { items } = await ChecklistService.add(s.member, issue.id, { text: "Step" });
    await prisma.project.update({ where: { id: s.project.id }, data: { status: "ARCHIVED" } });

    expect(await ChecklistService.get(s.lead, issue.id)).toMatchObject({ canEdit: false, canConvert: false });
    await expect(ChecklistService.add(s.lead, issue.id, { text: "x" })).rejects.toBeInstanceOf(ConflictError);
    await expect(ChecklistService.update(s.lead, items[0]!.id, { done: true })).rejects.toBeInstanceOf(ConflictError);
    await expect(ChecklistService.remove(s.lead, items[0]!.id)).rejects.toBeInstanceOf(ConflictError);
  });

  it("caps an issue at 100 live items, for adds and restores alike (BR-3)", async () => {
    const s = await seed("ck5");
    const issue = await task(s.member, s.project.id);
    await prisma.issueChecklistItem.createMany({
      data: Array.from({ length: MAX_CHECKLIST_ITEMS }, (_, i) => ({
        issueId: issue.id,
        text: `Item ${i}`,
        position: i,
      })),
    });
    await expect(ChecklistService.add(s.member, issue.id, { text: "101st" })).rejects.toBeInstanceOf(ConflictError);

    const first = (await ChecklistService.get(s.member, issue.id)).items[0]!;
    await ChecklistService.remove(s.member, first.id);
    await ChecklistService.add(s.member, issue.id, { text: "Takes its slot" });
    await expect(ChecklistService.restore(s.member, first.id)).rejects.toBeInstanceOf(ConflictError);
  });

  it("holds the cap under concurrent adds (the issue row lock)", async () => {
    const s = await seed("ck6");
    const issue = await task(s.member, s.project.id);
    await prisma.issueChecklistItem.createMany({
      data: Array.from({ length: MAX_CHECKLIST_ITEMS - 1 }, (_, i) => ({
        issueId: issue.id,
        text: `Item ${i}`,
        position: i,
      })),
    });
    const results = await Promise.allSettled([
      ChecklistService.add(s.member, issue.id, { text: "A" }),
      ChecklistService.add(s.member, issue.id, { text: "B" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.issueChecklistItem.count({ where: { issueId: issue.id, deletedAt: null } })).toBe(
      MAX_CHECKLIST_ITEMS,
    );
  });

  it("moves to an index, keeps positions dense, and Undo restores the old place (BR-7, BR-8)", async () => {
    const s = await seed("ck7");
    const issue = await task(s.member, s.project.id);
    for (const text of ["A", "B", "C", "D"]) await ChecklistService.add(s.member, issue.id, { text });
    const { items } = await ChecklistService.get(s.member, issue.id);
    const byText = (t: string) => items.find((i) => i.text === t)!.id;

    let list = await ChecklistService.move(s.member, byText("D"), { toIndex: 0 });
    expect(texts(list)).toEqual(["D", "A", "B", "C"]);
    expect(list.items.map((i) => i.position)).toEqual([0, 1, 2, 3]);
    // Past the end means last.
    list = await ChecklistService.move(s.member, byText("D"), { toIndex: 99 });
    expect(texts(list)).toEqual(["A", "B", "C", "D"]);

    list = await ChecklistService.remove(s.member, byText("B"));
    expect(texts(list)).toEqual(["A", "C", "D"]);
    list = await ChecklistService.restore(s.member, byText("B"));
    expect(texts(list)).toEqual(["A", "B", "C", "D"]);

    // The order survives a fresh read (a reload).
    expect(texts(await ChecklistService.get(s.viewer, issue.id))).toEqual(["A", "B", "C", "D"]);
  });

  it("converts an unchecked item into a subtask and removes it (BR-9)", async () => {
    const s = await seed("ck8");
    const story = await task(s.member, s.project.id, "STORY");
    const { items } = await ChecklistService.add(s.member, story.id, { text: "Write the migration" });

    const result = await ChecklistService.convert(s.member, items[0]!.id);
    expect(result.checklist.items).toHaveLength(0);
    const subtask = await IssueService.get(s.member, result.subtask.id);
    expect(subtask).toMatchObject({
      type: "SUBTASK",
      parentId: story.id,
      title: "Write the migration",
      key: result.subtask.key,
    });
    const parent = await IssueService.get(s.member, story.id);
    expect(parent.subtasks.map((st) => st.id)).toEqual([result.subtask.id]);
  });

  it("refuses to convert on an Epic or a checked item, leaving the item in place", async () => {
    const s = await seed("ck9");
    const epic = await task(s.member, s.project.id, "EPIC");
    const onEpic = await ChecklistService.add(s.member, epic.id, { text: "Plan" });
    expect(onEpic.canConvert).toBe(false);
    await expect(ChecklistService.convert(s.member, onEpic.items[0]!.id)).rejects.toBeInstanceOf(ValidationError);
    expect((await ChecklistService.get(s.member, epic.id)).items).toHaveLength(1);

    const t = await task(s.member, s.project.id);
    const { items } = await ChecklistService.add(s.member, t.id, { text: "Done already" });
    await ChecklistService.update(s.member, items[0]!.id, { done: true });
    await expect(ChecklistService.convert(s.member, items[0]!.id)).rejects.toBeInstanceOf(ConflictError);
    expect(await prisma.issue.count({ where: { type: "SUBTASK" } })).toBe(0);
  });

  it("records changes in Activity, but not reorders, and never blocks Done (BR-10, BR-12)", async () => {
    const s = await seed("ck10");
    const issue = await task(s.member, s.project.id);
    await ChecklistService.add(s.member, issue.id, { text: "First" });
    const { items } = await ChecklistService.add(s.member, issue.id, { text: "Second" });
    await ChecklistService.update(s.member, items[0]!.id, { done: true });
    await ChecklistService.update(s.member, items[0]!.id, { text: "First step" });
    await ChecklistService.move(s.member, items[1]!.id, { toIndex: 0 });
    await ChecklistService.remove(s.member, items[1]!.id);

    const page = await IssueActivityService.list(s.member, issue.id, { type: "all", limit: 50 });
    const checklistActions = page.items.map((i) => i.action).filter((a) => a.startsWith("CHECKLIST_"));
    expect(checklistActions).toEqual([
      "CHECKLIST_ITEM_DELETED",
      "CHECKLIST_ITEM_UPDATED",
      "CHECKLIST_ITEM_CHECKED",
      "CHECKLIST_ITEM_ADDED",
      "CHECKLIST_ITEM_ADDED",
    ]);
    expect(page.items[0]!.changes).toEqual([{ field: "checklistItem", from: null, to: "Second" }]);

    // BR-11: nobody is notified of any of it.
    expect(await prisma.notification.count()).toBe(0);

    // BR-12: an open item does not hold the issue back.
    const statuses = await prisma.workflowStatus.findMany({ where: { projectId: s.project.id } });
    const done = statuses.find((st) => st.category === "DONE")!;
    const fresh = await IssueService.get(s.member, issue.id);
    const moved = await IssueService.transition(s.member, issue.id, done.id, fresh.version);
    expect(moved.status).toBe("DONE");
  });

  it("travels with the drawer, and goes away with a deleted issue (BR-13)", async () => {
    const s = await seed("ck11");
    const issue = await task(s.member, s.project.id);
    await ChecklistService.add(s.member, issue.id, { text: "Step" });
    const drawer = await IssueDrawerService.load(s.member, s.project.id, issue.key);
    expect(texts(drawer.checklist)).toEqual(["Step"]);

    await IssueService.delete(s.member, issue.id);
    await expect(ChecklistService.get(s.member, issue.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("refuses, at the database, a tick without a time", async () => {
    const s = await seed("ck12");
    const issue = await task(s.member, s.project.id);
    await expect(
      prisma.issueChecklistItem.create({
        data: { issueId: issue.id, text: "x", position: 0, done: true },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.issueChecklistItem.create({ data: { issueId: issue.id, text: "   ", position: 0 } }),
    ).rejects.toThrow();
  });

  it("makes one subtask from one item, however many converts race (BR-9)", async () => {
    const s = await seed("ck13");
    const story = await task(s.member, s.project.id, "STORY");
    for (let round = 0; round < 5; round += 1) {
      const { items } = await ChecklistService.add(s.member, story.id, { text: `Step ${round}` });
      const id = items.at(-1)!.id;
      const results = await Promise.allSettled([
        ChecklistService.convert(s.member, id),
        ChecklistService.convert(s.member, id),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      expect(lost.reason).toBeInstanceOf(NotFoundError);
      expect(await prisma.issue.count({ where: { parentId: story.id, title: `Step ${round}` } })).toBe(1);
    }
    expect((await ChecklistService.get(s.member, story.id)).items).toHaveLength(0);
  });

  it("converts an emoji-heavy long item into a title the issue rules accept", async () => {
    const s = await seed("ck14");
    const story = await task(s.member, s.project.id, "STORY");
    const text = `${"x".repeat(198)}${"😀".repeat(20)}`;
    const { items } = await ChecklistService.add(s.member, story.id, { text });
    const result = await ChecklistService.convert(s.member, items[0]!.id);
    const subtask = await IssueService.get(s.member, result.subtask.id);
    expect(subtask.title).toBe(`${"x".repeat(198)}…`);
    expect(subtask.title.isWellFormed()).toBe(true);
    expect(subtask.description).toBe(text);
  });
});

// SUB-11: a multi-line paste adds one item per line, in one request.
describe("adding several items at once (SUB-11)", () => {
  const fill = (issueId: string, count: number) =>
    prisma.issueChecklistItem.createMany({
      data: Array.from({ length: count }, (_, i) => ({ issueId, text: `Item ${i}`, position: i })),
    });
  const live = (issueId: string) =>
    prisma.issueChecklistItem.count({ where: { issueId, deletedAt: null } });

  it("adds them in order after what is there, one Activity line each", async () => {
    const s = await seed("ckm1");
    const issue = await task(s.member, s.project.id);
    await ChecklistService.add(s.member, issue.id, { text: "Already here" });
    const list = await ChecklistService.addMany(s.member, issue.id, {
      texts: ["Write tests", "Update runbook", "Ping security"],
    });
    expect(texts(list)).toEqual(["Already here", "Write tests", "Update runbook", "Ping security"]);
    expect(list.items.map((i) => i.position)).toEqual([0, 1, 2, 3]);
    expect(list.progress).toEqual({ done: 0, total: 4 });

    const page = await IssueActivityService.list(s.member, issue.id, { type: "all", limit: 50 });
    const added = page.items.filter((i) => i.action === "CHECKLIST_ITEM_ADDED");
    expect(added.map((i) => i.changes[0]?.to).sort()).toEqual(
      ["Already here", "Ping security", "Update runbook", "Write tests"].sort(),
    );
  });

  it("is all or nothing against the cap, with a message that says how much fits (BR-3)", async () => {
    const s = await seed("ckm2");
    const issue = await task(s.member, s.project.id);
    await fill(issue.id, MAX_CHECKLIST_ITEMS - 2);
    const refused = ChecklistService.addMany(s.member, issue.id, { texts: ["A", "B", "C"] });
    await expect(refused).rejects.toBeInstanceOf(ConflictError);
    await expect(refused).rejects.toThrow(/room for 2 more items, and the paste has 3 lines, so nothing was added/);
    expect(await live(issue.id)).toBe(MAX_CHECKLIST_ITEMS - 2);

    // Exactly filling the list is fine; then even one more is the plain cap message.
    await ChecklistService.addMany(s.member, issue.id, { texts: ["A", "B"] });
    expect(await live(issue.id)).toBe(MAX_CHECKLIST_ITEMS);
    await expect(ChecklistService.addMany(s.member, issue.id, { texts: ["C", "D"] })).rejects.toThrow(
      /at most 100 items/,
    );
  });

  it("holds the cap when two pastes race, and when a paste races a single add", async () => {
    const s = await seed("ckm3");
    const issue = await task(s.member, s.project.id);
    await fill(issue.id, MAX_CHECKLIST_ITEMS - 4);
    const pastes = await Promise.allSettled([
      ChecklistService.addMany(s.member, issue.id, { texts: ["A1", "A2", "A3"] }),
      ChecklistService.addMany(s.member, issue.id, { texts: ["B1", "B2", "B3"] }),
    ]);
    expect(pastes.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await live(issue.id)).toBe(MAX_CHECKLIST_ITEMS - 1);

    const mixed = await Promise.allSettled([
      ChecklistService.add(s.member, issue.id, { text: "Single" }),
      ChecklistService.addMany(s.member, issue.id, { texts: ["C1", "C2"] }),
    ]);
    // The single add fits whichever goes first; the paste never does.
    expect(mixed[1]!.status).toBe("rejected");
    expect(await live(issue.id)).toBe(MAX_CHECKLIST_ITEMS);
    // Positions stay dense and unique through the race.
    const positions = (await ChecklistService.get(s.member, issue.id)).items.map((i) => i.position);
    expect(new Set(positions).size).toBe(MAX_CHECKLIST_ITEMS);
  });

  it("follows issue-edit permissions like a single add (BR-5)", async () => {
    const s = await seed("ckm4");
    const issue = await task(s.member, s.project.id);
    await expect(ChecklistService.addMany(s.viewer, issue.id, { texts: ["A", "B"] })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    const other = await seed("ckm4b");
    await expect(ChecklistService.addMany(other.lead, issue.id, { texts: ["A", "B"] })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await prisma.project.update({ where: { id: s.project.id }, data: { status: "ARCHIVED" } });
    await expect(ChecklistService.addMany(s.lead, issue.id, { texts: ["A", "B"] })).rejects.toBeInstanceOf(
      ConflictError,
    );
    expect(await live(issue.id)).toBe(0);
  });

  it("takes `{ texts }` on the add route, and `{ text }` still folds a paste into one item", async () => {
    const s = await seed("ckm5");
    const issue = await task(s.member, s.project.id);
    session.actor = s.member;
    const post = (body: unknown) =>
      addRoute(
        new NextRequest(`http://localhost/api/issues/${issue.id}/checklist`, {
          method: "POST",
          body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ issueId: issue.id }) },
      );
    const one = await post({ text: "Folded\nonto one line" });
    expect(one.status).toBe(201);
    const many = await post({ texts: ["First", "Second"] });
    expect(many.status).toBe(201);
    expect(texts(await many.json())).toEqual(["Folded onto one line", "First", "Second"]);
    const bad = await post({ texts: ["ok", "a\u0000b"] });
    expect(bad.status).toBe(422);
    expect((await bad.json()).message).toMatch(/texts\.1: .*NUL/);
    expect(await live(issue.id)).toBe(3);
    session.actor = null;
  });

  it("validates every line by the item rule, NUL included (BR-4)", () => {
    expect(createChecklistItemsSchema.parse({ texts: ["  Trimmed  ", "Two\nlines"] }).texts).toEqual([
      "Trimmed",
      "Two lines",
    ]);
    expect(createChecklistItemsSchema.safeParse({ texts: ["ok", "a\u0000b"] }).success).toBe(false);
    expect(createChecklistItemsSchema.safeParse({ texts: ["ok", "   "] }).success).toBe(false);
    expect(createChecklistItemsSchema.safeParse({ texts: ["ok", "x".repeat(501)] }).success).toBe(false);
    expect(createChecklistItemsSchema.safeParse({ texts: [] }).success).toBe(false);
    expect(
      createChecklistItemsSchema.safeParse({ texts: Array.from({ length: MAX_CHECKLIST_ITEMS + 1 }, () => "x") })
        .success,
    ).toBe(false);
  });
});
