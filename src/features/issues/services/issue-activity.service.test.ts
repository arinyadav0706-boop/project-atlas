import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";
import { ValidationError } from "@/shared/lib/errors";

vi.mock("@/features/issues/services/issue.service", () => ({
  IssueService: { assertVisible: vi.fn() },
}));
vi.mock("@/features/issues/repositories/issue-activity.repository", () => ({
  IssueActivityRepository: {
    page: vi.fn(),
    uploadNames: vi.fn(),
    users: vi.fn(),
    automationRules: vi.fn(),
    sprints: vi.fn(),
    labels: vi.fn(),
    components: vi.fn(),
    issues: vi.fn(),
  },
}));

import { IssueService } from "@/features/issues/services/issue.service";
import { IssueActivityRepository } from "@/features/issues/repositories/issue-activity.repository";
import {
  IssueActivityService,
  decodeActivityCursor,
  encodeActivityCursor,
} from "./issue-activity.service";

const repo = vi.mocked(IssueActivityRepository);
const actor: Actor = { userId: "u1", orgRole: "MEMBER", organizationId: "org" };
const at = new Date("2026-12-15T10:00:00Z");
const row = (
  over: Partial<{
    id: string;
    actorId: string | null;
    action: string;
    entityId: string;
    beforeData: unknown;
    afterData: unknown;
  }>,
) => ({
  id: "a1",
  actorId: "u1",
  action: "ISSUE_CREATED",
  entityId: "i1",
  beforeData: null,
  afterData: null,
  createdAt: at,
  ...over,
});

// Prisma types the JSON columns; the rows here are plain objects.
const pageOf = (rows: ReturnType<typeof row>[]) =>
  repo.page.mockResolvedValue(rows as never);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(IssueService.assertVisible).mockResolvedValue({
    projectId: "p1",
    role: "MEMBER",
  });
  for (const fn of [
    repo.uploadNames,
    repo.users,
    repo.automationRules,
    repo.sprints,
    repo.labels,
    repo.components,
    repo.issues,
  ]) {
    fn.mockResolvedValue([] as never);
  }
});

describe("IssueActivityService.list", () => {
  it("shows a rule as an automation, never a person (31_automations BR-3)", async () => {
    pageOf([
      row({
        actorId: "rule1",
        action: "ISSUE_STATUS_CHANGED",
        beforeData: { status: "To Do" },
        afterData: { status: "Done" },
      }),
    ]);
    repo.automationRules.mockResolvedValue([
      { id: "rule1", name: "Close on merge", deletedAt: null },
    ]);
    const page = await IssueActivityService.list(actor, "i1", { type: "all", limit: 20 });
    expect(page.items[0]).toMatchObject({
      category: "status",
      actor: { kind: "AUTOMATION", name: "Close on merge" },
      changes: [{ field: "status", from: "To Do", to: "Done" }],
    });
  });

  it("reads a status row from before custom statuses as the seeded name, not the code", async () => {
    pageOf([
      row({
        action: "ISSUE_STATUS_CHANGED",
        beforeData: { status: "IN_PROGRESS" },
        afterData: { status: "DONE" },
      }),
      row({
        id: "a2",
        action: "ISSUE_STATUS_CHANGED",
        // Since ADR-0049 the name is the project's own, even one spelled like a code.
        beforeData: { status: "DONE", category: "IN_REVIEW" },
        afterData: { status: "Shipped", category: "DONE" },
      }),
    ]);
    const page = await IssueActivityService.list(actor, "i1", { type: "all", limit: 20 });
    expect(page.items.map((i) => i.changes[0])).toEqual([
      { field: "status", from: "In Progress", to: "Done" },
      { field: "status", from: "DONE", to: "Shipped" },
    ]);
  });

  it("names what it can and says what was deleted", async () => {
    pageOf([
      row({
        id: "a3",
        action: "ISSUE_SPRINT_CHANGED",
        beforeData: { sprintId: "gone" },
        afterData: { sprintId: "s1" },
      }),
      row({
        id: "a2",
        action: "ISSUE_LABELS_SET",
        afterData: { labelIds: ["l1", "l2"] },
      }),
      row({
        id: "a1",
        action: "ATTACHMENT_DELETED",
        entityId: "f1",
        afterData: { issueId: "i1" },
      }),
    ]);
    repo.sprints.mockResolvedValue([{ id: "s1", name: "Sprint 24" }]);
    repo.labels.mockResolvedValue([{ id: "l1", name: "auth" }]);
    repo.uploadNames.mockResolvedValue([
      { entityId: "f1", afterData: { fileName: "har.log" } },
    ] as never);
    const page = await IssueActivityService.list(actor, "i1", { type: "all", limit: 20 });
    expect(page.items[0]!.changes).toEqual([
      { field: "sprint", from: "a deleted sprint", to: "Sprint 24" },
    ]);
    expect(page.items[1]!.changes).toEqual([
      { field: "labels", from: null, to: "auth, a deleted label" },
    ]);
    expect(page.items[2]).toMatchObject({ category: "files", fileName: "har.log" });
  });

  it("keeps edits in a fixed field order and never links a deleted comment", async () => {
    pageOf([
      row({
        id: "a2",
        action: "ISSUE_FIELDS_CHANGED",
        beforeData: { dueDate: null, title: "a" },
        afterData: { dueDate: "2026-12-01", title: "b" },
      }),
      row({
        id: "a1",
        action: "COMMENT_DELETED",
        entityId: "c1",
        afterData: { issueId: "i1" },
      }),
    ]);
    const page = await IssueActivityService.list(actor, "i1", { type: "all", limit: 20 });
    expect(page.items[0]!.changes.map((c) => c.field)).toEqual(["title", "dueDate"]);
    expect(page.items[1]!.commentId).toBeNull();
  });

  it("names the old and new reporter (04_issues BR-16)", async () => {
    pageOf([
      row({
        action: "ISSUE_FIELDS_CHANGED",
        beforeData: { reporterId: "u2", priority: "LOW" },
        afterData: { reporterId: "gone", priority: "HIGH" },
      }),
    ]);
    repo.users.mockResolvedValue([
      { id: "u1", name: "Arin", avatarUrl: null },
      { id: "u2", name: "Maya", avatarUrl: null },
    ]);
    const page = await IssueActivityService.list(actor, "i1", { type: "all", limit: 20 });
    expect(repo.users).toHaveBeenCalledWith("org", expect.arrayContaining(["u1", "u2", "gone"]));
    expect(page.items[0]!.changes).toEqual([
      { field: "priority", from: "LOW", to: "HIGH" },
      { field: "reporter", from: "Maya", to: "a removed user" },
    ]);
  });

  it("returns a cursor only when there is another page", async () => {
    pageOf([row({ id: "a2" }), row({ id: "a1" })]);
    const page = await IssueActivityService.list(actor, "i1", { type: "all", limit: 1 });
    expect(page.items).toHaveLength(1);
    expect(decodeActivityCursor(page.nextCursor!)).toEqual({ at, id: "a2" });
  });
});

describe("checklist lines (41_checklists BR-10)", () => {
  it("names the item by the text it had, and the subtask a conversion made", async () => {
    pageOf([
      row({
        id: "a3",
        action: "CHECKLIST_ITEM_UPDATED",
        entityId: "ci1",
        beforeData: { text: "Write tests" },
        afterData: { issueId: "i1", text: "Write unit tests" },
      }),
      row({
        id: "a2",
        action: "CHECKLIST_ITEM_CONVERTED",
        entityId: "ci2",
        afterData: { issueId: "i1", text: "Ping security", subtaskId: "s1", subtaskKey: "VWP-9" },
      }),
      row({
        id: "a1",
        action: "CHECKLIST_ITEM_CHECKED",
        entityId: "ci1",
        afterData: { issueId: "i1", text: "Write tests" },
      }),
    ]);
    const page = await IssueActivityService.list(actor, "i1", { type: "all", limit: 20 });
    expect(page.items[0]!.changes).toEqual([
      { field: "checklistItem", from: "Write tests", to: "Write unit tests" },
    ]);
    expect(page.items[1]!.changes).toEqual([
      { field: "checklistItem", from: null, to: "Ping security" },
      { field: "subtask", from: null, to: "VWP-9" },
    ]);
    expect(page.items[2]!.changes).toEqual([
      { field: "checklistItem", from: null, to: "Write tests" },
    ]);
    expect(page.items.every((i) => i.category === "other")).toBe(true);
  });
});

describe("activity cursor", () => {
  it("round-trips and rejects garbage", () => {
    const c = encodeActivityCursor({ createdAt: at, id: "x" });
    expect(decodeActivityCursor(c)).toEqual({ at, id: "x" });
    expect(() => decodeActivityCursor("bm9wZQ")).toThrow(ValidationError);
  });
});
