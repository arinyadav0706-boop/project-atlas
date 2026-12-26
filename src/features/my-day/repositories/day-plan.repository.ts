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

export const DayPlanRepository = {
  /**
   * The zone of the timesheet policy in force (ADR-0095's rule), or null.
   * "In force" is judged on the UTC date, as the timesheet module does before
   * it knows the zone; a policy whose first day is still ahead everywhere is
   * used only when no other exists.
   */
  async policyTimeZone(organizationId: string, utcToday: Date): Promise<string | null> {
    const current = await prisma.timesheetPolicy.findFirst({
      where: { organizationId, deletedAt: null, effectiveFrom: { lte: utcToday } },
      orderBy: { effectiveFrom: "desc" },
      select: { timezone: true },
    });
    if (current) return current.timezone;
    const first = await prisma.timesheetPolicy.findFirst({
      where: { organizationId, deletedAt: null },
      orderBy: { effectiveFrom: "asc" },
      select: { timezone: true },
    });
    return first?.timezone ?? null;
  },

  /** The visible live items of one day, in plan order (BR-1, BR-9). */
  items(userId: string, organizationId: string, date: Date): Promise<PlanItemRow[]> {
    return prisma.dayPlanItem.findMany({
      where: { userId, date, deletedAt: null, issue: visibleIssueWhere(organizationId) },
      select: itemSelect,
      orderBy: ORDER,
    });
  },

  /** Every live item id of the day, hidden ones included, in plan order (BR-5). */
  liveIds(userId: string, date: Date) {
    return prisma.dayPlanItem.findMany({
      where: { userId, date, deletedAt: null },
      select: { id: true },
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

  /** My row for an issue on a day, removed or not (for reviving, BR-4). */
  findByIssue(userId: string, date: Date, issueId: string) {
    return prisma.dayPlanItem.findUnique({
      where: { userId_date_issueId: { userId, date, issueId } },
      select: { id: true, deletedAt: true },
    });
  },

  async nextPosition(userId: string, date: Date): Promise<number> {
    const agg = await prisma.dayPlanItem.aggregate({
      where: { userId, date, deletedAt: null },
      _max: { position: true },
    });
    return (agg._max.position ?? -1) + 1;
  },

  countLive(userId: string, date: Date): Promise<number> {
    return prisma.dayPlanItem.count({ where: { userId, date, deletedAt: null } });
  },

  /**
   * Add, or revive a removed row at `position`. A unique-key race with a
   * concurrent add of the same issue resolves to the row that won.
   */
  async add(input: {
    organizationId: string;
    userId: string;
    date: Date;
    issueId: string;
    position: number;
  }): Promise<void> {
    const { organizationId, userId, date, issueId, position } = input;
    await prisma.dayPlanItem.upsert({
      where: { userId_date_issueId: { userId, date, issueId } },
      create: { organizationId, userId, date, issueId, position, createdBy: userId, updatedBy: userId },
      update: { position, doneAt: null, deletedAt: null, updatedBy: userId },
    });
  },

  async addMany(input: {
    organizationId: string;
    userId: string;
    date: Date;
    issueIds: string[];
    firstPosition: number;
  }): Promise<void> {
    const { organizationId, userId, date, issueIds, firstPosition } = input;
    await prisma.$transaction(
      issueIds.map((issueId, i) =>
        prisma.dayPlanItem.upsert({
          where: { userId_date_issueId: { userId, date, issueId } },
          create: {
            organizationId,
            userId,
            date,
            issueId,
            position: firstPosition + i,
            createdBy: userId,
            updatedBy: userId,
          },
          update: { position: firstPosition + i, doneAt: null, deletedAt: null, updatedBy: userId },
        }),
      ),
    );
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

  /** Positions 0..n−1 in the given order, in one transaction (BR-5). */
  async reorder(userId: string, orderedIds: string[]): Promise<void> {
    await prisma.$transaction(
      orderedIds.map((id, position) =>
        prisma.dayPlanItem.updateMany({
          where: { id, userId, deletedAt: null },
          data: { position, updatedBy: userId },
        }),
      ),
    );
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

  /** My most recent day with a live plan in `[since, before)`. */
  async latestPlanDay(userId: string, since: Date, before: Date): Promise<Date | null> {
    const row = await prisma.dayPlanItem.findFirst({
      where: { userId, deletedAt: null, date: { gte: since, lt: before } },
      orderBy: { date: "desc" },
      select: { date: true },
    });
    return row?.date ?? null;
  },
};
