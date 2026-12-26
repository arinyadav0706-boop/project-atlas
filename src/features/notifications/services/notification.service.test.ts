import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";

vi.mock("@/features/notifications/repositories/notification.repository", () => ({
  NotificationRepository: {
    listByUser: vi.fn(),
    unreadCount: vi.fn(),
    actorsByIds: vi.fn(),
    summary: vi.fn(),
    createMany: vi.fn(),
    enabledRecipients: vi.fn(),
    markRead: vi.fn(),
    markAllRead: vi.fn(),
  },
}));
vi.mock("@/features/issues/repositories/issue.repository", () => ({
  IssueRepository: { findProjectIdsByIds: vi.fn() },
}));

import { NotificationRepository } from "@/features/notifications/repositories/notification.repository";
import { IssueRepository } from "@/features/issues/repositories/issue.repository";
import { NotificationService, detailOf } from "./notification.service";

const repo = vi.mocked(NotificationRepository);
const issues = vi.mocked(IssueRepository);
const actor: Actor = { userId: "actor-1", orgRole: "MEMBER", organizationId: "org-1" };

beforeEach(() => {
  vi.resetAllMocks();
  repo.enabledRecipients.mockImplementation(async (ids: string[]) => ids);
  repo.createMany.mockResolvedValue({ count: 0 } as never);
  repo.actorsByIds.mockResolvedValue([]);
  issues.findProjectIdsByIds.mockResolvedValue([{ id: "i-1", projectId: "p-1" }] as never);
});

describe("fan-out", () => {
  it("dedupes recipients, drops the actor and empties, filters enabled", async () => {
    repo.enabledRecipients.mockResolvedValue(["u2"]); // pretend u3 disabled
    await NotificationService.commentPosted(actor, {
      issueId: "i-1",
      issueKey: "ENG-1",
      commentId: "c-1",
      preview: "hello",
      mentionedIds: [],
      participantIds: ["actor-1", "u2", "u2", null, undefined, "u3"],
    });
    // actor + null/undefined removed, u2 deduped → candidates [u2, u3]
    expect(repo.enabledRecipients).toHaveBeenCalledWith(["u2", "u3"]);
    expect(repo.createMany).toHaveBeenCalledTimes(1);
    const rows = repo.createMany.mock.calls[0]![0];
    expect(rows).toEqual([
      expect.objectContaining({ userId: "u2", type: "COMMENT_ADDED", entityId: "i-1" }),
    ]);
  });

  it("records the issue and its project on each row (ADR-0076)", async () => {
    await NotificationService.issueAssigned(actor, {
      issueId: "i-1",
      issueKey: "ENG-1",
      issueTitle: "x",
      assigneeId: "u2",
    });
    expect(repo.createMany.mock.calls[0]![0]).toEqual([
      expect.objectContaining({ issueId: "i-1", projectId: "p-1" }),
    ]);
  });

  it("leaves both null for a timesheet, and for an issue that is gone", async () => {
    await NotificationService.timesheetApproved(actor, {
      timesheetId: "t-1",
      ownerId: "u2",
      periodLabel: "1–7 Dec",
    });
    issues.findProjectIdsByIds.mockResolvedValue([]);
    await NotificationService.issueAssigned(actor, {
      issueId: "i-gone",
      issueKey: "ENG-9",
      issueTitle: "x",
      assigneeId: "u2",
    });
    for (const call of repo.createMany.mock.calls) {
      expect(call[0]).toEqual([expect.objectContaining({ issueId: null, projectId: null })]);
    }
    expect(issues.findProjectIdsByIds).toHaveBeenCalledTimes(1);
  });

  it("records the comment on mention and comment rows only (ADR-0086)", async () => {
    await NotificationService.commentPosted(actor, {
      issueId: "i-1",
      issueKey: "ENG-1",
      commentId: "c-1",
      preview: "hello",
      mentionedIds: ["u2"],
      participantIds: ["u3"],
    });
    await NotificationService.issueAssigned(actor, { issueId: "i-1", issueKey: "ENG-1", issueTitle: "x", assigneeId: "u4" });
    expect(repo.createMany.mock.calls.map((c) => c[0][0])).toEqual([
      expect.objectContaining({ type: "MENTIONED", commentId: "c-1" }),
      expect.objectContaining({ type: "COMMENT_ADDED", commentId: "c-1" }),
      expect.objectContaining({ type: "ASSIGNED", commentId: null }),
    ]);
  });

  it("tells the skipped approvers a week was recalled (ADR-0086)", async () => {
    await NotificationService.timesheetRecalled(actor, {
      timesheetId: "t-1",
      approverIds: ["u2", "actor-1"],
      ownerName: "Ana",
      periodLabel: "1 Dec – 7 Dec",
    });
    expect(repo.createMany.mock.calls[0]![0]).toEqual([
      expect.objectContaining({
        userId: "u2",
        type: "TIMESHEET_RECALLED",
        entityType: "TIMESHEET",
        entityId: "t-1",
        message: "Ana recalled their timesheet for 1 Dec – 7 Dec",
        issueId: null,
        commentId: null,
      }),
    ]);
  });

  it("issueAssigned is a no-op when there's no assignee", async () => {
    await NotificationService.issueAssigned(actor, {
      issueId: "i-1",
      issueKey: "ENG-1",
      issueTitle: "x",
      assigneeId: null,
    });
    expect(repo.enabledRecipients).not.toHaveBeenCalled();
    expect(repo.createMany).not.toHaveBeenCalled();
  });

  it("does not create when all recipients are filtered out", async () => {
    repo.enabledRecipients.mockResolvedValue([]);
    await NotificationService.issueStatusChanged(actor, {
      issueId: "i-1",
      issueKey: "ENG-1",
      status: "DONE",
      recipientIds: ["u9"],
    });
    expect(repo.createMany).not.toHaveBeenCalled();
  });
});

describe("list", () => {
  it("paginates, resolves issue links, and returns the unread count", async () => {
    const base = {
      type: "ASSIGNED",
      entityType: "ISSUE",
      message: "m",
      isRead: false,
      createdBy: "u7",
      issue: { id: "i-1", key: "ENG-1", title: "Fix it", projectId: "p-1", deletedAt: null },
      project: { id: "p-1", key: "ENG", name: "Engine" },
    };
    // take defaults to 20; return 21 rows so hasMore is true.
    const rows = Array.from({ length: 21 }, (_, n) => ({
      ...base,
      id: `n-${n}`,
      entityId: "i-1",
      createdAt: new Date(2026, 0, 1, 0, 0, 21 - n),
    }));
    repo.listByUser.mockResolvedValue(rows as never);
    repo.unreadCount.mockResolvedValue(5);
    repo.actorsByIds.mockResolvedValue([{ id: "u7", name: "Priya", avatarUrl: null }]);

    const out = await NotificationService.list(actor, {});
    expect(out.items).toHaveLength(20);
    expect(out.nextCursor).not.toBeNull();
    expect(out.unreadCount).toBe(5);
    expect(out.items[0]!.link).toBe("/projects/p-1/issues/i-1");
    expect(out.items[0]!.actor).toEqual({ id: "u7", name: "Priya", avatarUrl: null });
    expect(out.items[0]!.issue).toEqual({ id: "i-1", key: "ENG-1", title: "Fix it" });
    expect(repo.actorsByIds).toHaveBeenCalledWith(["u7"]);
  });

  it("a deleted issue keeps the row but loses its link and issue", async () => {
    repo.listByUser.mockResolvedValue([
      {
        id: "n-1",
        type: "ASSIGNED",
        entityType: "ISSUE",
        entityId: "i-1",
        message: "You were assigned ENG-1: Fix it",
        isRead: true,
        createdAt: new Date(),
        createdBy: null,
        issue: { id: "i-1", key: "ENG-1", title: "Fix it", projectId: "p-1", deletedAt: new Date() },
        project: { id: "p-1", key: "ENG", name: "Engine" },
      },
    ] as never);
    repo.unreadCount.mockResolvedValue(0);
    const [item] = (await NotificationService.list(actor, {})).items;
    expect(item!.link).toBeNull();
    expect(item!.issue).toBeNull();
    expect(item!.actor).toBeNull();
  });

  it("opens the comment a row names; a reply inside its root's thread (ADR-0086)", async () => {
    const row = (id: string, comment: { id: string; parentCommentId: string | null; deletedAt: Date | null } | null) => ({
      id,
      type: "MENTIONED",
      entityType: "ISSUE",
      entityId: "i-1",
      message: "You were mentioned on ENG-1: hi",
      isRead: false,
      createdAt: new Date(),
      createdBy: null,
      issue: { id: "i-1", key: "ENG-1", title: "Fix it", projectId: "p-1", deletedAt: null },
      project: { id: "p-1", key: "ENG", name: "Engine" },
      comment,
    });
    repo.listByUser.mockResolvedValue([
      row("root", { id: "c-1", parentCommentId: null, deletedAt: null }),
      row("reply", { id: "c-2", parentCommentId: "c-1", deletedAt: null }),
      row("deleted", { id: "c-3", parentCommentId: null, deletedAt: new Date() }),
      row("older", null),
    ] as never);
    repo.unreadCount.mockResolvedValue(0);
    const links = (await NotificationService.list(actor, {})).items.map((i) => i.link);
    expect(links).toEqual([
      "/projects/p-1/issues/i-1/comments/c-1",
      "/projects/p-1/issues/i-1/comments/c-1#comment-c-2",
      "/projects/p-1/issues/i-1",
      "/projects/p-1/issues/i-1",
    ]);
  });

  it("passes the Inbox filter through", async () => {
    repo.listByUser.mockResolvedValue([]);
    repo.unreadCount.mockResolvedValue(0);
    await NotificationService.list(actor, {
      view: "mentions",
      projectIds: ["p-1"],
      since: "2026-12-01T00:00:00.000Z",
    });
    expect(repo.listByUser).toHaveBeenCalledWith("actor-1", null, 20, {
      view: "mentions",
      projectIds: ["p-1"],
      since: new Date("2026-12-01T00:00:00.000Z"),
    });
  });
});

describe("summary", () => {
  it("counts the tabs from the window and unread from everything", async () => {
    repo.unreadCount.mockResolvedValue(9);
    repo.summary.mockResolvedValue({
      byType: [
        { type: "ASSIGNED", count: 3 },
        { type: "MENTIONED", count: 2 },
        { type: "STATUS_CHANGED", count: 6 },
      ],
      byProject: [
        { id: "p-2", key: "B", name: "Beta", count: 2 },
        { id: "p-1", key: "A", name: "Alpha", count: 7 },
      ],
    } as never);
    const out = await NotificationService.summary(actor, "2026-12-01T00:00:00.000Z");
    expect(out.views).toEqual({ all: 11, unread: 9, mentions: 2, assigned: 3 });
    expect(out.byProject.map((p) => p.id)).toEqual(["p-1", "p-2"]);
  });
});

describe("detailOf", () => {
  it("reads back the one fact our own templates put in the message", () => {
    expect(detailOf("MENTIONED", "You were mentioned on ENG-1: can you look?")).toBe("can you look?");
    expect(detailOf("COMMENT_ADDED", "New comment on ENG-1: a: b")).toBe("a: b");
    expect(detailOf("STATUS_CHANGED", "ENG-1 moved to In Review")).toBe("In Review");
    expect(detailOf("UNBLOCKED", "ENG-2 is done — ENG-1 is no longer blocked: x")).toBe("ENG-2");
    expect(detailOf("ASSIGNED", "You were assigned ENG-1: x")).toBeNull();
    expect(detailOf("MENTIONED", "something else")).toBeNull();
  });
});
