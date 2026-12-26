import { Prisma } from "@prisma/client";
import { prisma } from "@/shared/lib/db";
import { statusCategoryOf } from "@/features/workflow/lib/status-history";
import type { IssueStatusDto, IssueTypeDto } from "@/features/issues/types/issue.types";

// Prisma is imported ONLY in *.repository.ts files (Feature Architecture §4).
// Reports are READ-ONLY over existing tables — no aggregate/materialized tables
// (ADR-0020, no data duplication).

export const ReportRepository = {
  // Velocity (BR-1): completed story points + issue count per COMPLETED sprint,
  // most recent `limit`, returned oldest→newest for the chart. "Most recent"
  // is when it was actually completed (ADR-0091), not its planned end; sprints
  // completed before that was recorded follow, by planned end.
  async completedSprintVelocity(projectId: string, limit = 8) {
    const sprints = await prisma.sprint.findMany({
      where: { projectId, status: "COMPLETED", deletedAt: null },
      select: { id: true, name: true, endDate: true, completedAt: true, scopeSnapshotAt: true, scopeSnapshotLate: true },
      orderBy: [{ completedAt: { sort: "desc", nulls: "last" } }, { endDate: "desc" }, { createdAt: "desc" }],
      take: limit,
    });
    if (sprints.length === 0) return [];

    const grouped = await prisma.issue.groupBy({
      by: ["sprintId"],
      where: { sprintId: { in: sprints.map((s) => s.id) }, status: "DONE", deletedAt: null },
      _sum: { storyPoints: true },
      _count: { _all: true },
    });
    const bySprint = new Map(grouped.map((g) => [g.sprintId, g]));

    return sprints
      .reverse()
      .map((s) => ({
        id: s.id,
        name: s.name,
        completedAt: s.completedAt,
        scopeSnapshotAt: s.scopeSnapshotAt,
        scopeSnapshotLate: s.scopeSnapshotLate,
        points: bySprint.get(s.id)?._sum.storyPoints ?? 0,
        issues: bySprint.get(s.id)?._count._all ?? 0,
      }));
  },

  // Status breakdown (BR-2): live count of non-deleted issues per status.
  async statusBreakdown(projectId: string) {
    const grouped = await prisma.issue.groupBy({
      by: ["status"],
      where: { projectId, deletedAt: null },
      _count: { _all: true },
    });
    return grouped.map((g) => ({ status: g.status, count: g._count._all }));
  },

  // Burndown (BR-4, ADR-0037): the sprints a burndown can be drawn for —
  // anything that has actually run. A PLANNED sprint has no history yet.
  burndownSprints(projectId: string, limit = 12) {
    return prisma.sprint.findMany({
      where: {
        projectId,
        deletedAt: null,
        status: { in: ["ACTIVE", "COMPLETED"] },
        startDate: { not: null },
        endDate: { not: null },
      },
      select: { id: true, name: true, status: true, startDate: true, endDate: true, completedAt: true },
      // Active first, then most recently finished — the sprint a lead is most
      // likely to want is the one currently running. Finished = completedAt
      // where recorded (ADR-0091).
      orderBy: [{ status: "asc" }, { completedAt: { sort: "desc", nulls: "last" } }, { endDate: "desc" }],
      take: limit,
    });
  },

  // Before any sprint has run, the burndown names the one about to (ADR-0066):
  // the head of the planned queue, ordered as the Backlog orders it.
  nextPlannedSprint(projectId: string) {
    return prisma.sprint.findFirst({
      where: { projectId, deletedAt: null, status: "PLANNED" },
      select: { id: true, name: true, status: true, startDate: true, endDate: true },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
  },

  sprintIssueCount(sprintId: string) {
    return prisma.issue.count({ where: { sprintId, deletedAt: null } });
  },

  activeSprint(projectId: string) {
    return prisma.sprint.findFirst({
      where: { projectId, deletedAt: null, status: "ACTIVE" },
      select: { id: true, name: true },
    });
  },

  sprintInProject(projectId: string, sprintId: string) {
    return prisma.sprint.findFirst({
      where: { id: sprintId, projectId, deletedAt: null },
      select: { id: true, name: true },
    });
  },

  // Work flow (BR-6, 12_Metrics §9): live issues grouped by type, stage now and
  // what their status history says, in ONE statement — history is grouped per
  // issue in Postgres, so a project of thousands returns a few dozen rows.
  //
  // A history value is read as `category`, else the old `status` shape, and
  // only if it is one of the four categories — the same rule as
  // statusCategoryOf. Anything else is NULL, and NULL never compares as an
  // earlier stage.
  workFlowRows(projectId: string, sprintId: string | null) {
    const inSprint = sprintId ? Prisma.sql`AND i."sprintId" = ${sprintId}` : Prisma.empty;
    return prisma.$queryRaw<
      {
        type: IssueTypeDto;
        stage: IssueStatusDto;
        sentBack: boolean;
        leftTodo: boolean;
        tracked: boolean;
        count: number;
      }[]
    >`
      WITH scoped AS (
        SELECT i."id", i."type", i."status"
        FROM "issues" i
        WHERE i."projectId" = ${projectId} AND i."deletedAt" IS NULL ${inSprint}
      ),
      moves AS (
        SELECT a."entityId" AS "id",
          CASE COALESCE(a."beforeData"->>'category', a."beforeData"->>'status')
            WHEN 'TODO' THEN 0 WHEN 'IN_PROGRESS' THEN 1 WHEN 'IN_REVIEW' THEN 2 WHEN 'DONE' THEN 3
          END AS "fromRank",
          CASE COALESCE(a."afterData"->>'category', a."afterData"->>'status')
            WHEN 'TODO' THEN 0 WHEN 'IN_PROGRESS' THEN 1 WHEN 'IN_REVIEW' THEN 2 WHEN 'DONE' THEN 3
          END AS "toRank"
        FROM "audit_logs" a
        -- entityType leads the (entityType, entityId, createdAt) index.
        WHERE a."entityType" = 'Issue'
          AND a."action" = 'ISSUE_STATUS_CHANGED'
          AND a."entityId" IN (SELECT "id" FROM scoped)
      ),
      history AS (
        SELECT "id",
          COALESCE(BOOL_OR("toRank" < "fromRank"), false) AS "sentBack",
          COALESCE(BOOL_OR("toRank" > 0 OR "fromRank" > 0), false) AS "leftTodo"
        FROM moves
        GROUP BY "id"
      )
      SELECT s."type"::text AS "type", s."status"::text AS "stage",
        COALESCE(h."sentBack", false) AS "sentBack",
        COALESCE(h."leftTodo", false) AS "leftTodo",
        (h."id" IS NOT NULL) AS "tracked",
        COUNT(*)::int AS "count"
      FROM scoped s
      LEFT JOIN history h ON h."id" = s."id"
      GROUP BY 1, 2, 3, 4, 5
    `;
  },

  // The cohort: issues in the sprint RIGHT NOW. Membership history does not
  // exist (ADR-0037 §1) — the chart says so rather than the query pretending.
  sprintCohort(sprintId: string) {
    return prisma.issue.findMany({
      where: { sprintId, deletedAt: null },
      select: { id: true, status: true, storyPoints: true, estimateMinutes: true, type: true, assigneeId: true },
    });
  },

  // Home's burn-up (02_home BR-19): the sprint with its org, for the tenant check.
  sprintForReplay(sprintId: string) {
    return prisma.sprint.findFirst({
      where: { id: sprintId, deletedAt: null },
      select: {
        id: true,
        name: true,
        projectId: true,
        status: true,
        startDate: true,
        endDate: true,
        project: { select: { organizationId: true } },
      },
    });
  },

  // The completed sprint before `before` in the same project, for the burn-up's comparison line.
  previousCompletedSprint(projectId: string, before: Date) {
    return prisma.sprint.findFirst({
      where: {
        projectId,
        deletedAt: null,
        status: "COMPLETED",
        startDate: { not: null, lt: before },
        endDate: { not: null },
      },
      orderBy: { startDate: "desc" },
      select: { id: true },
    });
  },

  // Full status history for the cohort. Not windowed to the sprint: a transition
  // BEFORE the sprint started is what tells us the starting status, and the
  // earliest row's `beforeData` is what makes the replay exact.
  statusHistory(issueIds: string[]) {
    if (issueIds.length === 0) return Promise.resolve([]);
    return prisma.auditLog.findMany({
      where: {
        // `entityType` is not a redundant filter — it is the LEADING column of
        // `audit_logs(entityType, entityId, createdAt)`. Without it Postgres
        // cannot use that index and scans a table that grows forever. A sprint
        // of 700+ issues makes the difference obvious.
        entityType: "Issue",
        action: "ISSUE_STATUS_CHANGED",
        entityId: { in: issueIds },
      },
      select: { entityId: true, beforeData: true, afterData: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
  },

  // Cycle time (BR-3): the ISSUE_STATUS_CHANGED transitions for issues that
  // reached DONE within the window. Audit logs aren't project-scoped, so we
  // first resolve the project's issue ids, then read their transition history
  // (the IN_PROGRESS entry may pre-date the window, so full history is needed).
  async cycleTimeTransitions(projectId: string, since: Date) {
    const issues = await prisma.issue.findMany({
      where: { projectId, deletedAt: null },
      select: { id: true },
    });
    const issueIds = issues.map((i) => i.id);
    if (issueIds.length === 0) return [];

    const doneRecent = await prisma.auditLog.findMany({
      where: {
        entityType: "Issue",
        action: "ISSUE_STATUS_CHANGED",
        entityId: { in: issueIds },
        createdAt: { gte: since },
        // Both row shapes. The second arm also matches a status merely NAMED
        // "DONE", so statusCategoryOf has the last word below.
        OR: [
          { afterData: { path: ["category"], equals: "DONE" } },
          { afterData: { path: ["status"], equals: "DONE" } },
        ],
      },
      select: { entityId: true, afterData: true },
    });
    const doneIds = [
      ...new Set(
        doneRecent.filter((d) => statusCategoryOf(d.afterData) === "DONE").map((d) => d.entityId),
      ),
    ];
    if (doneIds.length === 0) return [];

    const logs = await prisma.auditLog.findMany({
      where: {
        entityType: "Issue",
        action: "ISSUE_STATUS_CHANGED",
        entityId: { in: doneIds },
      },
      select: { entityId: true, afterData: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
    return logs.map((l) => ({
      entityId: l.entityId,
      status: statusCategoryOf(l.afterData),
      createdAt: l.createdAt,
    }));
  },
};
