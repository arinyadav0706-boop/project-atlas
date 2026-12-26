import type { Prisma } from "@prisma/client";
import { prisma } from "@/shared/lib/db";

function sprintIdOf(data: Prisma.JsonValue | null): string | null {
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const value = (data as Prisma.JsonObject).sprintId;
    return typeof value === "string" ? value : null;
  }
  return null;
}

// Reads behind burndown v2 and committed-vs-completed velocity (ADR-0091).
// The writes live with the sprint lifecycle (sprint.repository: start,
// complete); reports only read. Prisma is imported ONLY in *.repository.ts.

export const SprintScopeRepository = {
  // The committed scope and, once completed, each issue's outcome. Null
  // `scopeSnapshotAt`: the sprint started before scope tracking (v1).
  async scopeRecord(sprintId: string) {
    const sprint = await prisma.sprint.findFirst({
      where: { id: sprintId, deletedAt: null },
      select: { scopeSnapshotAt: true, scopeSnapshotLate: true, completedAt: true },
    });
    if (!sprint?.scopeSnapshotAt) return null;
    const rows = await prisma.sprintScopeIssue.findMany({
      where: { sprintId, deletedAt: null },
      select: { issueId: true, committed: true, storyPoints: true, estimateMinutes: true, outcome: true },
    });
    return { takenAt: sprint.scopeSnapshotAt, late: sprint.scopeSnapshotLate, completedAt: sprint.completedAt, rows };
  },

  // Every recorded move into or out of this sprint since the snapshot. Audit
  // rows are not project-scoped, so the project's issues bound the search and
  // `entityType` leads the (entityType, entityId, createdAt) index. Not raw
  // SQL: a Date parameter compared with a `timestamp` column shifts by the
  // session's time zone.
  async membershipChanges(projectId: string, sprintId: string, since: Date) {
    const issues = await prisma.issue.findMany({ where: { projectId }, select: { id: true } });
    if (issues.length === 0) return [];
    const rows = await prisma.auditLog.findMany({
      where: {
        entityType: "Issue",
        action: "ISSUE_SPRINT_CHANGED",
        entityId: { in: issues.map((i) => i.id) },
        createdAt: { gt: since },
        OR: [
          { beforeData: { path: ["sprintId"], equals: sprintId } },
          { afterData: { path: ["sprintId"], equals: sprintId } },
        ],
      },
      select: { entityId: true, beforeData: true, afterData: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => ({
      issueId: r.entityId,
      from: sprintIdOf(r.beforeData),
      to: sprintIdOf(r.afterData),
      at: r.createdAt,
    }));
  },

  // The issues in the sprint now. Subtasks are not scope (26_subtasks BR-5).
  currentMemberIds(sprintId: string) {
    return prisma.issue
      .findMany({ where: { sprintId, deletedAt: null, type: { not: "SUBTASK" } }, select: { id: true } })
      .then((rows) => rows.map((r) => r.id));
  },

  // Every issue the replay may need, deleted ones included: deleting an issue
  // mid-sprint removes it from scope on that day rather than from history.
  scopeIssues(issueIds: string[]) {
    if (issueIds.length === 0) return Promise.resolve([]);
    return prisma.issue.findMany({
      where: { id: { in: issueIds } },
      select: {
        id: true,
        status: true,
        storyPoints: true,
        estimateMinutes: true,
        createdAt: true,
        deletedAt: true,
        sprintId: true,
      },
    });
  },

  // Velocity (BR-1): committed, completed, carried over, added and removed per
  // completed sprint, from the rows written at start and at completion.
  outcomesBySprint(sprintIds: string[]) {
    if (sprintIds.length === 0) return Promise.resolve([]);
    return prisma.sprintScopeIssue.groupBy({
      by: ["sprintId", "committed", "outcome"],
      where: { sprintId: { in: sprintIds }, deletedAt: null },
      _sum: { storyPoints: true },
      _count: { _all: true },
    });
  },
};
