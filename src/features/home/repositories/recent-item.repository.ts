import { prisma } from "@/shared/lib/db";
import type { InteractionType, RecentEntityType } from "@prisma/client";

// Per-user engagement signal (ADR-0012). One row per (user, entity), upserted on
// interaction — the source of "Continue working" and "recent projects".

export const RecentItemRepository = {
  record(input: {
    userId: string;
    entityType: RecentEntityType;
    entityId: string;
    interactionType: InteractionType;
    /** Lets one action stamp two rows in a fixed order (recordIssuePage). */
    at?: Date;
  }) {
    const { userId, entityType, entityId, interactionType } = input;
    // One clock for insert and update, so a new row and a bumped row compare.
    const at = input.at ?? new Date();
    return prisma.recentItem.upsert({
      where: { userId_entityType_entityId: { userId, entityType, entityId } },
      create: { userId, entityType, entityId, interactionType, lastInteractedAt: at },
      update: { interactionType, lastInteractedAt: at },
    });
  },

  // Most-recently-engaged entities of a type (over-fetch, then rank/scope in
  // the service). Uses the (userId, lastInteractedAt desc) index.
  // `since` drops anything not touched after it (stale, Home BR-5).
  listByType(userId: string, entityType: RecentEntityType, take: number, since?: Date) {
    return prisma.recentItem.findMany({
      where: { userId, entityType, ...(since ? { lastInteractedAt: { gte: since } } : {}) },
      orderBy: { lastInteractedAt: "desc" },
      take,
    });
  },

  // The newest entities of any type — the command palette's Recent (12_search
  // BR-10). Same index as above.
  listLatest(userId: string, take: number) {
    return prisma.recentItem.findMany({
      where: { userId },
      orderBy: { lastInteractedAt: "desc" },
      select: { entityType: true, entityId: true },
      take,
    });
  },

  // Last-interaction timestamps for specific entities — powers "changed since I
  // last looked" in the attention source.
  forEntities(userId: string, entityType: RecentEntityType, entityIds: string[]) {
    return prisma.recentItem.findMany({
      where: { userId, entityType, entityId: { in: entityIds } },
      select: { entityId: true, lastInteractedAt: true },
    });
  },
};
