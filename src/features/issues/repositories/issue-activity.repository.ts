import { prisma } from "@/shared/lib/db";

// The read model behind an issue's Activity tab (04_issues BR-13, ADR-0061).
// Like Home's feed, it reads the audit trail and the names it mentions
// directly: these are lookups by id for display, including rows deleted
// since, which no other feature's service offers.

export interface ActivityCursor {
  at: Date;
  id: string;
}

export const IssueActivityRepository = {
  /** Newest first, served by the (issueId, createdAt) index. Fetches one extra row to detect a further page. */
  page(
    organizationId: string,
    issueId: string,
    actions: readonly string[],
    take: number,
    cursor?: ActivityCursor,
  ) {
    return prisma.auditLog.findMany({
      where: {
        organizationId,
        issueId,
        action: { in: [...actions] },
        ...(cursor
          ? {
              OR: [
                { createdAt: { lt: cursor.at } },
                { createdAt: cursor.at, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: take + 1,
      select: {
        id: true,
        actorId: true,
        action: true,
        entityId: true,
        beforeData: true,
        afterData: true,
        createdAt: true,
      },
    });
  },

  /** A deleted file's name, from the upload that recorded it. */
  uploadNames(organizationId: string, issueId: string, attachmentIds: string[]) {
    if (attachmentIds.length === 0) return Promise.resolve([]);
    return prisma.auditLog.findMany({
      where: {
        organizationId,
        issueId,
        action: "ATTACHMENT_UPLOADED",
        entityId: { in: attachmentIds },
      },
      select: { entityId: true, afterData: true },
    });
  },

  users(organizationId: string, ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.user.findMany({
      where: { id: { in: ids }, organizationId },
      select: { id: true, name: true, avatarUrl: true },
    });
  },

  /** Deleted rules too: a change made by a rule since deleted is still the rule's. */
  automationRules(organizationId: string, ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.automationRule.findMany({
      where: { id: { in: ids }, organizationId },
      select: { id: true, name: true, deletedAt: true },
    });
  },

  sprints(projectId: string, ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.sprint.findMany({
      where: { id: { in: ids }, projectId, deletedAt: null },
      select: { id: true, name: true },
    });
  },

  labels(organizationId: string, ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.label.findMany({
      where: { id: { in: ids }, organizationId, deletedAt: null },
      select: { id: true, name: true },
    });
  },

  components(projectId: string, ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.component.findMany({
      where: { id: { in: ids }, projectId, deletedAt: null },
      select: { id: true, name: true },
    });
  },

  /** Epic and parent changes name another issue of the same project. */
  issues(projectId: string, ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.issue.findMany({
      where: { id: { in: ids }, projectId, deletedAt: null },
      select: { id: true, key: true, title: true },
    });
  },
};
