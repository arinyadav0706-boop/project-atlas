import { Prisma } from "@prisma/client";
import { prisma } from "@/shared/lib/db";
import type { IssueStatusDto } from "@/features/issues/types/issue.types";

// Prisma is imported ONLY in *.repository.ts files (Feature Architecture §4).
// Throughput, cycle time and the status rollup (12_Metrics §5, §13; ADR-0092):
// read-only over issues, audit_logs and teams, grouped in Postgres where the
// answer is a count.

/**
 * Whose issues. `project` is one project the service has already checked;
 * `organization` is every active project in it (11_reports BR-10), optionally
 * narrowed to one project and to the assignees of one team.
 */
export type DeliveryScope =
  | { kind: "project"; projectId: string }
  | { kind: "organization"; organizationId: string; projectId: string | null; teamId: string | null };

function scopeWhere(scope: DeliveryScope): Prisma.Sql {
  if (scope.kind === "project") return Prisma.sql`i."projectId" = ${scope.projectId}`;
  return Prisma.join(
    [
      Prisma.sql`p."organizationId" = ${scope.organizationId}`,
      Prisma.sql`p."status" = 'ACTIVE'`,
      Prisma.sql`p."deletedAt" IS NULL`,
      ...(scope.projectId ? [Prisma.sql`p."id" = ${scope.projectId}`] : []),
      // The assignee's team, as the issue list's `teamId` reads it: direct
      // members only, so the list a number opens holds the same issues.
      ...(scope.teamId ? [Prisma.sql`t."id" = ${scope.teamId}`] : []),
    ],
    " AND ",
  );
}

// Every issue's row carries its project and its assignee's live team, so one
// statement serves the project rows and the team rows alike. A team is its
// ACTIVE members, as the issue list's `teamId` and Workload read it (ADR-0096
// §3): a deactivated assignee's issue counts under No team, and the issue
// list's `noTeam` reads that same rule (RP-22).
const FROM = Prisma.sql`
  FROM "issues" i
  JOIN "projects" p ON p."id" = i."projectId"
  LEFT JOIN "users" u ON u."id" = i."assigneeId" AND u."isActive" AND u."deletedAt" IS NULL
  LEFT JOIN "team_memberships" tm ON tm."userId" = u."id"
  LEFT JOIN "teams" t ON t."id" = tm."teamId" AND t."deletedAt" IS NULL
`;

/**
 * An instant as the `timestamp` (no zone) columns store it: UTC wall clock.
 * Prisma sends a Date as `timestamptz`, and Postgres compares that with a
 * `timestamp` column by reading the column in the SESSION's zone — off by
 * +05:30 on a server whose default zone is Asia/Kolkata. Converting the
 * parameter keeps the comparison zone-free and the range on the index.
 */
function utc(at: Date): Prisma.Sql {
  return Prisma.sql`(${at}::timestamptz AT TIME ZONE 'UTC')`;
}

export interface FinishedIssueRow {
  projectId: string;
  teamId: string | null;
  assigned: boolean;
  resolvedAt: Date;
  startedAt: Date | null;
}

export interface OpenCellRow {
  projectId: string;
  teamId: string | null;
  assigned: boolean;
  status: Exclude<IssueStatusDto, "DONE">;
  count: number;
}

export const DeliveryRepository = {
  /**
   * Issues Done now whose Resolved at is in [from, to), each with its first
   * recorded move into an In Progress-category status.
   *
   * Bounded by the window: the range is a range on `issues(projectId,
   * resolvedAt)`, and the start is one probe per issue into
   * `audit_logs(entityType, entityId, createdAt)`, `entityType` leading. A
   * history value reads `category`, else the old `status` shape, as
   * statusCategoryOf does.
   */
  finishedIssues(scope: DeliveryScope, from: Date, to: Date) {
    return prisma.$queryRaw<FinishedIssueRow[]>`
      SELECT i."projectId", t."id" AS "teamId", (i."assigneeId" IS NOT NULL) AS "assigned",
        i."resolvedAt",
        (
          SELECT MIN(a."createdAt")
          FROM "audit_logs" a
          WHERE a."entityType" = 'Issue'
            AND a."entityId" = i."id"
            AND a."action" = 'ISSUE_STATUS_CHANGED'
            AND COALESCE(a."afterData"->>'category', a."afterData"->>'status') = 'IN_PROGRESS'
        ) AS "startedAt"
      ${FROM}
      WHERE ${scopeWhere(scope)}
        AND i."deletedAt" IS NULL
        AND i."status" = 'DONE'
        AND i."resolvedAt" >= ${utc(from)}
        AND i."resolvedAt" < ${utc(to)}
    `;
  },

  /** Live open issues counted per (project, assignee's team, status). */
  openCells(scope: DeliveryScope) {
    return prisma.$queryRaw<OpenCellRow[]>`
      SELECT i."projectId", t."id" AS "teamId", (i."assigneeId" IS NOT NULL) AS "assigned",
        i."status"::text AS "status", COUNT(*)::int AS "count"
      ${FROM}
      WHERE ${scopeWhere(scope)}
        AND i."deletedAt" IS NULL
        AND i."status" <> 'DONE'
      GROUP BY 1, 2, 3, 4
    `;
  },

  /**
   * The filter's project choices. Capped well above the 500-person target's
   * project count; the scope itself is a join, so the cap never changes a
   * number, only how long the picker is.
   */
  activeProjects(organizationId: string) {
    return prisma.project.findMany({
      where: { organizationId, status: "ACTIVE", deletedAt: null },
      select: { id: true, key: true, name: true },
      orderBy: { name: "asc" },
      take: 2000,
    });
  },

  /** Every live team, for the filter and the rollup's names and nesting. */
  teams(organizationId: string) {
    return prisma.team.findMany({
      where: { organizationId, deletedAt: null },
      select: { id: true, name: true, parentTeamId: true },
      orderBy: { name: "asc" },
    });
  },
};
