import { prisma } from "@/shared/lib/db";
import type { Prisma } from "@prisma/client";

// Checklist items (ADR-0094). Prisma lives only in `*.repository.ts`
// (Feature Architecture §4).
//
// Every write that depends on the list's current shape — the cap, the next
// position, a move — runs in one transaction that first locks the issue row.
// That serialises writes per issue (never across issues), which is what makes
// the 100-item cap exact and keeps positions dense under concurrent use.

const itemSelect = {
  id: true,
  issueId: true,
  text: true,
  done: true,
  position: true,
  doneAt: true,
  deletedAt: true,
  doneBy: { select: { id: true, name: true } },
} as const;

/** Position first; ties (two adds that raced past the lock-free read) by age. */
const ORDER: Prisma.IssueChecklistItemOrderByWithRelationInput[] = [
  { position: "asc" },
  { createdAt: "asc" },
  { id: "asc" },
];

const live = (issueId: string) => ({ issueId, deletedAt: null });

async function lockIssue(tx: Prisma.TransactionClient, issueId: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "issues" WHERE "id" = ${issueId} FOR UPDATE`;
}

export const ChecklistRepository = {
  /**
   * The issue a checklist belongs to: its project (for RBAC and the tenant)
   * and its type (whether items can become subtasks, BR-9). A live issue only
   * — a deleted issue's checklist goes with it (BR-13).
   */
  findIssue(issueId: string) {
    return prisma.issue.findFirst({
      where: { id: issueId, deletedAt: null },
      select: { id: true, projectId: true, type: true },
    });
  },

  listLive(issueId: string) {
    return prisma.issueChecklistItem.findMany({
      where: live(issueId),
      select: itemSelect,
      orderBy: ORDER,
    });
  },

  /** Including a deleted row, for restore. */
  findById(id: string) {
    return prisma.issueChecklistItem.findUnique({ where: { id }, select: itemSelect });
  },

  /**
   * Append an item (BR-3, BR-7). Null when the list is already full, decided
   * under the lock so two adds at 99 can't both pass.
   */
  append(input: { issueId: string; text: string; actorId: string; max: number }) {
    return prisma.$transaction(async (tx) => {
      await lockIssue(tx, input.issueId);
      const items = await tx.issueChecklistItem.findMany({
        where: live(input.issueId),
        select: { position: true },
      });
      if (items.length >= input.max) return null;
      const position = items.reduce((top, i) => Math.max(top, i.position + 1), 0);
      return tx.issueChecklistItem.create({
        data: {
          issueId: input.issueId,
          text: input.text,
          position,
          createdBy: input.actorId,
          updatedBy: input.actorId,
        },
        select: itemSelect,
      });
    });
  },

  /**
   * Append several items in order (SUB-11), all or none: under the same lock
   * and cap as `append`. `room` says how many would have fit when they don't.
   */
  appendMany(input: { issueId: string; texts: string[]; actorId: string; max: number }) {
    return prisma.$transaction(async (tx) => {
      await lockIssue(tx, input.issueId);
      const items = await tx.issueChecklistItem.findMany({
        where: live(input.issueId),
        select: { position: true },
      });
      if (items.length + input.texts.length > input.max) {
        return { added: null, room: Math.max(0, input.max - items.length) };
      }
      const top = items.reduce((t, i) => Math.max(t, i.position + 1), 0);
      const added = await tx.issueChecklistItem.createManyAndReturn({
        data: input.texts.map((text, i) => ({
          issueId: input.issueId,
          text,
          position: top + i,
          createdBy: input.actorId,
          updatedBy: input.actorId,
        })),
        select: { id: true, text: true, position: true },
      });
      // RETURNING order is not promised; the audit lines follow the list's.
      return { added: added.sort((a, b) => a.position - b.position), room: null };
    });
  },

  update(
    id: string,
    data: { text?: string; done?: boolean; actorId: string; now: Date },
  ) {
    return prisma.issueChecklistItem.update({
      where: { id },
      data: {
        ...(data.text !== undefined ? { text: data.text } : {}),
        // BR-6: who and when travel with the flag, both ways.
        ...(data.done === undefined
          ? {}
          : data.done
            ? { done: true, doneAt: data.now, doneById: data.actorId }
            : { done: false, doneAt: null, doneById: null }),
        updatedBy: data.actorId,
      },
      select: itemSelect,
    });
  },

  /** Soft delete (BR-8). The position stays on the row, so Undo puts it back in place. */
  softDelete(id: string, actorId: string, now: Date) {
    return prisma.issueChecklistItem.update({
      where: { id },
      data: { deletedAt: now, updatedBy: actorId },
      select: itemSelect,
    });
  },

  /**
   * Take a live, unchecked item for conversion (BR-9): one conditional soft
   * delete, so of two concurrent converts exactly one gets `true`.
   */
  async claim(id: string, actorId: string, now: Date): Promise<boolean> {
    const { count } = await prisma.issueChecklistItem.updateMany({
      where: { id, deletedAt: null, done: false },
      data: { deletedAt: now, updatedBy: actorId },
    });
    return count === 1;
  },

  /**
   * Give back a claim whose subtask was never created. Past the cap if the
   * list filled meanwhile: the item was never meant to leave (BR-9 beats
   * BR-3 here), and the window is one request long.
   */
  async unclaim(id: string, actorId: string, claimedAt: Date): Promise<void> {
    await prisma.issueChecklistItem.updateMany({
      where: { id, deletedAt: claimedAt },
      data: { deletedAt: null, updatedBy: actorId },
    });
  },

  /** Undo a delete. False when the list filled up meanwhile (BR-3). */
  restore(input: { id: string; issueId: string; actorId: string; max: number }) {
    return prisma.$transaction(async (tx) => {
      await lockIssue(tx, input.issueId);
      const count = await tx.issueChecklistItem.count({ where: live(input.issueId) });
      if (count >= input.max) return false;
      await tx.issueChecklistItem.update({
        where: { id: input.id },
        data: { deletedAt: null, updatedBy: input.actorId },
      });
      return true;
    });
  },

  /**
   * Put one item at `toIndex` among the live items and renumber 0..n-1
   * (BR-7). Only rows whose position actually changes are written.
   */
  move(input: { id: string; issueId: string; toIndex: number; actorId: string }) {
    return prisma.$transaction(async (tx) => {
      await lockIssue(tx, input.issueId);
      const items = await tx.issueChecklistItem.findMany({
        where: live(input.issueId),
        select: { id: true, position: true },
        orderBy: ORDER,
      });
      const order = items.filter((i) => i.id !== input.id);
      const moving = items.find((i) => i.id === input.id);
      if (!moving) return;
      order.splice(Math.min(input.toIndex, order.length), 0, moving);
      for (const [position, item] of order.entries()) {
        if (item.position === position) continue;
        await tx.issueChecklistItem.update({
          where: { id: item.id },
          data: { position, updatedBy: input.actorId },
        });
      }
    });
  },
};
