import { prisma } from "@/shared/lib/db";

// issue_watchers (ADR-0063): rows only for people who pressed the eye button.
export const IssueWatchRepository = {
  rows(issueId: string) {
    return prisma.issueWatcher.findMany({
      where: { issueId, deletedAt: null },
      select: { userId: true, watching: true },
    });
  },

  /** Idempotent: the flag is set to a value, never toggled. */
  set(issueId: string, userId: string, watching: boolean, actorId: string) {
    return prisma.issueWatcher.upsert({
      where: { issueId_userId: { issueId, userId } },
      create: { issueId, userId, watching, createdBy: actorId, updatedBy: actorId },
      update: { watching, updatedBy: actorId, deletedAt: null },
    });
  },

  /** The people the watcher list may name: active, in the issue's organization. */
  activeUsers(organizationId: string, userIds: string[]) {
    if (userIds.length === 0) return Promise.resolve([]);
    return prisma.user.findMany({
      where: { id: { in: userIds }, organizationId, isActive: true, deletedAt: null },
      select: { id: true, name: true, avatarUrl: true },
      orderBy: { name: "asc" },
    });
  },
};
