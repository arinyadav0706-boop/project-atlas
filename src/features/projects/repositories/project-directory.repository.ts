import { Prisma } from "@prisma/client";
import { prisma } from "@/shared/lib/db";
import type { ProjectStatusDto } from "@/features/projects/types/project.types";

// Reads for the Projects page (03_projects.md BR-9).
//
// Raw SQL for the order: it depends on the reader's own stars and visits, which
// Prisma can't sort by. Favorite and RecentItem belong to Home; they are joined
// here because paging only works if the database does the sorting.

export interface ProjectPosition {
  starred: boolean;
  openedAt: Date;
  createdAt: Date;
  id: string;
}

export interface ProjectDirectoryRow extends ProjectPosition {
  key: string;
  name: string;
  description: string | null;
  status: ProjectStatusDto;
}

interface DirectoryFilter {
  organizationId: string;
  userId: string;
  status: ProjectStatusDto;
  q: string;
  starredOnly: boolean;
}

export interface ProjectPersonRow {
  projectId: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
  isLead: boolean;
  memberCount: number;
  leadCount: number;
}

// "Never opened" sorts after every real visit.
const NEVER = Prisma.sql`'1970-01-01'::timestamp`;

const FROM = (userId: string) => Prisma.sql`
  FROM "projects" p
  LEFT JOIN "favorites" f
    ON f."userId" = ${userId} AND f."entityType" = 'PROJECT' AND f."entityId" = p."id"
  LEFT JOIN "recent_items" r
    ON r."userId" = ${userId} AND r."entityType" = 'PROJECT' AND r."entityId" = p."id"
`;

function matches({ q, starredOnly }: DirectoryFilter): Prisma.Sql {
  const all = [Prisma.sql`TRUE`];
  if (q) {
    // Escaped, so "100%" looks for a percent sign.
    const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
    all.push(
      Prisma.sql`(p."name" ILIKE ${like} OR p."key" ILIKE ${like} OR p."description" ILIKE ${like})`,
    );
  }
  if (starredOnly) all.push(Prisma.sql`f."id" IS NOT NULL`);
  return Prisma.join(all, " AND ");
}

// The columns hold UTC without saying so. A Date would be converted to the
// connection's own time zone on the way in, so it is sent as UTC text.
const utc = (date: Date) => Prisma.sql`${date.toISOString().slice(0, -1)}::timestamp`;

export const ProjectDirectoryRepository = {
  /** One page in order, plus one row when there are more. */
  page(
    filter: DirectoryFilter,
    { after, take }: { after: ProjectPosition | null; take: number },
  ): Promise<ProjectDirectoryRow[]> {
    const from = after
      ? Prisma.sql`AND (
          f."id" IS NOT NULL, COALESCE(r."lastInteractedAt", ${NEVER}), p."createdAt", p."id"
        ) < (${after.starred}, ${utc(after.openedAt)}, ${utc(after.createdAt)}, ${after.id})`
      : Prisma.empty;
    return prisma.$queryRaw<ProjectDirectoryRow[]>`
      SELECT
        p."id", p."key", p."name", p."description", p."status"::text AS "status", p."createdAt",
        f."id" IS NOT NULL AS "starred",
        COALESCE(r."lastInteractedAt", ${NEVER}) AS "openedAt"
      ${FROM(filter.userId)}
      WHERE p."organizationId" = ${filter.organizationId}
        AND p."deletedAt" IS NULL
        AND p."status"::text = ${filter.status}
        AND ${matches(filter)}
        ${from}
      ORDER BY "starred" DESC, "openedAt" DESC, p."createdAt" DESC, p."id" DESC
      LIMIT ${take + 1}
    `;
  },

  async counts(filter: DirectoryFilter) {
    const [row] = await prisma.$queryRaw<
      {
        active: number;
        archived: number;
        starred: number;
        total: number;
        otherStatusTotal: number;
      }[]
    >`
      SELECT
        COUNT(*) FILTER (WHERE p."status" = 'ACTIVE')::int AS "active",
        COUNT(*) FILTER (WHERE p."status" = 'ARCHIVED')::int AS "archived",
        COUNT(*) FILTER (WHERE p."status" = 'ACTIVE' AND f."id" IS NOT NULL)::int AS "starred",
        COUNT(*) FILTER (WHERE p."status"::text = ${filter.status} AND ${matches(filter)})::int
          AS "total",
        COUNT(*) FILTER (WHERE p."status"::text <> ${filter.status} AND ${matches(filter)})::int
          AS "otherStatusTotal"
      ${FROM(filter.userId)}
      WHERE p."organizationId" = ${filter.organizationId} AND p."deletedAt" IS NULL
    `;
    return row!;
  },

  /**
   * The first `perProject` members of each project, leads first, with the totals
   * on every row. Numbered in the database: a project can have 500 members, and
   * the page shows four.
   */
  async people(projectIds: string[], perProject: number): Promise<ProjectPersonRow[]> {
    if (projectIds.length === 0) return [];
    return prisma.$queryRaw<ProjectPersonRow[]>`
      SELECT "projectId", "userId", "name", "avatarUrl", "isLead", "memberCount", "leadCount"
      FROM (
        SELECT
          m."projectId", m."userId", u."name", u."avatarUrl",
          m."role" = 'LEAD' AS "isLead",
          ROW_NUMBER() OVER (
            PARTITION BY m."projectId"
            ORDER BY (m."role" = 'LEAD') DESC, m."createdAt", m."id"
          ) AS "position",
          (COUNT(*) OVER (PARTITION BY m."projectId"))::int AS "memberCount",
          (COUNT(*) FILTER (WHERE m."role" = 'LEAD') OVER (PARTITION BY m."projectId"))::int
            AS "leadCount"
        FROM "project_members" m
        JOIN "users" u ON u."id" = m."userId"
        WHERE m."projectId" IN (${Prisma.join(projectIds)}) AND m."deletedAt" IS NULL
      ) ranked
      WHERE "position" <= ${perProject}
      ORDER BY "projectId", "position"
    `;
  },

  myMemberships(projectIds: string[], userId: string) {
    return prisma.projectMember.findMany({
      where: { projectId: { in: projectIds }, userId, deletedAt: null },
      select: { projectId: true, role: true },
    });
  },

  issuesByStatus(projectIds: string[]) {
    return prisma.issue.groupBy({
      by: ["projectId", "status"],
      where: { projectId: { in: projectIds }, deletedAt: null },
      _count: { _all: true },
    });
  },

  /** At most one per project (07_sprint.md BR-1). */
  activeSprints(projectIds: string[]) {
    return prisma.sprint.findMany({
      where: { projectId: { in: projectIds }, status: "ACTIVE", deletedAt: null },
      select: { id: true, name: true, projectId: true },
    });
  },

  async sprintIssuesByStatus(sprintIds: string[]) {
    if (sprintIds.length === 0) return [];
    return prisma.issue.groupBy({
      by: ["sprintId", "status"],
      where: { sprintId: { in: sprintIds }, deletedAt: null },
      _count: { _all: true },
    });
  },
};
