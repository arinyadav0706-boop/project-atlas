import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/shared/lib/db";
import { MyDayService } from "@/features/my-day/services/my-day.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { ConflictError, NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import type { StatusCategoryDto } from "@/features/workflow/types/workflow.types";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Integration — real Postgres. My Day (40_my_day, ADR-0093): ordering,
// uniqueness, privacy, access loss, carry-over, the Done offer and the day
// boundary in the organization's time zone.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}

let n = 0;
async function seed(tag: string, timezone?: string) {
  const org = await prisma.organization.create({ data: { name: "Org", domain: `${tag}.example.com` } });
  const [me, other] = await Promise.all(
    ["me", "other"].map((who) =>
      prisma.user.create({ data: { organizationId: org.id, email: `${who}@${tag}.example.com`, name: who } }),
    ),
  );
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: `P${tag.slice(0, 3).toUpperCase()}`, name: `Project ${tag}`, createdBy: me!.id },
  });
  await prisma.projectMember.createMany({
    data: [
      { projectId: project.id, userId: me!.id, role: "MEMBER", createdBy: me!.id },
      { projectId: project.id, userId: other!.id, role: "MEMBER", createdBy: me!.id },
    ],
  });
  if (timezone) {
    await prisma.timesheetPolicy.create({
      data: { organizationId: org.id, effectiveFrom: new Date("2026-01-05T00:00:00Z"), timezone },
    });
  }
  const actor: Actor = { userId: me!.id, orgRole: "MEMBER", organizationId: org.id };
  const otherActor: Actor = { userId: other!.id, orgRole: "MEMBER", organizationId: org.id };
  return { org, me: me!, other: other!, project, actor, otherActor };
}

async function mkIssue(
  projectId: string,
  userId: string,
  title: string,
  opts: { category?: StatusCategoryDto; dueDate?: Date } = {},
) {
  // Captured before the await: parallel calls would otherwise share a rank.
  const k = (n += 1);
  const category = opts.category ?? "TODO";
  return prisma.issue.create({
    data: {
      projectId,
      key: `K-${k}`,
      type: "TASK",
      title,
      reporterId: userId,
      assigneeId: userId,
      status: category,
      statusId: await statusFor(projectId, category),
      rank: `a${k}`,
      dueDate: opts.dueDate ?? null,
    },
  });
}

function at(iso: string) {
  vi.setSystemTime(new Date(iso));
}

beforeEach(async () => {
  await reset();
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2026-12-27T10:00:00Z");
});
afterEach(() => vi.useRealTimers());
afterAll(() => prisma.$disconnect());

describe("adding and ordering (BR-1, BR-4, BR-5)", () => {
  it("appends in order, keeps an issue once, and reorders", async () => {
    const { actor, me, project } = await seed("order");
    const [a, b, c] = await Promise.all(["A", "B", "C"].map((t) => mkIssue(project.id, me.id, t)));
    await MyDayService.add(actor, "today", a!.id);
    await MyDayService.add(actor, "today", b!.id);
    const again = await MyDayService.add(actor, "today", a!.id);
    expect(again.created).toBe(false);
    const { day } = await MyDayService.add(actor, "today", c!.id);
    expect(day.items.map((i) => i.issue.title)).toEqual(["A", "B", "C"]);
    expect(await prisma.dayPlanItem.count({ where: { userId: me.id } })).toBe(3);

    const [ia, ib, ic] = day.items;
    const reordered = await MyDayService.reorder(actor, "today", [ic!.id, ia!.id, ib!.id]);
    expect(reordered.items.map((i) => i.issue.title)).toEqual(["C", "A", "B"]);
    expect((await MyDayService.day(actor, "2026-12-27")).items.map((i) => i.issue.title)).toEqual(["C", "A", "B"]);

    await expect(MyDayService.reorder(actor, "today", [ia!.id, ib!.id])).rejects.toBeInstanceOf(ConflictError);
  });

  it("revives a removed item at the end, unticked", async () => {
    const { actor, me, project } = await seed("revive");
    const [a, b] = await Promise.all(["A", "B"].map((t) => mkIssue(project.id, me.id, t)));
    let day = (await MyDayService.add(actor, "today", a!.id)).day;
    day = (await MyDayService.add(actor, "today", b!.id)).day;
    const first = day.items[0]!;
    await MyDayService.tick(actor, "today", first.id, true);
    day = await MyDayService.remove(actor, "today", first.id);
    expect(day.items.map((i) => i.issue.title)).toEqual(["B"]);
    expect(await prisma.dayPlanItem.count({ where: { userId: me.id, deletedAt: { not: null } } })).toBe(1);
    day = (await MyDayService.add(actor, "today", a!.id)).day;
    expect(day.items.map((i) => [i.issue.title, i.done])).toEqual([
      ["B", false],
      ["A", false],
    ]);
    expect(await prisma.dayPlanItem.count({ where: { userId: me.id } })).toBe(2);
  });

  it("refuses an issue from another organization as not found (F-1)", async () => {
    const { actor } = await seed("mine");
    const elsewhere = await seed("theirs");
    const foreign = await mkIssue(elsewhere.project.id, elsewhere.me.id, "Foreign");
    await expect(MyDayService.add(actor, "today", foreign.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("privacy (BR-12)", () => {
  it("keeps each plan to its owner; another person's item reads as not found", async () => {
    const { actor, otherActor, me, project } = await seed("private");
    const a = await mkIssue(project.id, me.id, "Mine");
    const { day } = await MyDayService.add(actor, "today", a.id);
    const mine = day.items[0]!;

    expect((await MyDayService.day(otherActor, "today")).items).toEqual([]);
    await expect(MyDayService.tick(otherActor, "today", mine.id, true)).rejects.toBeInstanceOf(NotFoundError);
    await expect(MyDayService.remove(otherActor, "today", mine.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(MyDayService.reorder(otherActor, "today", [mine.id])).rejects.toBeInstanceOf(ConflictError);
    // An org admin is no exception.
    const admin: Actor = { ...otherActor, orgRole: "ADMIN" };
    expect((await MyDayService.day(admin, "today")).items).toEqual([]);
    expect((await prisma.dayPlanItem.findUniqueOrThrow({ where: { id: mine.id } })).deletedAt).toBeNull();
    // Nothing reaches the audit log.
    expect(await prisma.auditLog.count({ where: { entityType: "DayPlanItem" } })).toBe(0);
  });
});

describe("access loss and done elsewhere (BR-6, BR-9)", () => {
  it("drops deleted issues and projects from every read, without naming them", async () => {
    const { actor, me, org } = await seed("loss");
    const keep = await createProjectWithStatuses({
      data: { organizationId: org.id, key: "KEEP", name: "Keep", createdBy: me.id },
    });
    const gone = await createProjectWithStatuses({
      data: { organizationId: org.id, key: "GONE", name: "Gone", createdBy: me.id },
    });
    const a = await mkIssue(keep.id, me.id, "Stays");
    const b = await mkIssue(keep.id, me.id, "Deleted issue");
    const c = await mkIssue(gone.id, me.id, "In deleted project");
    for (const i of [a, b, c]) await MyDayService.add(actor, "today", i.id);

    await prisma.issue.update({ where: { id: b.id }, data: { deletedAt: new Date() } });
    await prisma.project.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });

    const day = await MyDayService.day(actor, "today");
    expect(day.items.map((i) => i.issue.title)).toEqual(["Stays"]);
    expect(day.total).toBe(1);
    expect(JSON.stringify(day)).not.toContain("Deleted issue");
    expect(JSON.stringify(day)).not.toContain("In deleted project");
    expect((await MyDayService.issueState(actor, "today", b.id)).item).toBeNull();

    // The hidden rows stay, after the visible ones, through a reorder.
    const reordered = await MyDayService.reorder(actor, "today", [day.items[0]!.id]);
    expect(reordered.items).toHaveLength(1);
    expect(await prisma.dayPlanItem.count({ where: { userId: me.id, deletedAt: null } })).toBe(3);

    // A removed hidden item is not found either.
    const hidden = await prisma.dayPlanItem.findFirstOrThrow({ where: { issueId: b.id } });
    await expect(MyDayService.remove(actor, "today", hidden.id)).rejects.toBeInstanceOf(NotFoundError);

    // Restored, it comes back.
    await prisma.issue.update({ where: { id: b.id }, data: { deletedAt: null } });
    expect((await MyDayService.day(actor, "today")).items.map((i) => i.issue.title)).toContain("Deleted issue");
  });

  it("shows an issue done in its project as done, and offers the move only when allowed", async () => {
    const { actor, me, project } = await seed("done");
    const a = await mkIssue(project.id, me.id, "Finished elsewhere");
    const b = await mkIssue(project.id, me.id, "Still open");
    await MyDayService.add(actor, "today", a.id);
    const { day } = await MyDayService.add(actor, "today", b.id);

    await prisma.issue.update({
      where: { id: a.id },
      data: { status: "DONE", statusId: await statusFor(project.id, "DONE") },
    });
    const after = await MyDayService.day(actor, "today");
    expect(after.items[0]).toMatchObject({ done: true, doneElsewhere: true });
    expect(after).toMatchObject({ done: 1, total: 2 });
    await expect(MyDayService.tick(actor, "today", after.items[0]!.id, false)).rejects.toBeInstanceOf(ConflictError);

    const open = day.items[1]!;
    const ticked = await MyDayService.tick(actor, "today", open.id, true);
    expect(ticked.day).toMatchObject({ done: 2, total: 2 });
    expect(ticked.offer).toMatchObject({ issueId: b.id, statusName: "Done", version: 0 });
    // Ticking never changes the issue.
    expect((await prisma.issue.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("TODO");
    // Accepting the offer is the normal transition.
    const moved = await IssueService.transition(actor, b.id, ticked.offer!.statusId, ticked.offer!.version);
    expect(moved.status).toBe("DONE");

    // A viewer is never offered the move.
    await prisma.projectMember.updateMany({ where: { userId: me.id }, data: { role: "VIEWER" } });
    const c = await mkIssue(project.id, me.id, "Viewer's");
    const added = (await MyDayService.add(actor, "today", c.id)).day.items.find((i) => i.issue.id === c.id)!;
    expect((await MyDayService.tick(actor, "today", added.id, true)).offer).toBeNull();
  });
});

describe("suggestions and carry-over (BR-11)", () => {
  it("suggests due work and yesterday's starts, never adding them", async () => {
    const { actor, me, org, project } = await seed("suggest");
    const due = await mkIssue(project.id, me.id, "Due today", { dueDate: new Date("2026-12-27T00:00:00Z") });
    const late = await mkIssue(project.id, me.id, "Overdue", { dueDate: new Date("2026-12-20T00:00:00Z") });
    await mkIssue(project.id, me.id, "Due next week", { dueDate: new Date("2027-01-03T00:00:00Z") });
    const started = await mkIssue(project.id, me.id, "Started yesterday", { category: "IN_PROGRESS" });
    await prisma.auditLog.create({
      data: {
        organizationId: org.id,
        actorId: me.id,
        action: "ISSUE_STATUS_CHANGED",
        entityType: "Issue",
        entityId: started.id,
        issueId: started.id,
        afterData: { status: "In progress", category: "IN_PROGRESS" },
        createdAt: new Date("2026-12-26T15:00:00Z"),
      },
    });

    let day = await MyDayService.day(actor, "today");
    expect(day.items).toEqual([]);
    expect(day.suggestions?.due.map((i) => i.title)).toEqual(["Overdue", "Due today"]);
    expect(day.suggestions?.due[0]?.overdue).toBe(true);
    expect(day.suggestions?.started.map((i) => i.title)).toEqual(["Started yesterday"]);

    day = (await MyDayService.add(actor, "today", late.id)).day;
    expect(day.suggestions?.due.map((i) => i.id)).toEqual([due.id]);
  });

  it("offers yesterday's unfinished items and carries them over in order", async () => {
    const { actor, me, project } = await seed("carry");
    const [a, b, c, d] = await Promise.all(["A", "B", "C", "D"].map((t) => mkIssue(project.id, me.id, t)));
    at("2026-12-26T10:00:00Z");
    for (const i of [c, a, b, d]) await MyDayService.add(actor, "today", i!.id);
    const yesterday = await MyDayService.day(actor, "today");
    await MyDayService.tick(actor, "today", yesterday.items.find((i) => i.issue.id === b!.id)!.id, true);
    await prisma.issue.update({ where: { id: d!.id }, data: { deletedAt: new Date() } });

    at("2026-12-27T10:00:00Z");
    const today = await MyDayService.day(actor, "today");
    expect(today.items).toEqual([]);
    expect(today.suggestions?.carryOver?.fromDate).toBe("2026-12-26");
    expect(today.suggestions?.carryOver?.issues.map((i) => i.title)).toEqual(["C", "A"]);

    const carried = await MyDayService.carryOver(actor, "today");
    expect(carried.items.map((i) => i.issue.title)).toEqual(["C", "A"]);
    expect(carried.suggestions?.carryOver).toBeNull();
    // Yesterday's plan is history, unchanged.
    expect((await MyDayService.day(actor, "2026-12-26")).items).toHaveLength(3);
    // Writing to yesterday is refused.
    await expect(MyDayService.add(actor, "2026-12-26", a!.id)).rejects.toBeInstanceOf(ConflictError);
  });

  it("carries over from Friday after a weekend", async () => {
    const { actor, me, project } = await seed("weekend");
    const a = await mkIssue(project.id, me.id, "Friday's");
    at("2026-12-25T10:00:00Z");
    await MyDayService.add(actor, "today", a.id);
    at("2026-12-28T10:00:00Z");
    const monday = await MyDayService.day(actor, "today");
    expect(monday.suggestions?.carryOver).toMatchObject({ fromDate: "2026-12-25" });
  });
});

describe("the organization's day (BR-2, BR-3)", () => {
  it("rolls over at midnight in the organization's zone, not UTC", async () => {
    const { actor, me, project } = await seed("kolkata", "Asia/Kolkata");
    const a = await mkIssue(project.id, me.id, "Planned on the 27th");

    // 18:00 UTC is 23:30 on the 27th in India.
    at("2026-12-27T18:00:00Z");
    const evening = (await MyDayService.add(actor, "today", a.id)).day;
    expect(evening).toMatchObject({ date: "2026-12-27", timeZone: "Asia/Kolkata" });
    const row = await prisma.dayPlanItem.findFirstOrThrow({ where: { userId: me.id } });
    expect(row.date.toISOString().slice(0, 10)).toBe("2026-12-27");

    // 19:00 UTC is 00:30 on the 28th there, still the 27th in UTC.
    at("2026-12-27T19:00:00Z");
    const nextDay = await MyDayService.day(actor, "today");
    expect(nextDay.date).toBe("2026-12-28");
    expect(nextDay.items).toEqual([]);
    expect(nextDay.suggestions?.carryOver?.issues.map((i) => i.id)).toEqual([a.id]);
    // The page loaded at 23:30 still says the 27th: its write is refused.
    await expect(MyDayService.add(actor, "2026-12-27", a.id)).rejects.toBeInstanceOf(ConflictError);
  });

  it("reads yesterday's starts within the zone's day", async () => {
    const { actor, me, org, project } = await seed("startzone", "Asia/Kolkata");
    const inside = await mkIssue(project.id, me.id, "Started at 23:00 IST on the 26th", { category: "IN_PROGRESS" });
    const outside = await mkIssue(project.id, me.id, "Started at 01:00 IST on the 27th", { category: "IN_PROGRESS" });
    const audit = (issueId: string, createdAt: string) =>
      prisma.auditLog.create({
        data: {
          organizationId: org.id,
          actorId: me.id,
          action: "ISSUE_STATUS_CHANGED",
          entityType: "Issue",
          entityId: issueId,
          issueId,
          afterData: { status: "In progress", category: "IN_PROGRESS" },
          createdAt: new Date(createdAt),
        },
      });
    await audit(inside.id, "2026-12-26T17:30:00Z");
    await audit(outside.id, "2026-12-26T19:30:00Z");
    // 10:00 IST on the 27th: yesterday is the 26th there.
    at("2026-12-27T04:30:00Z");
    const day = await MyDayService.day(actor, "today");
    expect(day.suggestions?.started.map((i) => i.id)).toEqual([inside.id]);
  });
});

describe("concurrent writes to one day (BR-1, BR-5)", () => {
  async function planOf(count: number, tag: string) {
    const s = await seed(tag);
    const issues = await Promise.all(
      Array.from({ length: count }, (_, i) => mkIssue(s.project.id, s.me.id, `Issue ${i}`)),
    );
    return { ...s, issues };
  }

  async function seedPlan(orgId: string, userId: string, issueIds: string[]) {
    await prisma.dayPlanItem.createMany({
      data: issueIds.map((issueId, position) => ({
        organizationId: orgId,
        userId,
        date: new Date("2026-12-27T00:00:00Z"),
        issueId,
        position,
      })),
    });
  }

  it("serialises opposite reorders instead of deadlocking; the later one wins", async () => {
    const { actor, me, org, issues } = await planOf(45, "deadlock");
    await seedPlan(org.id, me.id, issues.map((i) => i.id));
    const ids = (await MyDayService.day(actor, "today")).items.map((i) => i.id);
    const reversed = [...ids].reverse();
    for (let round = 0; round < 8; round += 1) {
      const results = await Promise.allSettled([
        MyDayService.reorder(actor, "today", ids),
        MyDayService.reorder(actor, "today", reversed),
      ]);
      expect(results.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
      const final = (await MyDayService.day(actor, "today")).items;
      expect([ids, reversed]).toContainEqual(final.map((i) => i.id));
      expect(final.map((i) => i.position)).toEqual(ids.map((_, p) => p));
    }
  });

  it("holds the 50 cap and distinct positions under concurrent adds (HOME-24)", async () => {
    const { actor, me, org, issues } = await planOf(60, "cap");
    await seedPlan(org.id, me.id, issues.slice(0, 45).map((i) => i.id));
    const results = await Promise.allSettled(
      issues.slice(45).map((i) => MyDayService.add(actor, "today", i.id)),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(5);
    for (const r of results) {
      if (r.status === "rejected") expect(r.reason).toBeInstanceOf(ConflictError);
    }
    const rows = await prisma.dayPlanItem.findMany({ where: { userId: me.id, deletedAt: null } });
    expect(rows).toHaveLength(50);
    expect(new Set(rows.map((r) => r.position)).size).toBe(50);

    // The plan is still reorderable (it was refused at 55 items).
    const ids = (await MyDayService.day(actor, "today")).items.map((i) => i.id);
    const reordered = await MyDayService.reorder(actor, "today", [...ids].reverse());
    expect(reordered.items.map((i) => i.id)).toEqual([...ids].reverse());
  });

  it("keeps carry-over and adds racing for the last places within the cap", async () => {
    const { actor, me, org, issues } = await planOf(52, "carryrace");
    // Yesterday: two unfinished items to carry.
    await prisma.dayPlanItem.createMany({
      data: issues.slice(0, 2).map((i, position) => ({
        organizationId: org.id,
        userId: me.id,
        date: new Date("2026-12-26T00:00:00Z"),
        issueId: i.id,
        position,
      })),
    });
    // Today: 48 others, so either the carry-over (2) or one add fits, not both.
    await seedPlan(org.id, me.id, issues.slice(2, 50).map((i) => i.id));
    await Promise.allSettled([
      MyDayService.carryOver(actor, "today"),
      MyDayService.add(actor, "today", issues[50]!.id),
      MyDayService.add(actor, "today", issues[51]!.id),
    ]);
    const rows = await prisma.dayPlanItem.findMany({
      where: { userId: me.id, date: new Date("2026-12-27T00:00:00Z"), deletedAt: null },
    });
    expect(rows.length).toBeLessThanOrEqual(50);
    expect(new Set(rows.map((r) => r.position)).size).toBe(rows.length);
  });
});

describe("carry-over past hidden days (BR-9, BR-11)", () => {
  it("skips a day whose every item is hidden and offers the plan before it", async () => {
    const { actor, me, org, project } = await seed("hiddenday");
    const gone = await createProjectWithStatuses({
      data: { organizationId: org.id, key: "GONE", name: "Gone", createdBy: me.id },
    });
    const kept = await mkIssue(project.id, me.id, "Two days ago");
    const hidden = await mkIssue(gone.id, me.id, "Yesterday, now hidden");
    at("2026-12-25T10:00:00Z");
    await MyDayService.add(actor, "today", kept.id);
    at("2026-12-26T10:00:00Z");
    await MyDayService.add(actor, "today", hidden.id);
    await prisma.project.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });

    at("2026-12-27T10:00:00Z");
    const today = await MyDayService.day(actor, "today");
    expect(today.suggestions?.carryOver).toMatchObject({ fromDate: "2026-12-25" });
    expect(today.suggestions?.carryOver?.issues.map((i) => i.id)).toEqual([kept.id]);
    expect(JSON.stringify(today)).not.toContain("now hidden");
  });
});
