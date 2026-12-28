import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";

vi.mock("@/features/checklists/repositories/checklist.repository", () => ({
  ChecklistRepository: {
    findIssue: vi.fn(),
    listLive: vi.fn(),
    findById: vi.fn(),
    append: vi.fn(),
    appendMany: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    claim: vi.fn(),
    unclaim: vi.fn(),
    restore: vi.fn(),
    move: vi.fn(),
  },
}));
vi.mock("@/features/projects/services/project.service", () => ({
  ProjectService: { getContext: vi.fn(), getMemberRole: vi.fn() },
}));
vi.mock("@/features/admin/services/audit-log.service", () => ({
  AuditLogService: { record: vi.fn(), recordMany: vi.fn() },
}));
vi.mock("@/features/issues/services/issue.service", () => ({
  IssueService: { createSubtask: vi.fn() },
}));

import { ChecklistRepository } from "@/features/checklists/repositories/checklist.repository";
import { ProjectService } from "@/features/projects/services/project.service";
import { AuditLogService } from "@/features/admin/services/audit-log.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { ChecklistService } from "./checklist.service";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/shared/lib/errors";
import { MAX_CHECKLIST_ITEMS } from "@/features/checklists/validation/checklist.schemas";

// Checklists (docs/02_Modules/41_checklists.md, ADR-0094).

const repo = vi.mocked(ChecklistRepository);
const projects = vi.mocked(ProjectService);
const auditLog = vi.mocked(AuditLogService);
const issues = vi.mocked(IssueService);

const actor: Actor = { userId: "u1", orgRole: "MEMBER", organizationId: "org-1" };

function item(over: Record<string, unknown> = {}) {
  return {
    id: "ci1",
    issueId: "i1",
    text: "Write tests",
    done: false,
    position: 0,
    doneAt: null,
    deletedAt: null,
    doneBy: null,
    ...over,
  };
}

function setup(
  options: {
    role?: "VIEWER" | "MEMBER" | "LEAD" | null;
    status?: "ACTIVE" | "ARCHIVED";
    org?: string;
    type?: string;
  } = {},
) {
  const { role = "MEMBER", status = "ACTIVE", org = "org-1", type = "TASK" } = options;
  repo.findIssue.mockResolvedValue({ id: "i1", projectId: "p1", type } as never);
  projects.getContext.mockResolvedValue({
    id: "p1",
    organizationId: org,
    key: "VWP",
    name: "Platform",
    status,
    enforceTransitions: false,
  });
  projects.getMemberRole.mockResolvedValue(role);
  repo.listLive.mockResolvedValue([item()] as never);
}

const actions = () => auditLog.record.mock.calls.map(([input]) => input.action);

beforeEach(() => {
  vi.resetAllMocks();
});

describe("reading (BR-5)", () => {
  it("lets any project reader see the list, read-only for a VIEWER", async () => {
    setup({ role: "VIEWER" });
    repo.listLive.mockResolvedValue([item(), item({ id: "ci2", done: true })] as never);
    const dto = await ChecklistService.get(actor, "i1");
    expect(dto.progress).toEqual({ done: 1, total: 2 });
    expect(dto).toMatchObject({ canEdit: false, canConvert: false, max: MAX_CHECKLIST_ITEMS });
  });

  it("is read-only on an archived project, even for a LEAD", async () => {
    setup({ role: "LEAD", status: "ARCHIVED" });
    expect(await ChecklistService.get(actor, "i1")).toMatchObject({ canEdit: false });
  });

  it("offers conversion only where a subtask can live (BR-9)", async () => {
    setup({ type: "TASK" });
    expect((await ChecklistService.get(actor, "i1")).canConvert).toBe(true);
    setup({ type: "EPIC" });
    expect((await ChecklistService.get(actor, "i1")).canConvert).toBe(false);
    setup({ type: "SUBTASK" });
    expect((await ChecklistService.get(actor, "i1")).canConvert).toBe(false);
  });

  it("treats another tenant's issue as absent (F-1)", async () => {
    setup({ org: "org-2" });
    await expect(ChecklistService.get(actor, "i1")).rejects.toBeInstanceOf(NotFoundError);
    repo.findIssue.mockResolvedValue(null);
    await expect(ChecklistService.get(actor, "gone")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("lets an org admin who is not a member edit, as a LEAD (ADR-0024)", async () => {
    setup({ role: null });
    const admin: Actor = { ...actor, orgRole: "ADMIN" };
    expect((await ChecklistService.get(admin, "i1")).canEdit).toBe(true);
  });
});

describe("writing", () => {
  it("refuses a VIEWER with 403 and an archived project with 409 (BR-5)", async () => {
    setup({ role: "VIEWER" });
    await expect(ChecklistService.add(actor, "i1", { text: "x" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    setup({ status: "ARCHIVED" });
    await expect(ChecklistService.add(actor, "i1", { text: "x" })).rejects.toBeInstanceOf(
      ConflictError,
    );
    expect(repo.append).not.toHaveBeenCalled();
  });

  it("adds at the cap's mercy and audits the text (BR-3, BR-10)", async () => {
    setup();
    repo.append.mockResolvedValue(item({ id: "ci9", text: "Ship it" }) as never);
    await ChecklistService.add(actor, "i1", { text: "Ship it" });
    expect(repo.append).toHaveBeenCalledWith({
      issueId: "i1",
      text: "Ship it",
      actorId: "u1",
      max: MAX_CHECKLIST_ITEMS,
    });
    expect(auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "CHECKLIST_ITEM_ADDED",
        entityType: "ChecklistItem",
        entityId: "ci9",
        afterData: { issueId: "i1", text: "Ship it" },
      }),
    );

    repo.append.mockResolvedValue(null);
    await expect(ChecklistService.add(actor, "i1", { text: "One too many" })).rejects.toThrow(
      /at most 100 items/,
    );
  });

  it("ticks with who and when, and a repeat tick writes nothing (BR-6)", async () => {
    setup();
    repo.findById.mockResolvedValue(item() as never);
    repo.update.mockResolvedValue(item({ done: true }) as never);
    await ChecklistService.update(actor, "ci1", { done: true });
    expect(repo.update).toHaveBeenCalledWith(
      "ci1",
      expect.objectContaining({ done: true, text: undefined, actorId: "u1" }),
    );
    expect(actions()).toEqual(["CHECKLIST_ITEM_CHECKED"]);

    vi.clearAllMocks();
    repo.findById.mockResolvedValue(item({ done: true }) as never);
    await ChecklistService.update(actor, "ci1", { done: true, text: "Write tests" });
    expect(repo.update).not.toHaveBeenCalled();
    expect(auditLog.record).not.toHaveBeenCalled();
  });

  it("records an edit with the old text, and an untick as its own line", async () => {
    setup();
    repo.findById.mockResolvedValue(item({ done: true }) as never);
    repo.update.mockResolvedValue(item({ text: "Write unit tests" }) as never);
    await ChecklistService.update(actor, "ci1", { text: "Write unit tests", done: false });
    expect(actions()).toEqual(["CHECKLIST_ITEM_UPDATED", "CHECKLIST_ITEM_UNCHECKED"]);
    expect(auditLog.record.mock.calls[0]![0]).toMatchObject({
      beforeData: { text: "Write tests" },
      afterData: { issueId: "i1", text: "Write unit tests" },
    });
  });

  it("can't touch a deleted item, except to restore it", async () => {
    setup();
    repo.findById.mockResolvedValue(item({ deletedAt: new Date() }) as never);
    await expect(ChecklistService.update(actor, "ci1", { done: true })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    repo.restore.mockResolvedValue(true);
    await ChecklistService.restore(actor, "ci1");
    expect(repo.restore).toHaveBeenCalledWith({
      id: "ci1",
      issueId: "i1",
      actorId: "u1",
      max: MAX_CHECKLIST_ITEMS,
    });
    expect(actions()).toEqual(["CHECKLIST_ITEM_RESTORED"]);
  });

  it("refuses to restore into a full list (BR-3), and a live item restores to itself", async () => {
    setup();
    repo.findById.mockResolvedValue(item({ deletedAt: new Date() }) as never);
    repo.restore.mockResolvedValue(false);
    await expect(ChecklistService.restore(actor, "ci1")).rejects.toBeInstanceOf(ConflictError);

    vi.clearAllMocks();
    repo.findById.mockResolvedValue(item() as never);
    await ChecklistService.restore(actor, "ci1");
    expect(repo.restore).not.toHaveBeenCalled();
    expect(auditLog.record).not.toHaveBeenCalled();
  });

  it("deletes softly and says so (BR-8)", async () => {
    setup();
    repo.findById.mockResolvedValue(item() as never);
    await ChecklistService.remove(actor, "ci1");
    expect(repo.softDelete).toHaveBeenCalledWith("ci1", "u1", expect.any(Date));
    expect(actions()).toEqual(["CHECKLIST_ITEM_DELETED"]);
  });

  it("moves without writing history (BR-7, BR-10)", async () => {
    setup();
    repo.findById.mockResolvedValue(item() as never);
    await ChecklistService.move(actor, "ci1", { toIndex: 3 });
    expect(repo.move).toHaveBeenCalledWith({ id: "ci1", issueId: "i1", toIndex: 3, actorId: "u1" });
    expect(auditLog.record).not.toHaveBeenCalled();
  });

  it("hides another tenant's item behind a 404", async () => {
    setup({ org: "org-2" });
    repo.findById.mockResolvedValue(item() as never);
    await expect(ChecklistService.remove(actor, "ci1")).rejects.toThrow("Checklist item not found.");
  });
});

describe("adding several at once (SUB-11)", () => {
  it("adds every line in one write and audits each item in order", async () => {
    setup();
    repo.appendMany.mockResolvedValue({
      added: [
        { id: "a", text: "One", position: 1 },
        { id: "b", text: "Two", position: 2 },
      ],
      room: null,
    } as never);
    await ChecklistService.addMany(actor, "i1", { texts: ["One", "Two"] });
    expect(repo.appendMany).toHaveBeenCalledWith({
      issueId: "i1",
      texts: ["One", "Two"],
      actorId: "u1",
      max: MAX_CHECKLIST_ITEMS,
    });
    const [entries] = auditLog.recordMany.mock.calls[0]!;
    expect(entries.map((e) => [e.action, e.entityId, e.afterData])).toEqual([
      ["CHECKLIST_ITEM_ADDED", "a", { issueId: "i1", text: "One" }],
      ["CHECKLIST_ITEM_ADDED", "b", { issueId: "i1", text: "Two" }],
    ]);
  });

  it("says how much room is left when the lines don't fit, and adds nothing", async () => {
    setup();
    repo.appendMany.mockResolvedValue({ added: null, room: 1 } as never);
    await expect(ChecklistService.addMany(actor, "i1", { texts: ["A", "B"] })).rejects.toThrow(
      /room for 1 more item, and the paste has 2 lines/,
    );
    repo.appendMany.mockResolvedValue({ added: null, room: 0 } as never);
    await expect(ChecklistService.addMany(actor, "i1", { texts: ["A", "B"] })).rejects.toThrow(
      /at most 100 items/,
    );
    expect(auditLog.recordMany).not.toHaveBeenCalled();
  });

  it("refuses a VIEWER and an archived project before writing (BR-5)", async () => {
    setup({ role: "VIEWER" });
    await expect(ChecklistService.addMany(actor, "i1", { texts: ["A", "B"] })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    setup({ status: "ARCHIVED" });
    await expect(ChecklistService.addMany(actor, "i1", { texts: ["A", "B"] })).rejects.toBeInstanceOf(
      ConflictError,
    );
    expect(repo.appendMany).not.toHaveBeenCalled();
  });
});

describe("convert to subtask (BR-9)", () => {
  it("claims the item, then creates the subtask through the subtask path", async () => {
    setup();
    repo.findById.mockResolvedValue(item() as never);
    repo.claim.mockResolvedValue(true);
    issues.createSubtask.mockResolvedValue({ id: "s1", key: "VWP-9" } as never);
    const result = await ChecklistService.convert(actor, "ci1");
    expect(repo.claim).toHaveBeenCalledWith("ci1", "u1", expect.any(Date));
    expect(repo.claim.mock.invocationCallOrder[0]).toBeLessThan(issues.createSubtask.mock.invocationCallOrder[0]!);
    expect(issues.createSubtask).toHaveBeenCalledWith(actor, "i1", {
      title: "Write tests",
      priority: "MEDIUM",
    });
    expect(repo.unclaim).not.toHaveBeenCalled();
    expect(result.subtask).toEqual({ id: "s1", key: "VWP-9" });
    expect(auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "CHECKLIST_ITEM_CONVERTED",
        afterData: { issueId: "i1", text: "Write tests", subtaskId: "s1", subtaskKey: "VWP-9" },
      }),
    );
  });

  it("gives the item back when the subtask rules refuse", async () => {
    setup({ type: "EPIC" });
    repo.findById.mockResolvedValue(item() as never);
    repo.claim.mockResolvedValue(true);
    issues.createSubtask.mockRejectedValue(new ValidationError("An Epic can't parent a subtask."));
    await expect(ChecklistService.convert(actor, "ci1")).rejects.toBeInstanceOf(ValidationError);
    const claimedAt = repo.claim.mock.calls[0]![2];
    expect(repo.unclaim).toHaveBeenCalledWith("ci1", "u1", claimedAt);
    expect(auditLog.record).not.toHaveBeenCalled();
  });

  it("makes no subtask when the claim is lost: 404 if taken, 409 if ticked meanwhile", async () => {
    setup();
    repo.findById.mockResolvedValueOnce(item() as never);
    repo.findById.mockResolvedValueOnce(item({ deletedAt: new Date() }) as never);
    repo.claim.mockResolvedValue(false);
    await expect(ChecklistService.convert(actor, "ci1")).rejects.toBeInstanceOf(NotFoundError);

    repo.findById.mockResolvedValueOnce(item() as never);
    repo.findById.mockResolvedValueOnce(item({ done: true }) as never);
    await expect(ChecklistService.convert(actor, "ci1")).rejects.toBeInstanceOf(ConflictError);
    expect(issues.createSubtask).not.toHaveBeenCalled();
  });

  it("refuses a checked item, and a reader", async () => {
    setup();
    repo.findById.mockResolvedValue(item({ done: true }) as never);
    await expect(ChecklistService.convert(actor, "ci1")).rejects.toBeInstanceOf(ConflictError);
    setup({ role: "VIEWER" });
    repo.findById.mockResolvedValue(item() as never);
    await expect(ChecklistService.convert(actor, "ci1")).rejects.toBeInstanceOf(ForbiddenError);
    expect(issues.createSubtask).not.toHaveBeenCalled();
  });

  it("puts a long item's full text in the description", async () => {
    setup();
    const text = `${"step ".repeat(60)}done`;
    repo.findById.mockResolvedValue(item({ text }) as never);
    repo.claim.mockResolvedValue(true);
    issues.createSubtask.mockResolvedValue({ id: "s1", key: "VWP-9" } as never);
    await ChecklistService.convert(actor, "ci1");
    const input = issues.createSubtask.mock.calls[0]![2];
    expect(input.title.length).toBeLessThanOrEqual(200);
    expect(input.description).toBe(text);
  });
});
