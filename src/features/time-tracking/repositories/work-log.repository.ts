import { prisma } from "@/shared/lib/db";
import type { Prisma } from "@prisma/client";

// Prisma is imported ONLY in *.repository.ts files (Feature Architecture §4).
// RBAC + audit live in the service; this is the data access seam.

const userSelect = { select: { id: true, name: true, avatarUrl: true } } as const;

const workLogSelect = {
  id: true,
  issueId: true,
  userId: true,
  minutes: true,
  workDate: true,
  note: true,
  version: true,
  createdAt: true,
  timesheetId: true,
  timesheetRowId: true,
  user: userSelect,
} as const;

export const DEFAULT_WORKLOG_PAGE_SIZE = 50;
export const MAX_WORKLOG_PAGE_SIZE = 100;

export const WorkLogRepository = {
  // One page of an issue's logs, NEWEST-first, keyset-paginated (Performance
  // standard #1 — never an unbounded list). Fetches take+1 to detect a next page.
  listByIssue(issueId: string, page: { cursor?: string; take?: number } = {}) {
    const take = Math.min(page.take ?? DEFAULT_WORKLOG_PAGE_SIZE, MAX_WORKLOG_PAGE_SIZE);
    return prisma.workLog.findMany({
      where: { issueId, deletedAt: null },
      select: workLogSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: take + 1,
      ...(page.cursor ? { cursor: { id: page.cursor }, skip: 1 } : {}),
    });
  },

  // Σ logged minutes for an issue (non-deleted). DB-side aggregate — O(1) rows.
  async sumMinutesByIssue(issueId: string): Promise<number> {
    const agg = await prisma.workLog.aggregate({
      _sum: { minutes: true },
      where: { issueId, deletedAt: null },
    });
    return agg._sum.minutes ?? 0;
  },

  // Σ logged minutes across several issues (a parent and its subtasks,
  // 26_subtasks BR-11) in one aggregate. Bounded by the caller: a parent holds
  // at most MAX_SUBTASKS_PER_PARENT subtasks.
  async sumMinutesByIssues(issueIds: string[]): Promise<number> {
    if (issueIds.length === 0) return 0;
    const agg = await prisma.workLog.aggregate({
      _sum: { minutes: true },
      where: { issueId: { in: issueIds }, deletedAt: null },
    });
    return agg._sum.minutes ?? 0;
  },

  // Σ minutes and how many logs, in ONE aggregate over one WHERE, so the Work
  // log card's count and its total always describe the same set of rows.
  async totalsByIssue(issueId: string): Promise<{ minutes: number; count: number }> {
    const agg = await prisma.workLog.aggregate({
      _sum: { minutes: true },
      _count: { _all: true },
      where: { issueId, deletedAt: null },
    });
    return { minutes: agg._sum.minutes ?? 0, count: agg._count._all };
  },

  // A single log plus its issue's projectId — the service needs the project for
  // F-1 tenant scope and RBAC without a second query.
  findById(id: string) {
    return prisma.workLog.findFirst({
      where: { id, deletedAt: null },
      select: { ...workLogSelect, issue: { select: { projectId: true, key: true } } },
    });
  },

  // Every log belongs to a timesheet week and row (ADR-0059 §3.2); the
  // timesheets service decides which, the caller passes the answer in.
  create(input: {
    organizationId: string;
    issueId: string;
    userId: string;
    minutes: number;
    workDate: Date;
    note: string | null;
    timesheetId: string;
    timesheetRowId: string;
    billable: boolean;
    billableOverridden: boolean;
  }) {
    return prisma.workLog.create({
      data: { ...input, createdBy: input.userId },
      select: workLogSelect,
    });
  },

  // Version-checked edit (ADR-0011): applies only if still at expectedVersion;
  // returns the updated row, or null on a lost update.
  async updateWithVersion(
    id: string,
    expectedVersion: number,
    data: {
      minutes: number;
      workDate: Date;
      note: string | null;
      // Set when a new date moves the log into another week (ADR-0059 §6.2).
      timesheetId?: string;
      timesheetRowId?: string;
      billable?: boolean;
      billableOverridden?: boolean;
    },
    actorId: string,
  ) {
    const result = await prisma.workLog.updateMany({
      where: { id, version: expectedVersion, deletedAt: null },
      data: { ...data, version: { increment: 1 }, updatedBy: actorId },
    });
    if (result.count === 0) return null;
    return prisma.workLog.findFirst({ where: { id }, select: workLogSelect });
  },

  softDelete(id: string, actorId: string) {
    return prisma.workLog.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 }, updatedBy: actorId },
      select: { id: true },
    });
  },
};

export type WorkLogRow = Prisma.WorkLogGetPayload<{ select: typeof workLogSelect }>;
