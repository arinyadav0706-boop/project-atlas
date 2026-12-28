import type { Actor } from "@/shared/types/actor";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/shared/lib/errors";
import { canWriteContent, elevate } from "@/features/authorization/permission";
import { ProjectService } from "@/features/projects/services/project.service";
import { AuditLogService } from "@/features/admin/services/audit-log.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { SUBTASK_PARENT_TYPES } from "@/features/issues/types/issue.types";
import { ChecklistRepository } from "@/features/checklists/repositories/checklist.repository";
import { MAX_CHECKLIST_ITEMS } from "@/features/checklists/validation/checklist.schemas";
import type {
  CreateChecklistItemInput,
  CreateChecklistItemsInput,
  MoveChecklistItemInput,
  UpdateChecklistItemInput,
} from "@/features/checklists/validation/checklist.schemas";
import { subtaskFromText } from "@/features/checklists/lib/subtask-title";
import type {
  ChecklistConvertDto,
  ChecklistDto,
  ChecklistItemDto,
} from "@/features/checklists/types/checklist.types";

// Business rules: docs/02_Modules/41_checklists.md (ADR-0094).
//
// Permissions are issue edit, verbatim (BR-5), checked here on every write.
// Every write answers with the whole list, so the client never has to guess
// where a move or a restore left things.

type ItemRow = NonNullable<Awaited<ReturnType<typeof ChecklistRepository.findById>>>;

interface IssueContext {
  issueId: string;
  organizationId: string;
  canWrite: boolean;
  archived: boolean;
  canParentSubtask: boolean;
}

function toItemDto(row: ItemRow): ChecklistItemDto {
  return {
    id: row.id,
    text: row.text,
    done: row.done,
    position: row.position,
    doneBy: row.doneBy,
    doneAt: row.doneAt ? row.doneAt.toISOString() : null,
  };
}

/** The audit row every checklist change writes (BR-10). */
function audit(
  ctx: IssueContext,
  actor: Actor,
  action: string,
  item: { id: string; text: string },
  extra: { before?: Record<string, unknown>; after?: Record<string, unknown> } = {},
) {
  return AuditLogService.record(auditEntry(ctx, actor, action, item, extra));
}

function auditEntry(
  ctx: IssueContext,
  actor: Actor,
  action: string,
  item: { id: string; text: string },
  extra: { before?: Record<string, unknown>; after?: Record<string, unknown> } = {},
) {
  return {
    organizationId: ctx.organizationId,
    actorId: actor.userId,
    action,
    entityType: "ChecklistItem",
    entityId: item.id,
    ...(extra.before ? { beforeData: extra.before } : {}),
    // `issueId` puts the row in the issue's Activity (ADR-0061); the text is a
    // snapshot, so the line still reads right after the item changes or goes.
    afterData: { issueId: ctx.issueId, text: item.text, ...extra.after },
  };
}

export const ChecklistService = {
  /** BR-5: anyone who can see the issue reads its checklist. */
  async get(actor: Actor, issueId: string): Promise<ChecklistDto> {
    const ctx = await this.context(actor, issueId);
    return this.dto(ctx);
  },

  async add(actor: Actor, issueId: string, input: CreateChecklistItemInput): Promise<ChecklistDto> {
    const ctx = await this.context(actor, issueId);
    this.assertWrite(ctx);
    const row = await ChecklistRepository.append({
      issueId,
      text: input.text,
      actorId: actor.userId,
      max: MAX_CHECKLIST_ITEMS,
    });
    if (!row) throw this.full();
    await audit(ctx, actor, "CHECKLIST_ITEM_ADDED", row);
    return this.dto(ctx);
  },

  /**
   * Several items at the end, in order, in one request (SUB-11): a multi-line
   * paste. All or none against the cap (BR-3); one Activity line per item, as
   * if each had been added alone (BR-10).
   */
  async addMany(
    actor: Actor,
    issueId: string,
    input: CreateChecklistItemsInput,
  ): Promise<ChecklistDto> {
    const ctx = await this.context(actor, issueId);
    this.assertWrite(ctx);
    const { added, room } = await ChecklistRepository.appendMany({
      issueId,
      texts: input.texts,
      actorId: actor.userId,
      max: MAX_CHECKLIST_ITEMS,
    });
    if (!added) throw this.noRoom(room, input.texts.length);
    await AuditLogService.recordMany(
      added.map((row) => auditEntry(ctx, actor, "CHECKLIST_ITEM_ADDED", row)),
    );
    return this.dto(ctx);
  },

  /** Edit text and/or tick (BR-4, BR-6). A change to nothing writes nothing. */
  async update(actor: Actor, itemId: string, input: UpdateChecklistItemInput): Promise<ChecklistDto> {
    const { item, ctx } = await this.liveItem(actor, itemId);
    this.assertWrite(ctx);
    const text = input.text !== undefined && input.text !== item.text ? input.text : undefined;
    const done = input.done !== undefined && input.done !== item.done ? input.done : undefined;
    if (text === undefined && done === undefined) return this.dto(ctx);

    const row = await ChecklistRepository.update(itemId, {
      text,
      done,
      actorId: actor.userId,
      now: new Date(),
    });
    if (text !== undefined) {
      await audit(ctx, actor, "CHECKLIST_ITEM_UPDATED", row, { before: { text: item.text } });
    }
    if (done !== undefined) {
      await audit(ctx, actor, done ? "CHECKLIST_ITEM_CHECKED" : "CHECKLIST_ITEM_UNCHECKED", row);
    }
    return this.dto(ctx);
  },

  /** Soft delete (BR-8); the client offers Undo, which is `restore`. */
  async remove(actor: Actor, itemId: string): Promise<ChecklistDto> {
    const { item, ctx } = await this.liveItem(actor, itemId);
    this.assertWrite(ctx);
    await ChecklistRepository.softDelete(itemId, actor.userId, new Date());
    await audit(ctx, actor, "CHECKLIST_ITEM_DELETED", item);
    return this.dto(ctx);
  },

  /** Undo a delete, back in its old place (BR-8), within the cap (BR-3). */
  async restore(actor: Actor, itemId: string): Promise<ChecklistDto> {
    const item = await ChecklistRepository.findById(itemId);
    if (!item) throw new NotFoundError("Checklist item not found.");
    const ctx = await this.context(actor, item.issueId, "Checklist item not found.");
    this.assertWrite(ctx);
    // Already live (a double-clicked Undo): the answer is the list as it is.
    if (!item.deletedAt) return this.dto(ctx);
    const restored = await ChecklistRepository.restore({
      id: itemId,
      issueId: item.issueId,
      actorId: actor.userId,
      max: MAX_CHECKLIST_ITEMS,
    });
    if (!restored) throw this.full();
    await audit(ctx, actor, "CHECKLIST_ITEM_RESTORED", item);
    return this.dto(ctx);
  },

  /**
   * Reorder (BR-7). Deliberately unaudited (BR-10): "moved item 4 above item
   * 2" informs nobody, and drag-sorting would bury the history that matters.
   */
  async move(actor: Actor, itemId: string, input: MoveChecklistItemInput): Promise<ChecklistDto> {
    const { item, ctx } = await this.liveItem(actor, itemId);
    this.assertWrite(ctx);
    await ChecklistRepository.move({
      id: itemId,
      issueId: item.issueId,
      toIndex: input.toIndex,
      actorId: actor.userId,
    });
    return this.dto(ctx);
  },

  /**
   * Turn an item into a subtask (BR-9).
   *
   * Through `IssueService.createSubtask`, so every subtask rule — the cap,
   * required fields, the parent's sprint, the parent's type, RBAC — applies
   * without being restated here.
   *
   * The item is claimed first — removed only if still live and unchecked — so
   * two concurrent converts can't both make a subtask from it; the loser gets
   * a 404, as for any item already gone. If the subtask then fails, the claim
   * is given back, so the item is never lost (ADR-0094 §9).
   */
  async convert(actor: Actor, itemId: string): Promise<ChecklistConvertDto> {
    const { item, ctx } = await this.liveItem(actor, itemId);
    this.assertWrite(ctx);
    if (item.done) throw this.checked();
    const claimedAt = new Date();
    if (!(await ChecklistRepository.claim(itemId, actor.userId, claimedAt))) {
      // Ticked between the read and the claim, or taken by another request.
      const now = await ChecklistRepository.findById(itemId);
      if (now && !now.deletedAt && now.done) throw this.checked();
      throw new NotFoundError("Checklist item not found.");
    }
    let subtask: Awaited<ReturnType<typeof IssueService.createSubtask>>;
    try {
      subtask = await IssueService.createSubtask(actor, ctx.issueId, {
        ...subtaskFromText(item.text),
        priority: "MEDIUM",
      });
    } catch (error) {
      await ChecklistRepository.unclaim(itemId, actor.userId, claimedAt);
      throw error;
    }
    await audit(ctx, actor, "CHECKLIST_ITEM_CONVERTED", item, {
      after: { subtaskId: subtask.id, subtaskKey: subtask.key },
    });
    return { subtask: { id: subtask.id, key: subtask.key }, checklist: await this.dto(ctx) };
  },

  // ── shared ────────────────────────────────────────────────────────────────

  async dto(ctx: IssueContext): Promise<ChecklistDto> {
    const rows = await ChecklistRepository.listLive(ctx.issueId);
    const canEdit = ctx.canWrite && !ctx.archived;
    return {
      issueId: ctx.issueId,
      items: rows.map(toItemDto),
      progress: { done: rows.filter((r) => r.done).length, total: rows.length },
      canEdit,
      canConvert: canEdit && ctx.canParentSubtask,
      max: MAX_CHECKLIST_ITEMS,
    };
  },

  /** The issue must be live, in this tenant; resolves the caller's rights on it. */
  async context(actor: Actor, issueId: string, notFound = "Issue not found."): Promise<IssueContext> {
    const issue = await ChecklistRepository.findIssue(issueId);
    if (!issue) throw new NotFoundError(notFound);
    const project = await ProjectService.getContext(issue.projectId);
    // Another tenant's issue is indistinguishable from absent (F-1).
    if (!project || project.organizationId !== actor.organizationId) {
      throw new NotFoundError(notFound);
    }
    const role = elevate(actor, await ProjectService.getMemberRole(issue.projectId, actor.userId));
    return {
      issueId: issue.id,
      organizationId: project.organizationId,
      canWrite: canWriteContent(role),
      archived: project.status === "ARCHIVED",
      canParentSubtask: (SUBTASK_PARENT_TYPES as readonly string[]).includes(issue.type),
    };
  },

  async liveItem(actor: Actor, itemId: string): Promise<{ item: ItemRow; ctx: IssueContext }> {
    const item = await ChecklistRepository.findById(itemId);
    if (!item || item.deletedAt) throw new NotFoundError("Checklist item not found.");
    const ctx = await this.context(actor, item.issueId, "Checklist item not found.");
    return { item, ctx };
  },

  /** BR-5, in the order issue edit checks them: role first, then archived. */
  assertWrite(ctx: IssueContext): void {
    if (!ctx.canWrite) {
      throw new ForbiddenError("You need to be a project member to edit this checklist.");
    }
    if (ctx.archived) throw new ConflictError("Archived projects are read-only.");
  },

  checked(): ConflictError {
    return new ConflictError(
      "A checked item is finished work. Uncheck it first if it needs its own subtask.",
    );
  },

  /** A paste that won't fit (SUB-11): nothing was added, and how much would. */
  noRoom(room: number, asked: number): ConflictError {
    if (room === 0) return this.full();
    return new ConflictError(
      `This checklist has room for ${room} more ${room === 1 ? "item" : "items"}, and the paste has ${asked} lines, so nothing was added. A checklist holds at most ${MAX_CHECKLIST_ITEMS} items; anything bigger belongs in subtasks.`,
    );
  },

  full(): ConflictError {
    return new ConflictError(
      `A checklist holds at most ${MAX_CHECKLIST_ITEMS} items. Anything bigger belongs in subtasks.`,
    );
  },
};
