import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import { IssueWatchService } from "@/features/issues/services/issue-watch.service";
import { CommentService } from "@/features/comments/services/comment.service";
import { NotificationService } from "@/features/notifications/services/notification.service";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Integration — real Postgres. Watching an issue (ADR-0063, 10_notifications
// BR-1/BR-5): participants hear by default, an unwatch silences them, a
// watcher who never touched the issue hears, and mentions ignore all of it.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}

async function seed(tag: string) {
  const org = await prisma.organization.create({
    data: { name: `Org ${tag}`, domain: `${tag}.example.com` },
  });
  const user = (role: string) =>
    prisma.user.create({
      data: { organizationId: org.id, email: `${tag}-${role}@x.com`, name: `${role} ${tag}` },
    });
  const lead = await user("lead");
  const member = await user("member");
  const viewer = await user("viewer");
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: tag.toUpperCase().slice(0, 8), name: `P ${tag}`, createdBy: lead.id },
  });
  await prisma.projectMember.createMany({
    data: [
      { projectId: project.id, userId: lead.id, role: "LEAD", createdBy: lead.id },
      { projectId: project.id, userId: member.id, role: "MEMBER", createdBy: lead.id },
      { projectId: project.id, userId: viewer.id, role: "VIEWER", createdBy: lead.id },
    ],
  });
  const as = (id: string): Actor => ({ userId: id, orgRole: "MEMBER", organizationId: org.id });
  // Reporter = lead, unassigned.
  const issue = await IssueService.create(as(lead.id), project.id, {
    type: "TASK",
    title: "Watch me",
    priority: "MEDIUM",
  });
  return { org, project, issue, lead, member, viewer, as };
}

async function moveForward(actor: Actor, issueId: string, projectId: string) {
  const current = await IssueService.get(actor, issueId);
  await IssueService.transition(actor, issueId, await statusFor(projectId, "IN_PROGRESS"), current.version);
}

async function types(actor: Actor) {
  return (await NotificationService.list(actor, {})).items.map((n) => n.type);
}

beforeEach(reset);
afterAll(() => prisma.$disconnect());

describe("watching an issue (ADR-0063)", () => {
  it("counts the reporter as watching without a row, and lists the caller first", async () => {
    const { issue, lead, viewer, as } = await seed("w1");
    const before = await IssueWatchService.get(as(viewer.id), issue.id);
    expect(before).toMatchObject({ watching: false, count: 1 });
    expect(before.watchers.map((w) => w.userId)).toEqual([lead.id]);

    const after = await IssueWatchService.set(as(viewer.id), issue.id, true);
    expect(after).toMatchObject({ watching: true, count: 2 });
    expect(after.watchers[0]!.userId).toBe(viewer.id);
  });

  it("an unwatching reporter hears nothing about a status change", async () => {
    const { issue, project, lead, member, as } = await seed("w2");
    await IssueWatchService.set(as(lead.id), issue.id, false);
    await moveForward(as(member.id), issue.id, project.id);

    expect(await types(as(lead.id))).not.toContain("STATUS_CHANGED");
  });

  it("a viewer who watches hears status changes and comments", async () => {
    const { issue, project, lead, member, viewer, as } = await seed("w3");
    await IssueWatchService.set(as(viewer.id), issue.id, true);
    await moveForward(as(lead.id), issue.id, project.id);
    await CommentService.create(as(member.id), issue.id, { body: "progress" });

    const heard = await types(as(viewer.id));
    expect(heard).toContain("STATUS_CHANGED");
    expect(heard).toContain("COMMENT_ADDED");
  });

  it("commenting again does not undo an unwatch", async () => {
    const { issue, lead, member, as } = await seed("w4");
    await CommentService.create(as(member.id), issue.id, { body: "first" });
    await IssueWatchService.set(as(member.id), issue.id, false);
    await CommentService.create(as(member.id), issue.id, { body: "second" });
    await CommentService.create(as(lead.id), issue.id, { body: "reply" });

    expect(await types(as(member.id))).not.toContain("COMMENT_ADDED");
    expect((await IssueWatchService.get(as(member.id), issue.id)).watching).toBe(false);
  });

  it("a mention still reaches someone who unwatched", async () => {
    const { issue, lead, member, as } = await seed("w5");
    await IssueWatchService.set(as(lead.id), issue.id, false);
    await CommentService.create(as(member.id), issue.id, {
      body: `look @[Lead](user:${lead.id})`,
    });

    const heard = await types(as(lead.id));
    expect(heard).toContain("MENTIONED");
    expect(heard).not.toContain("COMMENT_ADDED");
  });

  it("a deactivated watcher is neither notified nor listed", async () => {
    const { issue, project, lead, viewer, as } = await seed("w6");
    await IssueWatchService.set(as(viewer.id), issue.id, true);
    await prisma.user.update({ where: { id: viewer.id }, data: { isActive: false } });
    await moveForward(as(lead.id), issue.id, project.id);

    const stored = await prisma.notification.count({ where: { userId: viewer.id } });
    expect(stored).toBe(0);
    const list = await IssueWatchService.get(as(lead.id), issue.id);
    expect(list.watchers.map((w) => w.userId)).not.toContain(viewer.id);
  });

  it("someone from another organization cannot watch", async () => {
    const { issue } = await seed("w7");
    const other = await seed("w8");
    await expect(
      IssueWatchService.set(other.as(other.lead.id), issue.id, true),
    ).rejects.toThrow();
    expect(await prisma.issueWatcher.count()).toBe(0);
  });
});
