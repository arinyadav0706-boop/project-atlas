import { prisma } from "@/shared/lib/db";
import type { Prisma } from "@prisma/client";

// My Day's reads and writes (40_my_day, ADR-0093). Every plan query takes the
// owner's userId: there is no read of "someone's plan" (BR-12).

/** BR-9: the issue page's rule — the issue and its project live, in my org. */
export function visibleIssueWhere(organizationId: string): Prisma.IssueWhereInput {
  return { deletedAt: null, project: { deletedAt: null, organizationId } };
}

export const planIssueSelect = {
  id: true,
  key: true,
  title: true,
  projectId: true,
  type: true,
  priority: true,
  status: true,
  dueDate: true,
  workflowStatus: { select: { name: true } },
  project: { select: { name: true } },
} as const satisfies Prisma.IssueSelect;

export type PlanIssueRow = Prisma.IssueGetPayload<{ select: typeof planIssueSelect }>;

const itemSelect = {
  id: true,
  position: true,
  doneAt: true,
  issueId: true,
  issue: { select: planIssueSelect },
} as const satisfies Prisma.DayPlanItemSelect;

export type PlanItemRow = Prisma.DayPlanItemGetPayload<{ select: typeof itemSelect }>;

const ORDER: Prisma.DayPlanItemOrderByWithRelationInput[] = [
  { position: "asc" },
  { createdAt: "asc" },
  { id: "asc" },
];

/**
 * Serialise writes to one person's day (BR-1, BR-5): the count-then-insert
 * of an add and a reorder's many updates run one at a time per day, never
 * across people. A transaction-scoped advisory lock needs no row to exist.
 */
async function lockDay(tx: Prisma.TransactionClient, userId: string, date: Date): Promise<void> {
  const key = `my-day:${userId}:${date.toISOString().slice(0, 10)}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}

async function nextPosition(tx: Prisma.TransactionClient, userId: string, date: Date): Promise<number> {
  const agg = await tx.dayPlanItem.aggregate({
    where: { userId, date, deletedAt: null },
    _max: { position: true },
  });
  return (agg._max.position ?? -1) + 1;
}

export const DayPlanRepository = {
  /** The visible live items of one day, in plan order (BR-1, BR-9). */
  items(userId: string, organizationId: string, date: Date): Promise<PlanItemRow[]> {
    return prisma.dayPlanItem.findMany({
      where: { userId, date, deletedAt: null, issue: visibleIssueWhere(organizationId) },
      select: itemSelect,
      orderBy: ORDER,
    });
  },

  /** One of my visible live items on a day, or null. */
  findItem(userId: string, organizationId: string, date: Date, itemId: string): Promise<PlanItemRow | null> {
    return prisma.dayPlanItem.findFirst({
      where: { id: itemId, userId, date, deletedAt: null, issue: visibleIssueWhere(organizationId) },
      select: itemSelect,
    });
  },

  /**
   * Add, or revive a removed row, at the end of the day (BR-4), unless the
   * day already holds `max` live items (BR-1). Under the day's lock, so
   * parallel adds can't all count below the cap or share a position.
   */
  addWithinLimit(input: {
    organizationId: string;
    userId: string;
    date: Date;
    issueId: string;
    max: number;
  }): Promise<"added" | "exists" | "full"> {
    const { organizationId, userId, date, issueId, max } = input;
    return prisma.$transaction(async (tx) => {
      await lockDay(tx, userId, date);
      const existing = await tx.dayPlanItem.findUnique({
        where: { userId_date_issueId: { userId, date, issueId } },
        select: { deletedAt: true },
      });
      if (existing && existing.deletedAt === null) return "exists";
      if ((await tx.dayPlanItem.count({ where: { userId, date, deletedAt: null } })) >= max) return "full";
      const position = await nextPosition(tx, userId, date);
      await tx.dayPlanItem.upsert({
        where: { userId_date_issueId: { userId, date, issueId } },
        create: { organizationId, userId, date, issueId, position, createdBy: userId, updatedBy: userId },
        update: { position, doneAt: null, deletedAt: null, updatedBy: userId },
      });
      return "added";
    });
  },

  /**
   * Append `issueIds` in order (BR-11), skipping any already live that day.
   * False, adding nothing, when they would take the day past `max` (BR-1).
   */
  addManyWithinLimit(input: {
    organizationId: string;
    userId: string;
    date: Date;
    issueIds: string[];
    max: number;
  }): Promise<boolean> {
    const { organizationId, userId, date, max } = input;
    return prisma.$transaction(async (tx) => {
      await lockDay(tx, userId, date);
      const live = await tx.dayPlanItem.findMany({
        where: { userId, date, deletedAt: null },
        select: { issueId: true },
      });
      const planned = new Set(live.map((r) => r.issueId));
      const issueIds = input.issueIds.filter((id) => !planned.has(id));
      if (live.length + issueIds.length > max) return false;
      const first = await nextPosition(tx, userId, date);
      for (const [i, issueId] of issueIds.entries()) {
        await tx.dayPlanItem.upsert({
          where: { userId_date_issueId: { userId, date, issueId } },
          create: {
            organizationId,
            userId,
            date,
            issueId,
            position: first + i,
            createdBy: userId,
            updatedBy: userId,
          },
          update: { position: first + i, doneAt: null, deletedAt: null, updatedBy: userId },
        });
      }
      return true;
    });
  },

  async setDone(userId: string, itemId: string, doneAt: Date | null): Promise<void> {
    await prisma.dayPlanItem.updateMany({
      where: { id: itemId, userId, deletedAt: null },
      data: { doneAt, updatedBy: userId },
    });
  },

  async remove(userId: string, itemId: string): Promise<void> {
    await prisma.dayPlanItem.updateMany({
      where: { id: itemId, userId, deletedAt: null },
      data: { deletedAt: new Date(), updatedBy: userId },
    });
  },

  /**
   * BR-5: `visibleOrder` must be exactly the day's visible live items; they
   * take positions 0..k−1 and the hidden ones keep their order after them.
   * False, writing nothing, when the plan no longer matches (another tab).
   *
   * Under the day's lock: two reorders that each update every row, in
   * opposite orders, otherwise deadlock and one of them fails. Serialised,
   * the later one wins.
   */
  reorder(input: { userId: string; organizationId: string; date: Date; visibleOrder: string[] }): Promise<boolean> {
    const { userId, organizationId, date, visibleOrder } = input;
    return prisma.$transaction(async (tx) => {
      await lockDay(tx, userId, date);
      const where = { userId, date, deletedAt: null };
      const rows = await tx.dayPlanItem.findMany({ where, select: { id: true, position: true }, orderBy: ORDER });
      const visible = new Set(
        (
          await tx.dayPlanItem.findMany({
            where: { ...where, issue: visibleIssueWhere(organizationId) },
            select: { id: true },
          })
        ).map((r) => r.id),
      );
      if (visibleOrder.length !== visible.size || visibleOrder.some((id) => !visible.has(id))) return false;
      const order = [...visibleOrder, ...rows.map((r) => r.id).filter((id) => !visible.has(id))];
      const current = new Map(rows.map((r) => [r.id, r.position]));
      for (const [position, id] of order.entries()) {
        if (current.get(id) === position) continue;
        await tx.dayPlanItem.update({ where: { id }, data: { position, updatedBy: userId } });
      }
      return true;
    });
  },

  /** A visible issue, with what adding and the Done offer need. */
  visibleIssue(organizationId: string, issueId: string) {
    return prisma.issue.findFirst({
      where: { id: issueId, ...visibleIssueWhere(organizationId) },
      select: {
        id: true,
        key: true,
        projectId: true,
        status: true,
        statusId: true,
        version: true,
        project: { select: { status: true } },
      },
    });
  },

  /** BR-11 due list: my open assigned issues due on or before `today`. */
  dueOrOverdue(projectIds: string[], userId: string, today: Date, excludeIds: string[], take: number) {
    if (projectIds.length === 0) return Promise.resolve([] as PlanIssueRow[]);
    return prisma.issue.findMany({
      where: {
        projectId: { in: projectIds },
        assigneeId: userId,
        deletedAt: null,
        status: { not: "DONE" },
        dueDate: { lte: today },
        id: { notIn: excludeIds },
      },
      select: planIssueSelect,
      orderBy: [{ dueDate: "asc" }, { priority: "desc" }, { id: "asc" }],
      take,
    });
  },

  /**
   * BR-11 started list: issues I moved into an In progress status within
   * `[start, end)`, newest first. Bounded by one day of one person's audit
   * rows on the (organizationId, createdAt) index.
   */
  async startedBetween(organizationId: string, userId: string, start: Date, end: Date): Promise<string[]> {
    const rows = await prisma.auditLog.findMany({
      where: {
        organizationId,
        actorId: userId,
        action: "ISSUE_STATUS_CHANGED",
        entityType: "Issue",
        createdAt: { gte: start, lt: end },
        afterData: { path: ["category"], equals: "IN_PROGRESS" },
      },
      select: { entityId: true },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: 200,
    });
    return [...new Set(rows.map((r) => r.entityId))];
  },

  /** Visible, open issues among `ids` (order is the caller's). */
  openVisibleIssues(organizationId: string, ids: string[]): Promise<PlanIssueRow[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.issue.findMany({
      where: { id: { in: ids }, status: { not: "DONE" }, ...visibleIssueWhere(organizationId) },
      select: planIssueSelect,
    });
  },

  /**
   * My most recent day in `[since, before)` with a live item I can still
   * see (BR-9, BR-11): a day of only hidden items has nothing to carry over,
   * so it mustn't stop the search for an earlier one.
   */
  async latestPlanDay(userId: string, organizationId: string, since: Date, before: Date): Promise<Date | null> {
    const row = await prisma.dayPlanItem.findFirst({
      where: {
        userId,
        deletedAt: null,
        date: { gte: since, lt: before },
        issue: visibleIssueWhere(organizationId),
      },
      orderBy: { date: "desc" },
      select: { date: true },
    });
    return row?.date ?? null;
  },
};
