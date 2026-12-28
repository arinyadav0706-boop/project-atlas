import { Prisma } from "@prisma/client";
import { insensitiveContains } from "@/shared/lib/insensitive-equals";
import { prisma } from "@/shared/lib/db";
import type {
  SearchIssueRow,
  SearchPersonRow,
  SearchProjectRow,
} from "@/features/search/types/search.types";

// The swappable search seam (ADR-0021 §2). All query logic lives here; the
// service and UI depend only on the row/DTO shapes. Moving to an external
// engine later is a new implementation of THIS interface — nothing above it
// changes. Prisma is imported only in *.repository.ts (Feature Architecture §4).
//
// The to_tsvector expressions below MUST match the GIN expression indexes in
// migration 20260723130000_search_fts byte-for-byte, or Postgres skips them.

// A prefix tsquery: sanitize to alphanumeric terms (no tsquery-syntax
// injection, BR-4/ADR-0021 §1), append `:*` to each so it matches "as you
// type", and AND the terms together. Returns "" when nothing usable remains.
function toPrefixTsquery(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((term) => `${term}:*`)
    .join(" & ");
}

// A parameterized ILIKE pattern for issue-key matches (BR-3). LIKE wildcards
// in user input are escaped so they match literally — the value is still bound
// as a parameter, never concatenated into SQL.
function toKeyLike(raw: string): string {
  const escaped = raw.trim().replace(/[%_\\]/g, "\\$&");
  return `%${escaped}%`;
}

const ISSUE_TSV = Prisma.sql`to_tsvector('english', coalesce(i."title", '') || ' ' || coalesce(i."description", ''))`;
const PROJECT_TSV = Prisma.sql`to_tsvector('english', coalesce(p."name", '') || ' ' || coalesce(p."key", ''))`;

// What a palette row and its preview draw (12_search BR-8), so the preview
// needs no second read: a second read through IssueService.get would record a
// view in recent_items for every row the person arrowed past.
const ISSUE_COLUMNS = Prisma.sql`
  i."id", i."key", i."title", i."projectId", p."key" AS "projectKey", p."name" AS "projectName",
  i."type"::text AS "type", ws."name" AS "statusName", ws."category"::text AS "statusCategory",
  ws."color" AS "statusColor", i."priority"::text AS "priority", i."storyPoints", i."dueDate",
  i."assigneeId", u."name" AS "assigneeName", u."avatarUrl" AS "assigneeAvatarUrl",
  s."name" AS "sprintName", left(i."description", 600) AS "description"`;

const ISSUE_JOINS = Prisma.sql`
  FROM "issues" i
  JOIN "projects" p ON p."id" = i."projectId"
  JOIN "workflow_statuses" ws ON ws."id" = i."statusId"
  LEFT JOIN "users" u ON u."id" = i."assigneeId"
  LEFT JOIN "sprints" s ON s."id" = i."sprintId"`;

function issueMatch(organizationId: string, rawQuery: string) {
  const tsquery = toPrefixTsquery(rawQuery);
  const keyLike = toKeyLike(rawQuery);
  const match: Prisma.Sql[] = [Prisma.sql`i."key" ILIKE ${keyLike}`];
  if (tsquery) {
    match.push(Prisma.sql`${ISSUE_TSV} @@ to_tsquery('english', ${tsquery})`);
  }
  const where = Prisma.sql`p."organizationId" = ${organizationId}
        AND i."deletedAt" IS NULL
        AND p."deletedAt" IS NULL
        AND (${Prisma.join(match, " OR ")})`;
  const rank = tsquery
    ? Prisma.sql`ts_rank(${ISSUE_TSV}, to_tsquery('english', ${tsquery}))`
    : Prisma.sql`cast(0 as real)`;
  return { where, rank, keyLike };
}

function projectMatch(organizationId: string, rawQuery: string) {
  const tsquery = toPrefixTsquery(rawQuery);
  const keyLike = toKeyLike(rawQuery);
  const match: Prisma.Sql[] = [Prisma.sql`p."key" ILIKE ${keyLike}`];
  if (tsquery) {
    match.push(Prisma.sql`${PROJECT_TSV} @@ to_tsquery('english', ${tsquery})`);
  }
  const where = Prisma.sql`p."organizationId" = ${organizationId}
        AND p."deletedAt" IS NULL
        AND (${Prisma.join(match, " OR ")})`;
  const rank = tsquery
    ? Prisma.sql`ts_rank(${PROJECT_TSV}, to_tsquery('english', ${tsquery}))`
    : Prisma.sql`cast(0 as real)`;
  return { where, rank, keyLike };
}

// A project's star for the caller and its open issues (BR-8, Stitch 03).
function projectColumns(userId: string) {
  return Prisma.sql`p."id", p."key", p."name",
    EXISTS (
      SELECT 1 FROM "favorites" f
      WHERE f."userId" = ${userId} AND f."entityType" = 'PROJECT' AND f."entityId" = p."id"
    ) AS "starred",
    (
      SELECT count(*)::int FROM "issues" oi
      WHERE oi."projectId" = p."id" AND oi."deletedAt" IS NULL AND oi."status" <> 'DONE'
    ) AS "openIssues"`;
}

type PeopleScope = string[] | "ALL";

function peopleWhere(organizationId: string, rawQuery: string, scope: PeopleScope): Prisma.UserWhereInput {
  const q = rawQuery.trim();
  return {
    organizationId,
    isActive: true,
    deletedAt: null,
    OR: [
      { name: insensitiveContains(q) },
      { email: insensitiveContains(q) },
    ],
    ...(scope === "ALL"
      ? {}
      : { projectMemberships: { some: { projectId: { in: scope }, deletedAt: null } } }),
  };
}

export const SearchRepository = {
  // Issues in the caller's org (F-1), non-deleted, matching the body tsvector
  // or the key. Key matches sort first (BR-3), then ts_rank, then recency.
  async searchIssues(
    organizationId: string,
    rawQuery: string,
    limit: number,
  ): Promise<SearchIssueRow[]> {
    const { where, rank, keyLike } = issueMatch(organizationId, rawQuery);
    return prisma.$queryRaw<SearchIssueRow[]>`
      SELECT ${ISSUE_COLUMNS}
      ${ISSUE_JOINS}
      WHERE ${where}
      ORDER BY (i."key" ILIKE ${keyLike}) DESC, ${rank} DESC, i."updatedAt" DESC
      LIMIT ${limit}
    `;
  },

  // BR-7: how many match, counted no further than `cap`.
  async countIssues(organizationId: string, rawQuery: string, cap: number): Promise<number> {
    const { where } = issueMatch(organizationId, rawQuery);
    const [row] = await prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS "n" FROM (
        SELECT 1 FROM "issues" i JOIN "projects" p ON p."id" = i."projectId"
        WHERE ${where}
        LIMIT ${cap}
      ) t
    `;
    return row?.n ?? 0;
  },

  // Issues by id for the recent list (BR-10), in the caller's org, not deleted.
  issuesByIds(organizationId: string, ids: string[]): Promise<SearchIssueRow[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.$queryRaw<SearchIssueRow[]>`
      SELECT ${ISSUE_COLUMNS}
      ${ISSUE_JOINS}
      WHERE p."organizationId" = ${organizationId}
        AND i."deletedAt" IS NULL
        AND p."deletedAt" IS NULL
        AND i."id" IN (${Prisma.join(ids)})
    `;
  },

  // Projects in the caller's org (F-1), non-deleted, matching name/key.
  async searchProjects(
    organizationId: string,
    userId: string,
    rawQuery: string,
    limit: number,
  ): Promise<SearchProjectRow[]> {
    const { where, rank, keyLike } = projectMatch(organizationId, rawQuery);
    return prisma.$queryRaw<SearchProjectRow[]>`
      SELECT ${projectColumns(userId)}
      FROM "projects" p
      WHERE ${where}
      ORDER BY (p."key" ILIKE ${keyLike}) DESC, ${rank} DESC, p."updatedAt" DESC
      LIMIT ${limit}
    `;
  },

  async countProjects(organizationId: string, rawQuery: string, cap: number): Promise<number> {
    const { where } = projectMatch(organizationId, rawQuery);
    const [row] = await prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS "n" FROM (
        SELECT 1 FROM "projects" p WHERE ${where} LIMIT ${cap}
      ) t
    `;
    return row?.n ?? 0;
  },

  projectsByIds(organizationId: string, userId: string, ids: string[]): Promise<SearchProjectRow[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.$queryRaw<SearchProjectRow[]>`
      SELECT ${projectColumns(userId)}
      FROM "projects" p
      WHERE p."organizationId" = ${organizationId}
        AND p."deletedAt" IS NULL
        AND p."id" IN (${Prisma.join(ids)})
    `;
  },

  /**
   * People whose name or email contains the query (BR-9), within `scope`:
   * members of those projects, or everyone in the org for "ALL". The service
   * decides the scope; this only applies it.
   */
  searchPeople(
    organizationId: string,
    rawQuery: string,
    scope: PeopleScope,
    limit: number,
  ): Promise<SearchPersonRow[]> {
    return prisma.user.findMany({
      where: peopleWhere(organizationId, rawQuery, scope),
      select: { id: true, name: true, email: true, avatarUrl: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: limit,
    });
  },

  countPeople(organizationId: string, rawQuery: string, scope: PeopleScope, cap: number): Promise<number> {
    return prisma.user.count({ where: peopleWhere(organizationId, rawQuery, scope), take: cap });
  },
};
