import { prisma } from "@/shared/lib/db";
import type { NotificationType, NotificationEntityType, Prisma } from "@prisma/client";

// Prisma is imported ONLY in *.repository.ts files (Feature Architecture §4).
// Notifications are per-recipient rows (ADR-0019); reads are always scoped to
// the current user by the service.

const NOTIFICATION_PAGE_SIZE = 20;

const notificationSelect = {
  id: true,
  type: true,
  entityType: true,
  entityId: true,
  message: true,
  isRead: true,
  createdAt: true,
  createdBy: true,
  issue: { select: { id: true, key: true, title: true, projectId: true, deletedAt: true } },
  project: { select: { id: true, key: true, name: true } },
  comment: { select: { id: true, parentCommentId: true, deletedAt: true } },
} as const;

type Cursor = { createdAt: Date; id: string };

/** The Inbox's filters (ADR-0076); the view's meaning lives here, once. */
export interface NotificationFilter {
  view: "all" | "unread" | "mentions" | "assigned";
  projectIds: string[];
  since?: Date;
}

const VIEW_TYPE: Partial<Record<NotificationFilter["view"], NotificationType>> = {
  mentions: "MENTIONED",
  assigned: "ASSIGNED",
};

function filterWhere(userId: string, filter: NotificationFilter): Prisma.NotificationWhereInput {
  return {
    userId,
    ...(filter.view === "unread" ? { isRead: false } : {}),
    ...(VIEW_TYPE[filter.view] ? { type: VIEW_TYPE[filter.view] } : {}),
    ...(filter.projectIds.length > 0 ? { projectId: { in: filter.projectIds } } : {}),
    // Unread is a to-do list, so the window never hides one (BR-7).
    ...(filter.since && filter.view !== "unread" ? { createdAt: { gte: filter.since } } : {}),
  };
}

const ALL: NotificationFilter = { view: "all", projectIds: [] };

export const NotificationRepository = {
  // Newest-first, keyset-paginated. A composite (createdAt, id) cursor gives a
  // stable total order even when many rows share a timestamp.
  listByUser(
    userId: string,
    cursor: Cursor | null,
    take = NOTIFICATION_PAGE_SIZE,
    filter: NotificationFilter = ALL,
  ) {
    return prisma.notification.findMany({
      where: {
        ...filterWhere(userId, filter),
        ...(cursor
          ? {
              OR: [
                { createdAt: { lt: cursor.createdAt } },
                { createdAt: cursor.createdAt, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      select: notificationSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: take + 1, // one extra row signals "there's a next page"
    });
  },

  unreadCount(userId: string) {
    return prisma.notification.count({ where: { userId, isRead: false } });
  },

  // The Inbox's counts for one window (ADR-0076): per type and per project, as
  // two grouped reads on the user's own rows.
  async summary(userId: string, since: Date | undefined) {
    const where: Prisma.NotificationWhereInput = {
      userId,
      ...(since ? { createdAt: { gte: since } } : {}),
    };
    const [byType, byProject] = await Promise.all([
      prisma.notification.groupBy({ by: ["type"], where, _count: { _all: true } }),
      prisma.notification.groupBy({
        by: ["projectId"],
        where: { ...where, projectId: { not: null } },
        _count: { _all: true },
      }),
    ]);
    const ids = byProject.map((r) => r.projectId).filter((id): id is string => id !== null);
    const projects =
      ids.length === 0
        ? []
        : await prisma.project.findMany({
            where: { id: { in: ids } },
            select: { id: true, key: true, name: true },
          });
    return {
      byType: byType.map((r) => ({ type: r.type, count: r._count._all })),
      byProject: byProject.flatMap((r) => {
        const project = projects.find((p) => p.id === r.projectId);
        return project ? [{ ...project, count: r._count._all }] : [];
      }),
    };
  },

  // Who caused each notification, for the Inbox's avatars. `createdBy` is not
  // a relation (system rows have none), so this is one batched read.
  actorsByIds(ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, avatarUrl: true },
    });
  },

  createMany(
    rows: {
      userId: string;
      type: NotificationType;
      entityType: NotificationEntityType;
      entityId: string;
      message: string;
      createdBy: string;
      issueId: string | null;
      projectId: string | null;
      commentId: string | null;
    }[],
  ) {
    return prisma.notification.createMany({ data: rows });
  },

  // Of the given user ids, those who accept notifications (BR-2) and are active.
  async enabledRecipients(userIds: string[]): Promise<string[]> {
    if (userIds.length === 0) return [];
    const users = await prisma.user.findMany({
      // Deactivated people hear nothing (ADR-0063 §4): they can no longer
      // sign in to read it, and a watcher who left must stop hearing.
      where: { id: { in: userIds }, notificationsEnabled: true, isActive: true, deletedAt: null },
      select: { id: true },
    });
    return users.map((u) => u.id);
  },

  // Mark one notification read — scoped to the owner (returns rows affected).
  async markRead(id: string, userId: string): Promise<number> {
    const result = await prisma.notification.updateMany({
      where: { id, userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return result.count;
  },

  markAllRead(userId: string) {
    return prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
  },
};

export { NOTIFICATION_PAGE_SIZE };
