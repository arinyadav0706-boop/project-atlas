import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { HomeService } from "@/features/home/services/home.service";
import { RecentItemService } from "@/features/home/services/recent-item.service";
import { FavoriteService } from "@/features/home/services/favorite.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { CommentService } from "@/features/comments/services/comment.service";
import { NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Integration — real Postgres. Proves Home's cross-project scoping (BR-7),
// starred/recent projects, the Summary and burn-up, the team-panel gate
// (BR-22) and the attention sources (BR-21) end to end.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}

async function seed(tag = "org") {
  const org = await prisma.organization.create({
    data: { name: "Org", domain: `${tag}.example.com` },
  });
  const user = await prisma.user.create({
    data: { organizationId: org.id, email: `u@${tag}.example.com`, name: "User" },
  });
  const mk = (key: string) =>
    createProjectWithStatuses({
      data: { organizationId: org.id, key, name: `Project ${key}`, createdBy: user.id },
    });
  const [p1, p2, p3] = await Promise.all([mk("P1"), mk("P2"), mk("P3")]);
  // Member of p1 + p2 only (NOT p3).
  await prisma.projectMember.createMany({
    data: [
      { projectId: p1.id, userId: user.id, role: "LEAD", createdBy: user.id },
      { projectId: p2.id, userId: user.id, role: "MEMBER", createdBy: user.id },
    ],
  });
  const actor: Actor = { userId: user.id, orgRole: "MEMBER", organizationId: org.id };
  return { org, user, actor, p1, p2, p3 };
}

let n = 0;
async function assignIssue(projectId: string, userId: string, title: string) {
  n += 1;
  return prisma.issue.create({
    data: {
      projectId,
      key: `K-${n}`,
      type: "TASK",
      title,
      reporterId: userId,
      assigneeId: userId,
      status: "TODO",
      statusId: await statusFor(projectId),
      rank: `a${n}`, // distinct per issue (unique per project+status, ADR-0010)
    },
  });
}

beforeEach(reset);
afterAll(() => prisma.$disconnect());

describe("Home cross-project scope (BR-7)", () => {
  it("My Work spans my projects but never one I'm not a member of", async () => {
    const { actor, user, p1, p2, p3 } = await seed();
    await assignIssue(p1.id, user.id, "in p1");
    await assignIssue(p2.id, user.id, "in p2");
    await assignIssue(p3.id, user.id, "in p3 (not a member)");

    const ids = await HomeService.memberProjectIds(actor);
    const { items } = await HomeService.myWork(actor, ids);
    const titles = items.map((i) => i.title);
    expect(titles).toContain("in p1");
    expect(titles).toContain("in p2");
    expect(titles).not.toContain("in p3 (not a member)");
    // The My work Project column.
    expect(items.find((i) => i.title === "in p1")!.projectName).toBe(p1.name);
  });
});

describe("Project strip", () => {
  it("records a visit to a project, but never one in another organization (F-1)", async () => {
    const { actor, p1 } = await seed("visit");
    const other = await seed("elsewhere");
    await RecentItemService.recordProjectVisit(actor, p1.id);
    expect((await HomeService.projectStrip(actor)).recentProjects.map((p) => p.id)).toEqual([
      p1.id,
    ]);
    await expect(
      RecentItemService.recordProjectVisit(actor, other.p1.id),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(await prisma.recentItem.count({ where: { userId: actor.userId } })).toBe(1);
  });

  it("returns starred projects and recent (deduped) projects", async () => {
    const { actor, p1, p2 } = await seed();
    await FavoriteService.starProject(actor, p1.id);
    await RecentItemService.record(actor, "PROJECT", p1.id, "VIEWED"); // starred → not in recent
    await RecentItemService.record(actor, "PROJECT", p2.id, "VIEWED");

    const { starredProjects, recentProjects } = await HomeService.projectStrip(actor);
    expect(starredProjects.map((p) => p.id)).toEqual([p1.id]);
    expect(recentProjects.map((p) => p.id)).toEqual([p2.id]);
  });

  it("leaves out a project not opened for 30 days, even a starred one (BR-5)", async () => {
    const { actor, user, p1, p2 } = await seed();
    await FavoriteService.starProject(actor, p1.id);
    await RecentItemService.record(actor, "PROJECT", p1.id, "VIEWED");
    await RecentItemService.record(actor, "PROJECT", p2.id, "VIEWED");
    await prisma.recentItem.updateMany({
      where: { userId: user.id, entityId: p1.id },
      data: { lastInteractedAt: new Date(Date.now() - 31 * 86_400_000) },
    });

    const { starredProjects, recentProjects } = await HomeService.projectStrip(actor);
    expect(starredProjects).toEqual([]);
    expect(recentProjects.map((p) => p.id)).toEqual([p2.id]);
  });

  it("refuses to star a project in another org (F-1)", async () => {
    const { actor } = await seed();
    const otherOrg = await prisma.organization.create({
      data: { name: "Other", domain: "other.example.com" },
    });
    const otherUser = await prisma.user.create({
      data: { organizationId: otherOrg.id, email: "o@x.com", name: "O" },
    });
    const foreign = await createProjectWithStatuses({
      data: { organizationId: otherOrg.id, key: "X", name: "X", createdBy: otherUser.id },
    });
    await expect(FavoriteService.starProject(actor, foreign.id)).rejects.toThrow();
  });
});

describe("Summary counts (BR-10)", () => {
  // One issue per state, all assigned to me, plus one in a project I am not in.
  // The audit row behind "completed" comes from a real transition, so this also
  // proves the count reads the category the service actually writes.
  it("counts my open, due, in-progress, in-review, blocked and completed work", async () => {
    const { org, actor, user, p1, p3 } = await seed();
    // Due today: always this week (tomorrow is next week on a Sunday), never overdue.
    const todoDue = await assignIssue(p1.id, user.id, "todo, due today");
    await prisma.issue.update({
      where: { id: todoDue.id },
      data: { dueDate: new Date(new Date().toISOString().slice(0, 10)) },
    });
    const moving = await assignIssue(p1.id, user.id, "in progress");
    await prisma.issue.update({
      where: { id: moving.id },
      data: { status: "IN_PROGRESS", statusId: await statusFor(p1.id, "IN_PROGRESS") },
    });
    const review = await assignIssue(p1.id, user.id, "in review");
    await prisma.issue.update({
      where: { id: review.id },
      data: { status: "IN_REVIEW", statusId: await statusFor(p1.id, "IN_REVIEW") },
    });
    const finished = await assignIssue(p1.id, user.id, "completed today");
    // Walked like a person would, through the project's workflow.
    let v = finished.version;
    for (const status of ["IN_PROGRESS", "IN_REVIEW", "DONE"] as const) {
      v = (await IssueService.transition(actor, finished.id, await statusFor(p1.id, status), v)).version;
    }
    await assignIssue(p3.id, user.id, "not my project");
    // Due eight days ago and still open: overdue, and not "due this week" (A-5).
    const late = await assignIssue(p1.id, user.id, "overdue from last week");
    await prisma.issue.update({
      where: { id: late.id },
      data: { dueDate: new Date(Date.parse(new Date().toISOString().slice(0, 10)) - 8 * 86_400_000) },
    });

    // An open blocker on the review issue: blocked. A finished blocker on the
    // in-progress issue: not blocked any more.
    const blocker = await assignIssue(p1.id, user.id, "the blocker");
    await prisma.issueLink.create({
      data: { organizationId: org.id, sourceId: blocker.id, targetId: review.id, type: "BLOCKS" },
    });
    await prisma.issueLink.create({
      data: { organizationId: org.id, sourceId: finished.id, targetId: moving.id, type: "BLOCKS" },
    });

    const ids = await HomeService.memberProjectIds(actor);
    const summary = await HomeService.summary(actor, ids);
    expect(summary).toEqual({
      open: 5, // todoDue, moving, review, blocker, late
      projects: 1,
      due: 1,
      overdue: 1,
      inProgress: 1,
      inReview: 1,
      blocked: 1,
      completed: 1,
      completedBefore: 0,
      // The days the card's list covers: Monday to today (H-14).
      completedFrom: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      completedTo: new Date().toISOString().slice(0, 10),
      completedByDay: expect.any(Array),
    });
    expect(summary.completedByDay.at(-1)).toBe(1);
  });

  // 12_Metrics §12: the resolution date decides, not the audit log. Old
  // history is the migration's backfill (issue-resolved-at.integration).
  it("counts what the resolution date says, not moves in the audit log", async () => {
    const { org, actor, user, p1 } = await seed();
    const finished = await assignIssue(p1.id, user.id, "resolved today");
    const reopened = await assignIssue(p1.id, user.id, "moved into Done, then reopened");
    await prisma.issue.update({
      where: { id: finished.id },
      data: { status: "DONE", statusId: await statusFor(p1.id, "DONE"), resolvedAt: new Date() },
    });
    await prisma.auditLog.create({
      data: {
        organizationId: org.id,
        action: "ISSUE_STATUS_CHANGED",
        entityType: "Issue",
        entityId: reopened.id,
        afterData: { status: "Done", category: "DONE" },
      },
    });
    const ids = await HomeService.memberProjectIds(actor);
    expect((await HomeService.summary(actor, ids, "30d")).completed).toBe(1);
  });

  it("does not count work finished last month and dragged between Done columns this week", async () => {
    const { actor, user, p1 } = await seed();
    const old = await assignIssue(p1.id, user.id, "finished in November");
    await prisma.issue.update({
      where: { id: old.id },
      data: {
        status: "DONE",
        statusId: await statusFor(p1.id, "DONE"),
        resolvedAt: new Date(Date.now() - 40 * 86_400_000),
      },
    });
    const ids = await HomeService.memberProjectIds(actor);
    expect((await HomeService.summary(actor, ids, "week")).completed).toBe(0);
    expect((await HomeService.summary(actor, ids, "30d")).completed).toBe(0);
  });
});

describe("My sprint, burn-up and team panels (BR-19, BR-22, BR-23)", () => {
  async function sprintWithWork() {
    const base = await seed();
    const { org, user, actor, p1 } = base;
    const day = 24 * 60 * 60 * 1000;
    const sprint = await prisma.sprint.create({
      data: {
        projectId: p1.id,
        name: "Sprint 9",
        status: "ACTIVE",
        startDate: new Date(Date.now() - 3 * day),
        endDate: new Date(Date.now() + 7 * day),
        createdBy: user.id,
      },
    });
    const other = await colleague(org, p1.id);
    const mine = await assignIssue(p1.id, user.id, "my story");
    const theirs = await assignIssue(p1.id, other.user.id, "their bug");
    const open = await assignIssue(p1.id, user.id, "still open");
    await prisma.issue.update({ where: { id: mine.id }, data: { sprintId: sprint.id, storyPoints: 3, type: "STORY" } });
    await prisma.issue.update({ where: { id: theirs.id }, data: { sprintId: sprint.id, storyPoints: 2, type: "BUG" } });
    await prisma.issue.update({ where: { id: open.id }, data: { sprintId: sprint.id, storyPoints: 5 } });
    for (const [who, issue] of [[actor, mine], [other.actor, theirs]] as const) {
      let v = (await prisma.issue.findUniqueOrThrow({ where: { id: issue.id } })).version;
      for (const status of ["IN_PROGRESS", "DONE"] as const) {
        v = (await IssueService.transition(who, issue.id, await statusFor(p1.id, status), v)).version;
      }
    }
    return { ...base, sprint, other };
  }

  it("picks the sprint I have work in and burns it up by the Reports replay", async () => {
    const { actor, sprint } = await sprintWithWork();
    const ids = await HomeService.memberProjectIds(actor);
    const ref = await HomeService.mySprint(actor, ids);
    expect(ref?.id).toBe(sprint.id);
    const burnUp = await HomeService.burnUp(actor, ref);
    expect(burnUp).toMatchObject({ name: "Sprint 9", unit: "points", scope: 10, completed: 5, day: 4, days: 11 });
    expect(burnUp?.completedByType).toEqual(
      expect.arrayContaining([
        { type: "STORY", value: 3 },
        { type: "BUG", value: 2 },
      ]),
    );
    // On "Sprint", the donut counts only that sprint's open work.
    expect(await HomeService.statusMix(actor, ids, "sprint", ref)).toEqual({ todo: 1, inProgress: 0, inReview: 0, blocked: 0 });
  });

  it("builds Completed by assignee and Team timesheets only for a team manager, over the people they manage", async () => {
    const { org, actor, user, other } = await sprintWithWork();
    const ids = await HomeService.memberProjectIds(actor);
    const ref = await HomeService.mySprint(actor, ids);

    // Not a manager: neither panel exists, and getHome carries no field for them.
    expect(await HomeService.completedByAssignee(actor, ref)).toBeUndefined();
    const plain = await HomeService.getHome(actor);
    expect("completedByAssignee" in plain).toBe(false);
    expect("teamTimesheets" in plain).toBe(false);

    // Managing a team that does not include the colleague: only my own bar.
    const team = await prisma.team.create({ data: { organizationId: org.id, name: "Mine", managerId: user.id } });
    const managerActor = { ...actor, userId: user.id };
    const narrow = await HomeService.completedByAssignee(managerActor, ref);
    expect(narrow?.total).toBe(5);
    expect(narrow?.people.map((p) => [p.name, p.value, p.isMe])).toEqual([["User", 3, true]]);

    // Once the colleague is in my team, they appear, and in Team timesheets too (not me).
    await prisma.teamMembership.create({ data: { teamId: team.id, userId: other.user.id } });
    const wide = await HomeService.completedByAssignee(managerActor, ref);
    expect(wide?.people.map((p) => p.name)).toEqual(["User", "Colleague"]);
    const sheets = await HomeService.teamTimesheets(managerActor);
    expect(sheets?.people.map((p) => p.name)).toEqual(["Colleague"]);
    expect(sheets?.people[0]!.expectedMinutes).toBeGreaterThan(0);
  });
});

describe("Attention sources (BR-21)", () => {
  it("adds blocked, overdue and mentioned items, newest first, each with a detail line", async () => {
    const { org, actor, user, p1 } = await seed();
    const other = await colleague(org, p1.id);
    const late = await assignIssue(p1.id, user.id, "late work");
    await prisma.issue.update({ where: { id: late.id }, data: { dueDate: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000) } });
    const blocked = await assignIssue(p1.id, user.id, "waiting");
    const blocker = await assignIssue(p1.id, other.user.id, "upstream fix");
    await prisma.issueLink.create({ data: { organizationId: org.id, sourceId: blocker.id, targetId: blocked.id, type: "BLOCKS" } });
    await CommentService.create(other.actor, blocked.id, { body: `@[${user.name}](user:${user.id}) can you look?` });

    const ids = await HomeService.memberProjectIds(actor);
    const { items } = await HomeService.attention(actor, ids);
    const kinds = items.map((i) => i.kind);
    expect(kinds).toEqual(expect.arrayContaining(["BLOCKED", "OVERDUE", "MENTION"]));
    const byKind = Object.fromEntries(items.map((i) => [i.kind, i]));
    expect(byKind.BLOCKED!.title).toBe(`${blocked.key} blocked by ${blocker.key}`);
    expect(byKind.BLOCKED!.detail).toBe("upstream fix");
    expect(byKind.MENTION!.detail).toBe('Colleague: "@User can you look?"');
    expect(byKind.OVERDUE!.title).toBe(`${late.key} passed its due date`);
    // Newest first.
    const times = items.map((i) => i.occurredAt);
    expect([...times].sort().reverse()).toEqual(times);
  });

  it("links a mention to its comment: a root's thread, or a reply inside its root's thread (I-13)", async () => {
    const { org, actor, user, p1 } = await seed();
    const other = await colleague(org, p1.id);
    const issue = await assignIssue(p1.id, other.user.id, "discussed");
    const root = await CommentService.create(other.actor, issue.id, { body: "plain root" });
    const reply = await CommentService.create(other.actor, issue.id, {
      body: `@[${user.name}](user:${user.id}) over to you`,
      parentCommentId: root.id,
    });

    const ids = await HomeService.memberProjectIds(actor);
    const { items } = await HomeService.attention(actor, ids);
    const mention = items.find((i) => i.kind === "MENTION");
    // The thread page 404s for a reply's own id, so the link goes to the root.
    expect(mention?.href).toBe(
      `/projects/${p1.id}/issues/${issue.id}/comments/${root.id}#comment-${reply.id}`,
    );
  });
});

// A second member of p1, so there is somebody other than "me" to act.
async function colleague(org: { id: string }, projectId: string) {
  const user = await prisma.user.create({
    data: { organizationId: org.id, email: "colleague@example.com", name: "Colleague" },
  });
  await prisma.projectMember.create({ data: { projectId, userId: user.id, role: "MEMBER" } });
  const actor: Actor = { userId: user.id, orgRole: "MEMBER", organizationId: org.id };
  return { user, actor };
}

describe("Recent activity (BR-14)", () => {
  it("shows what others did to my issues, from real events, and nothing I did", async () => {
    const { org, actor, user, p1 } = await seed();
    const other = await colleague(org, p1.id);
    const mine = await assignIssue(p1.id, user.id, "mine");
    const notMine = await assignIssue(p1.id, other.user.id, "theirs");
    await prisma.issue.update({ where: { id: notMine.id }, data: { reporterId: other.user.id } });
    const toBeMine = await assignIssue(p1.id, other.user.id, "handed to me");

    await CommentService.create(other.actor, mine.id, { body: "Looks good to me" });
    await CommentService.create(actor, mine.id, { body: "my own note" });
    await CommentService.create(other.actor, notMine.id, { body: "not about my work" });
    await IssueService.transition(other.actor, mine.id, await statusFor(p1.id, "IN_PROGRESS"), mine.version);
    await IssueService.update(other.actor, toBeMine.id, {
      assigneeId: user.id,
      expectedVersion: toBeMine.version,
    });

    const ids = await HomeService.memberProjectIds(actor);
    const { items } = await HomeService.activity(actor, ids);
    const kinds = items.map((i) => i.kind).sort();
    expect(kinds).toEqual(["ASSIGNMENT", "COMMENT", "STATUS"]);
    expect(items.every((i) => i.actor?.id === other.user.id)).toBe(true);
    const assignment = items.find((i) => i.kind === "ASSIGNMENT");
    expect(assignment?.kind === "ASSIGNMENT" && assignment.toMe).toBe(true);
    const status = items.find((i) => i.kind === "STATUS");
    expect(status?.kind === "STATUS" && status.status).toBe("In Progress");

    const onlyComments = await HomeService.activity(actor, ids, "comments");
    expect(onlyComments.items.map((i) => i.kind)).toEqual(["COMMENT"]);
  });
});

describe("My Work tabs (BR-13)", () => {
  it("lists issues where someone @mentioned me, even when not assigned to me", async () => {
    const { org, actor, user, p1 } = await seed();
    const other = await colleague(org, p1.id);
    const issue = await assignIssue(p1.id, other.user.id, "needs my eyes");
    await CommentService.create(other.actor, issue.id, {
      body: `@[${user.name}](user:${user.id}) can you check this?`,
    });

    const ids = await HomeService.memberProjectIds(actor);
    const { items } = await HomeService.workTab(actor, ids, "mentioned");
    expect(items.map((i) => i.title)).toEqual(["needs my eyes"]);
  });

  it("orders Mentioned by the latest mention, one row per issue, with real totals (BR-8)", async () => {
    const { org, actor, user, p1 } = await seed();
    const other = await colleague(org, p1.id);
    const mention = `@[${user.name}](user:${user.id})`;
    const older = await assignIssue(p1.id, other.user.id, "mentioned first");
    const newer = await assignIssue(p1.id, other.user.id, "mentioned last");
    await CommentService.create(other.actor, older.id, { body: `${mention} one` });
    await CommentService.create(other.actor, older.id, { body: `${mention} two` });
    await CommentService.create(other.actor, newer.id, { body: `${mention} three` });
    // Due this week and still open: counted in the tab's "due this week".
    await prisma.issue.update({ where: { id: newer.id }, data: { dueDate: new Date(new Date().toISOString().slice(0, 10)) } });

    const ids = await HomeService.memberProjectIds(actor);
    const tabs = await HomeService.workTabs(actor, ids);
    expect(tabs.mentioned.items.map((i) => i.title)).toEqual(["mentioned last", "mentioned first"]);
    expect(tabs.mentioned).toMatchObject({ total: 2, dueThisWeek: 1, truncated: false });
    expect(tabs.assigned.total).toBe(0);
  });

  it("lists open issues I reported", async () => {
    const { actor, user, p1 } = await seed();
    await assignIssue(p1.id, user.id, "reported and assigned");
    const ids = await HomeService.memberProjectIds(actor);
    const { items } = await HomeService.workTab(actor, ids, "reported");
    expect(items.map((i) => i.title)).toEqual(["reported and assigned"]);
  });
});

describe("Project card stats (BR-15)", () => {
  it("counts issues, done, active sprints and members per project", async () => {
    const { actor, user, p1 } = await seed();
    await assignIssue(p1.id, user.id, "open one");
    const done = await assignIssue(p1.id, user.id, "done one");
    await prisma.issue.update({
      where: { id: done.id },
      data: { status: "DONE", statusId: await statusFor(p1.id, "DONE") },
    });
    await prisma.sprint.create({ data: { projectId: p1.id, name: "S1", status: "ACTIVE" } });
    await prisma.sprint.create({ data: { projectId: p1.id, name: "S2", status: "PLANNED" } });
    await FavoriteService.starProject(actor, p1.id);
    await RecentItemService.record(actor, "PROJECT", p1.id, "VIEWED");

    const { starredProjects } = await HomeService.projectStrip(actor);
    expect(starredProjects[0]!.stats).toEqual({
      issueCount: 2,
      doneCount: 1,
      activeSprints: 1,
      memberCount: 1,
    });
  });
});

describe("Upcoming (BR-16)", () => {
  it("merges my due dates with sprint boundaries in my projects only", async () => {
    const { actor, user, p1, p3 } = await seed();
    const day = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);
    const due = await assignIssue(p1.id, user.id, "due in 3 days");
    await prisma.issue.update({ where: { id: due.id }, data: { dueDate: day(3) } });
    // Due today, stored at midnight: before "now", and still upcoming (H-10).
    const today = await assignIssue(p1.id, user.id, "due today");
    await prisma.issue.update({ where: { id: today.id }, data: { dueDate: new Date(new Date().toISOString().slice(0, 10)) } });
    await prisma.sprint.create({
      data: { projectId: p1.id, name: "Ending", status: "ACTIVE", startDate: day(-10), endDate: day(1) },
    });
    await prisma.sprint.create({
      data: { projectId: p1.id, name: "Starting", status: "PLANNED", startDate: day(5) },
    });
    await prisma.sprint.create({
      data: { projectId: p3.id, name: "Not my project", status: "PLANNED", startDate: day(2) },
    });

    const ids = await HomeService.memberProjectIds(actor);
    const items = await HomeService.upcoming(actor, ids);
    expect(items.map((i) => i.title)).toEqual(["due today", "Ending", "due in 3 days", "Starting"]);
    expect(items.find((i) => i.title === "Ending")!.href).toBe(`/projects/${p1.id}/board`);
  });
});

describe("Customize Home (BR-26, ADR-0068)", () => {
  it("saves, reads back, resets by soft delete and revives the same row", async () => {
    await reset();
    const { actor, user } = await seed("layout");
    const { HomeLayoutService } = await import("@/features/home/services/home-layout.service");

    expect(await HomeLayoutService.get(actor)).toMatchObject({ customized: false, hidden: [] });

    const rows = ["work", "summary", "day", "load", "sprint", "team", "projects", "activity"] as const;
    const saved = await HomeLayoutService.save(actor, { rows: [...rows], hidden: ["myWeek"] });
    expect(saved).toEqual({ rows: [...rows], hidden: ["myWeek"], customized: true });
    expect(await HomeLayoutService.get(actor)).toEqual(saved);

    await HomeLayoutService.reset(actor);
    const row = await prisma.homeLayout.findUnique({ where: { userId: user.id } });
    expect(row?.deletedAt).not.toBeNull();
    expect(await HomeLayoutService.get(actor)).toMatchObject({ customized: false, rows: [
      "summary", "day", "load", "sprint", "work", "team", "projects", "activity",
    ] });

    await HomeLayoutService.save(actor, { rows: [...rows], hidden: [] });
    const revived = await prisma.homeLayout.findMany({ where: { userId: user.id } });
    expect(revived).toHaveLength(1);
    expect(revived[0]!.deletedAt).toBeNull();
  });

  it("offers the team panels only to the people BR-22 allows", async () => {
    await reset();
    const { actor } = await seed("layout-gate");
    const panels = await HomeService.availablePanels(actor);
    expect(panels).not.toContain("completedByAssignee");
    expect(panels).not.toContain("teamTimesheets");
    expect(panels).toContain("approvals");
    // My Day is everyone's own (ADR-0093).
    expect(panels).toContain("myDay");
  });
});
