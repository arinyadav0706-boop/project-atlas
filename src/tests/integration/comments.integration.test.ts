import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import { CommentService } from "@/features/comments/services/comment.service";
import { ConflictError, ForbiddenError, ValidationError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses } from "./helpers/workflow";

// Integration — real Postgres. Proves the comment write path end to end
// (08_comments.md, ADR-0016): create/list ordering + keyset, OCC edit, soft
// delete, and RBAC (author/LEAD/VIEWER).

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}

async function seed(tag: string) {
  const org = await prisma.organization.create({
    data: { name: `Org ${tag}`, domain: `${tag}.example.com` },
  });
  const lead = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: `${tag}-lead@example.com`,
      name: `Lead ${tag}`,
    },
  });
  const member = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: `${tag}-mem@example.com`,
      name: `Member ${tag}`,
    },
  });
  const viewer = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: `${tag}-view@example.com`,
      name: `Viewer ${tag}`,
    },
  });
  const project = await createProjectWithStatuses({
    data: {
      organizationId: org.id,
      key: tag.toUpperCase(),
      name: `Project ${tag}`,
      createdBy: lead.id,
    },
  });
  await prisma.projectMember.createMany({
    data: [
      { projectId: project.id, userId: lead.id, role: "LEAD", createdBy: lead.id },
      { projectId: project.id, userId: member.id, role: "MEMBER", createdBy: lead.id },
      { projectId: project.id, userId: viewer.id, role: "VIEWER", createdBy: lead.id },
    ],
  });
  const asLead: Actor = { userId: lead.id, orgRole: "MEMBER", organizationId: org.id };
  const asMember: Actor = {
    userId: member.id,
    orgRole: "MEMBER",
    organizationId: org.id,
  };
  const asViewer: Actor = {
    userId: viewer.id,
    orgRole: "MEMBER",
    organizationId: org.id,
  };
  const issue = await IssueService.create(asLead, project.id, {
    type: "TASK",
    title: "Discuss me",
    priority: "MEDIUM",
  });
  return { org, project, issue, asLead, asMember, asViewer };
}

beforeEach(reset);
afterAll(() => prisma.$disconnect());

describe("Comments integration", () => {
  it("creates and lists comments oldest-first", async () => {
    const { issue, asMember } = await seed("c1");
    await CommentService.create(asMember, issue.id, { body: "first" });
    await CommentService.create(asMember, issue.id, { body: "second" });

    const page = await CommentService.list(asMember, issue.id, {});
    expect(page.items.map((c) => c.body)).toEqual(["first", "second"]);
    expect(page.canComment).toBe(true);
  });

  it("keyset-paginates a long thread", async () => {
    const { issue, asMember } = await seed("pg");
    for (let n = 0; n < 5; n++)
      await CommentService.create(asMember, issue.id, { body: `n${n}` });

    const first = await CommentService.list(asMember, issue.id, { take: 2 });
    expect(first.items.map((c) => c.body)).toEqual(["n0", "n1"]);
    const second = await CommentService.list(asMember, issue.id, {
      take: 2,
      cursor: first.nextCursor!,
    });
    expect(second.items.map((c) => c.body)).toEqual(["n2", "n3"]);
  });

  it("opens a long thread at its newest comments and pages back to the first", async () => {
    const { issue, asMember } = await seed("nw");
    for (let n = 0; n < 5; n++)
      await CommentService.create(asMember, issue.id, { body: `n${n}` });

    const latest = await CommentService.list(asMember, issue.id, {
      take: 2,
      order: "newest",
    });
    // Reads top to bottom like any conversation; only WHICH page comes first changes.
    expect(latest.items.map((c) => c.body)).toEqual(["n3", "n4"]);
    expect(latest.totalCount).toBe(5);
    const earlier = await CommentService.list(asMember, issue.id, {
      take: 2,
      order: "newest",
      cursor: latest.nextCursor!,
    });
    expect(earlier.items.map((c) => c.body)).toEqual(["n1", "n2"]);
    const first = await CommentService.list(asMember, issue.id, {
      take: 2,
      order: "newest",
      cursor: earlier.nextCursor!,
    });
    expect(first.items.map((c) => c.body)).toEqual(["n0"]);
    expect(first.nextCursor).toBeNull();
  });

  it("skips nothing when the comment a page ended on is deleted before the next page", async () => {
    const { issue, asMember } = await seed("cd");
    for (let n = 0; n < 5; n++)
      await CommentService.create(asMember, issue.id, { body: `n${n}` });

    for (const order of ["oldest", "newest"] as const) {
      const page = await CommentService.list(asMember, issue.id, { take: 2, order });
      await CommentService.delete(asMember, page.nextCursor!);
      const next = await CommentService.list(asMember, issue.id, {
        take: 1,
        order,
        cursor: page.nextCursor!,
      });
      expect(next.items.map((c) => c.body)).toEqual(["n2"]);
    }
  });

  it("edits the author's own comment and sets editedAt; stale edit → 409", async () => {
    const { issue, asMember } = await seed("ed");
    const c = await CommentService.create(asMember, issue.id, { body: "typo" });

    const edited = await CommentService.update(asMember, c.id, {
      body: "fixed",
      expectedVersion: c.version,
    });
    expect(edited.body).toBe("fixed");
    expect(edited.editedAt).not.toBeNull();
    expect(edited.version).toBe(c.version + 1);

    // A stale edit at the old version is rejected.
    await expect(
      CommentService.update(asMember, c.id, {
        body: "again",
        expectedVersion: c.version,
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("lets a LEAD delete another member's comment; a MEMBER cannot", async () => {
    const { issue, asMember, asLead, asViewer } = await seed("del");
    const c = await CommentService.create(asMember, issue.id, { body: "moderate me" });

    // A different member (viewer here is not the author and not lead) is forbidden.
    await expect(CommentService.delete(asViewer, c.id)).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    await CommentService.delete(asLead, c.id);
    const page = await CommentService.list(asMember, issue.id, {});
    expect(page.items).toHaveLength(0); // soft-deleted, excluded
  });

  it("counts every visible comment, replies included, for the tab (04_issues BR-15a)", async () => {
    const { issue, asMember, asLead } = await seed("cnt");
    const root = await CommentService.create(asMember, issue.id, { body: "root" });
    const r1 = await CommentService.create(asMember, issue.id, {
      body: "reply one",
      parentCommentId: root.id,
    });
    await CommentService.create(asLead, issue.id, { body: "reply two", parentCommentId: root.id });
    await CommentService.create(asLead, issue.id, { body: "another root" });

    let page = await CommentService.list(asMember, issue.id, {});
    expect(page.totalCount).toBe(2);
    expect(page.allCount).toBe(4);

    await CommentService.delete(asMember, r1.id);
    page = await CommentService.list(asMember, issue.id, {});
    expect(page.allCount).toBe(3);

    // A reply under a deleted root isn't shown, so it isn't counted.
    await CommentService.delete(asLead, root.id);
    page = await CommentService.list(asMember, issue.id, {});
    expect(page.totalCount).toBe(1);
    expect(page.allCount).toBe(1);
  });

  it("forbids a VIEWER from commenting", async () => {
    const { issue, asViewer } = await seed("vw");
    await expect(
      CommentService.create(asViewer, issue.id, { body: "nope" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});

// ADR-0062 / 08_comments BR-10: the real conditional update, not a mock of it.
describe("Files on comments integration", () => {
  // A plain issue attachment, as the paperclip's upload would leave it.
  function upload(issueId: string, uploadedById: string, fileName = "har.log") {
    return prisma.attachment.create({
      data: {
        issueId,
        uploadedById,
        fileName,
        storageKey: `attachments/${issueId}/${fileName}`,
        mimeType: "text/plain",
        sizeBytes: 1800,
        createdBy: uploadedById,
      },
    });
  }

  it("links the author's files and returns them on create, list and thread", async () => {
    const { issue, asMember } = await seed("fl");
    const a = await upload(issue.id, asMember.userId, "a.log");
    const b = await upload(issue.id, asMember.userId, "b.log");

    const root = await CommentService.create(asMember, issue.id, {
      body: "logs",
      attachmentIds: [a.id, b.id, a.id],
    });
    expect(root.attachments.map((f) => f.fileName)).toEqual(["a.log", "b.log"]);

    const r = await upload(issue.id, asMember.userId, "r.log");
    await CommentService.create(asMember, issue.id, {
      body: "reply",
      parentCommentId: root.id,
      attachmentIds: [r.id],
    });

    const page = await CommentService.list(asMember, issue.id, {});
    expect(page.items[0]!.attachments.map((f) => f.id)).toEqual([a.id, b.id]);
    expect(page.items[0]!.replies[0]!.attachments.map((f) => f.id)).toEqual([r.id]);
    const thread = await CommentService.thread(asMember, root.id, {});
    expect(thread.replies[0]!.attachments.map((f) => f.id)).toEqual([r.id]);
  });

  it("rejects another uploader's, another issue's, a deleted or an already-linked file, linking nothing", async () => {
    const { project, issue, asMember, asLead } = await seed("fr");
    const other = await IssueService.create(asLead, project.id, {
      type: "TASK",
      title: "Elsewhere",
      priority: "MEDIUM",
    });
    const mine = await upload(issue.id, asMember.userId, "mine.log");
    const leads = await upload(issue.id, asLead.userId, "lead.log");
    const elsewhere = await upload(other.id, asMember.userId, "else.log");
    const gone = await upload(issue.id, asMember.userId, "gone.log");
    await prisma.attachment.update({
      where: { id: gone.id },
      data: { deletedAt: new Date() },
    });
    const taken = await upload(issue.id, asMember.userId, "taken.log");
    await CommentService.create(asMember, issue.id, {
      body: "first",
      attachmentIds: [taken.id],
    });

    for (const bad of [leads, elsewhere, gone, taken]) {
      await expect(
        CommentService.create(asMember, issue.id, {
          body: "second",
          attachmentIds: [mine.id, bad.id],
        }),
      ).rejects.toBeInstanceOf(ValidationError);
    }

    // Rolled back whole: no second comment, and the good file is still free.
    expect(await prisma.comment.count({ where: { issueId: issue.id } })).toBe(1);
    const still = await prisma.attachment.findUniqueOrThrow({ where: { id: mine.id } });
    expect(still.commentId).toBeNull();
  });

  it("lets exactly one of two racing posts claim the same file", async () => {
    const { issue, asMember } = await seed("rc");
    const f = await upload(issue.id, asMember.userId);

    const results = await Promise.allSettled([
      CommentService.create(asMember, issue.id, { body: "one", attachmentIds: [f.id] }),
      CommentService.create(asMember, issue.id, { body: "two", attachmentIds: [f.id] }),
    ]);

    const won = results.filter((r) => r.status === "fulfilled");
    const lost = results.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected",
    );
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect(lost[0]!.reason).toBeInstanceOf(ValidationError);
    expect(await prisma.comment.count({ where: { issueId: issue.id } })).toBe(1);
    const row = await prisma.attachment.findUniqueOrThrow({ where: { id: f.id } });
    const winner = await prisma.comment.findFirstOrThrow({
      where: { issueId: issue.id },
    });
    expect(row.commentId).toBe(winner.id);
  });

  it("deleting a root unlinks its files and its replies' files, which stay on the issue", async () => {
    const { issue, asMember } = await seed("fd");
    const a = await upload(issue.id, asMember.userId, "a.log");
    const r = await upload(issue.id, asMember.userId, "r.log");
    const root = await CommentService.create(asMember, issue.id, {
      body: "x",
      attachmentIds: [a.id],
    });
    await CommentService.create(asMember, issue.id, {
      body: "y",
      parentCommentId: root.id,
      attachmentIds: [r.id],
    });

    await CommentService.delete(asMember, root.id);

    const rows = await prisma.attachment.findMany({
      where: { id: { in: [a.id, r.id] } },
      select: { commentId: true, deletedAt: true },
    });
    expect(rows).toEqual([
      { commentId: null, deletedAt: null },
      { commentId: null, deletedAt: null },
    ]);
  });
});
