import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import { CommentService } from "@/features/comments/services/comment.service";
import { formatMention } from "@/features/comments/lib/mentions";
import { NotificationService } from "@/features/notifications/services/notification.service";
import { TimesheetService } from "@/features/timesheets/services/timesheet.service";
import { TimesheetApprovalService } from "@/features/timesheets/services/timesheet-approval.service";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Integration — real Postgres. ADR-0086: a mention or comment row records its
// comment and opens it (UX-14), and a recalled week tells the approvers whose
// slots were skipped (37 BR-25a, UX-22).

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

const actorOf = (u: { id: string; orgRole: "ADMIN" | "MEMBER"; organizationId: string }): Actor => ({
  userId: u.id,
  orgRole: u.orgRole,
  organizationId: u.organizationId,
});

describe("mention and comment rows open the comment (UX-14)", () => {
  async function seed(tag: string) {
    const org = await prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
    const mk = (n: string) =>
      prisma.user.create({ data: { organizationId: org.id, email: `${n}-${tag}@x.com`, name: n } });
    const lead = await mk("Lead");
    const member = await mk("Member");
    const third = await mk("Third");
    const project = await createProjectWithStatuses({
      data: { organizationId: org.id, key: tag.toUpperCase(), name: `P ${tag}`, createdBy: lead.id },
    });
    await prisma.projectMember.createMany({
      data: [lead, member, third].map((u, n) => ({
        projectId: project.id,
        userId: u.id,
        role: n === 0 ? ("LEAD" as const) : ("MEMBER" as const),
      })),
    });
    const issue = await IssueService.create(actorOf(lead), project.id, { type: "TASK", title: "Talk", priority: "MEDIUM" });
    const thread = `/projects/${project.id}/issues/${issue.id}/comments`;
    return { project, issue, lead, member, third, thread };
  }

  const rowsOf = (userId: string) =>
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { type: true, commentId: true } });

  it("writes commentId on MENTIONED and COMMENT_ADDED; a reply opens its root's thread at the reply", async () => {
    const s = await seed("ncm");
    // Member's root comment: the reporter (lead) hears COMMENT_ADDED, Third is mentioned.
    const root = await CommentService.create(actorOf(s.member), s.issue.id, { body: `${formatMention(s.third)} look` });
    expect(await rowsOf(s.lead.id)).toEqual([{ type: "COMMENT_ADDED", commentId: root.id }]);
    expect(await rowsOf(s.third.id)).toEqual([{ type: "MENTIONED", commentId: root.id }]);
    const [third] = (await NotificationService.list(actorOf(s.third), {})).items;
    expect(third!.link).toBe(`${s.thread}/${root.id}`);

    // Lead replies, mentioning Third again; the member (a participant) hears COMMENT_ADDED.
    const reply = await CommentService.create(actorOf(s.lead), s.issue.id, {
      body: `${formatMention(s.third)} again`,
      parentCommentId: root.id,
    });
    expect((await rowsOf(s.member.id)).at(-1)).toEqual({ type: "COMMENT_ADDED", commentId: reply.id });
    const memberItems = (await NotificationService.list(actorOf(s.member), {})).items;
    expect(memberItems[0]!.link).toBe(`${s.thread}/${root.id}#comment-${reply.id}`);
    expect((await NotificationService.list(actorOf(s.third), {})).items[0]!.link).toBe(
      `${s.thread}/${root.id}#comment-${reply.id}`,
    );

    // A reply to the reply hangs off the same root (ADR-0038 §4), and so does its link.
    const nested = await CommentService.create(actorOf(s.member), s.issue.id, { body: "and", parentCommentId: reply.id });
    expect((await NotificationService.list(actorOf(s.lead), {})).items[0]!.link).toBe(
      `${s.thread}/${root.id}#comment-${nested.id}`,
    );
  });

  it("an edit that names someone new records the comment too", async () => {
    const s = await seed("nce");
    const c = await CommentService.create(actorOf(s.member), s.issue.id, { body: "plain" });
    await CommentService.update(actorOf(s.member), c.id, { body: `${formatMention(s.third)} now`, expectedVersion: c.version });
    expect(await rowsOf(s.third.id)).toEqual([{ type: "MENTIONED", commentId: c.id }]);
  });

  it("a deleted comment, and a row written before ADR-0086, open the issue", async () => {
    const s = await seed("ncd");
    const c = await CommentService.create(actorOf(s.member), s.issue.id, { body: `${formatMention(s.third)} hi` });
    await CommentService.delete(actorOf(s.member), c.id);
    await prisma.notification.create({
      data: {
        userId: s.third.id,
        type: "MENTIONED",
        entityType: "ISSUE",
        entityId: s.issue.id,
        message: `You were mentioned on ${s.issue.key}: old`,
        issueId: s.issue.id,
        projectId: s.project.id,
      },
    });
    const links = (await NotificationService.list(actorOf(s.third), {})).items.map((i) => i.link);
    expect(links).toEqual([`/projects/${s.project.id}/issues/${s.issue.id}`, `/projects/${s.project.id}/issues/${s.issue.id}`]);
  });

  it("an issue row that isn't about a comment has no commentId", async () => {
    const s = await seed("nca");
    await IssueService.update(actorOf(s.lead), s.issue.id, { assigneeId: s.member.id, expectedVersion: s.issue.version });
    expect(await rowsOf(s.member.id)).toEqual([{ type: "ASSIGNED", commentId: null }]);
  });
});

describe("a recalled week tells the skipped approvers (37 BR-25a, ADR-0086)", () => {
  let rankSeq = 0;

  async function seed(tag: string, opts: { manager: boolean }) {
    const org = await prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
    await prisma.timesheetPolicy.create({
      data: {
        organizationId: org.id,
        effectiveFrom: new Date("2000-01-03T00:00:00.000Z"),
        timezone: "UTC",
        approverRelations: ["REPORTING", "PROJECT"],
      },
    });
    const mk = (n: string, role: "ADMIN" | "MEMBER" = "MEMBER") =>
      prisma.user.create({ data: { organizationId: org.id, email: `${n}-${tag}@x.com`, name: n, orgRole: role } });
    const admin = await mk("admin", "ADMIN");
    const admin2 = await mk("admin2", "ADMIN");
    const mgr = await mk("mgr");
    const ana = await mk("Ana");
    const lee = await mk("lee");
    if (opts.manager) {
      const team = await prisma.team.create({ data: { organizationId: org.id, name: "Squad", managerId: mgr.id } });
      await prisma.teamMembership.create({ data: { teamId: team.id, userId: ana.id } });
    }
    const alpha = await createProjectWithStatuses({ data: { organizationId: org.id, key: `A${tag}`, name: "Alpha" } });
    await prisma.projectMember.createMany({
      data: [
        { projectId: alpha.id, userId: ana.id, role: "MEMBER" },
        { projectId: alpha.id, userId: lee.id, role: "LEAD" },
      ],
    });
    const issue = await prisma.issue.create({
      data: {
        projectId: alpha.id,
        key: `A${tag}-1`,
        type: "TASK",
        title: "Work",
        status: "TODO",
        statusId: await statusFor(alpha.id, "TODO"),
        priority: "MEDIUM",
        reporterId: admin.id,
        rank: `r${(rankSeq++).toString().padStart(5, "0")}`,
      },
    });
    const a = { admin: actorOf(admin), admin2: actorOf(admin2), mgr: actorOf(mgr), ana: actorOf(ana), lee: actorOf(lee) };
    const period = await TimesheetService.currentPeriodStart(a.ana);
    const row = await TimesheetService.addRow(a.ana, period, { issueId: issue.id });
    await TimesheetService.saveCell(a.ana, period, row.id!, period, { duration: 60 });
    const submitted = await TimesheetService.submit(a.ana, period, (await TimesheetService.getWeek(a.ana, period)).version);
    return { admin, admin2, mgr, ana, lee, a, period, submitted };
  }

  const recalledFor = (userId: string) => prisma.notification.count({ where: { userId, type: "TIMESHEET_RECALLED" } });

  it("notifies only the approvers still waiting, links to the week, and the link opens for them", async () => {
    const s = await seed("rn", { manager: true });
    expect(s.submitted.approvals.map((x) => [x.relation, x.approver.id]).sort()).toEqual(
      [["PROJECT", s.lee.id], ["REPORTING", s.mgr.id]].sort(),
    );
    // Lee decides first; mgr is still waiting when Ana recalls.
    const afterLee = await TimesheetApprovalService.approve(s.a.lee, s.submitted.id!);
    await TimesheetService.recall(s.a.ana, s.period, afterLee.version);

    expect(await recalledFor(s.mgr.id)).toBe(1);
    expect(await recalledFor(s.lee.id)).toBe(0);
    expect(await recalledFor(s.ana.id)).toBe(0);
    expect(await recalledFor(s.admin.id)).toBe(0);

    const [item] = (await NotificationService.list(s.a.mgr, {})).items.filter((i) => i.type === "TIMESHEET_RECALLED");
    expect(item).toMatchObject({
      entityType: "TIMESHEET",
      entityId: s.submitted.id,
      link: `/timesheets?timesheet=${s.submitted.id}`,
      issue: null,
      project: null,
    });
    expect(item!.message).toMatch(/^Ana recalled their timesheet for \d+ \w+ – \d+ \w+$/);
    // The page behind that link reads the week for a skipped slot's holder: no 404.
    const view = await TimesheetApprovalService.viewWeek(s.a.mgr, s.submitted.id!);
    expect(view.week).toMatchObject({ status: "DRAFT", permissions: { canDecide: false } });
  });

  it("honours a recipient's notifications switch (10_notifications BR-2)", async () => {
    const s = await seed("ro", { manager: true });
    await prisma.user.update({ where: { id: s.mgr.id }, data: { notificationsEnabled: false } });
    await TimesheetService.recall(s.a.ana, s.period, s.submitted.version);
    expect(await recalledFor(s.mgr.id)).toBe(0);
    expect(await recalledFor(s.lee.id)).toBe(1);
  });

  it("a stand-in admin's slot tells every admin, as submit did (ADR-0059 §6.3)", async () => {
    const s = await seed("rs", { manager: false });
    const standIn = s.submitted.approvals.find((x) => x.relation === "REPORTING")!;
    expect([s.admin.id, s.admin2.id]).toContain(standIn.approver.id);
    await TimesheetService.recall(s.a.ana, s.period, s.submitted.version);
    expect(await recalledFor(s.admin.id)).toBe(1);
    expect(await recalledFor(s.admin2.id)).toBe(1);
    expect(await recalledFor(s.lee.id)).toBe(1);
    await expect(TimesheetApprovalService.viewWeek(s.a.admin2, s.submitted.id!)).resolves.toBeTruthy();
  });
});
