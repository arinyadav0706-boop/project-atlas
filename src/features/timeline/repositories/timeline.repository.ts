import { Prisma } from "@prisma/client";
import { prisma } from "@/shared/lib/db";
import { issueFilterWhere } from "@/features/issues/repositories/issue-filter.repository";
import { countIssuesUpTo, issueWhereSql } from "@/features/issues/repositories/issue-where-sql.repository";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type { ResolvedPredicate } from "@/features/custom-fields/lib/field-predicate";

// Timeline (ADR-0047). Prisma lives only in `*.repository.ts`
// (Feature Architecture §4).

const rowSelect = {
  id: true,
  key: true,
  title: true,
  type: true,
  status: true,
  priority: true,
  startDate: true,
  dueDate: true,
  version: true,
  epicId: true,
  assignee: { select: { id: true, name: true, avatarUrl: true } },
  _count: {
    select: {
      linksIn: {
        where: { type: "BLOCKS" as const, source: { deletedAt: null, status: { not: "DONE" as const } } },
      },
    },
  },
} as const;

// A child an epic's roll-up spans (BR-6): live, with a due date. Any type and
// any project, as the epic's own page counts its children. `epicRollUps`
// spells the same two terms in SQL.
const liveDatedChild = { deletedAt: null, dueDate: { not: null } } satisfies Prisma.IssueWhereInput;

/** One undated epic's roll-up, in the shape Prisma's `groupBy` gave it. */
export interface EpicRollUp {
  epicId: string;
  _min: { startDate: Date | null; dueDate: Date | null };
  _max: { dueDate: Date | null };
}

/**
 * Epics carrying no due date of their own — the ONLY ones the roll-up is for
 * (BR-6). `datedIssues` requires a due date by definition, so an epic that has
 * none is absent from it; deriving the roll-up set from that result would mean
 * it never fired for exactly the epics it exists to serve.
 */
function undatedEpicWhere(
  projectId: string,
  filter: IssueFilter,
  predicates: ResolvedPredicate[],
): Prisma.IssueWhereInput {
  return {
    ...issueFilterWhere({ projectIds: [projectId] }, filter, predicates),
    type: "EPIC",
    dueDate: null,
  };
}

export const TimelineRepository = {
  /**
   * Dated issues for the chart: the soonest-DUE first (BR-10).
   *
   * `take + 1` so the service can tell "exactly at the cap" from "more than the
   * cap" without a second count — the difference decides whether the UI admits
   * to truncating.
   *
   * Ordered by `dueDate`, not `startDate`, and that is load-bearing. The chart
   * displays rows by effective start (`startDate ?? dueDate`), which SQL cannot
   * express without COALESCE — so ordering here by `startDate` would make the
   * database's "first 200" a different set from the one the service then sorts
   * and shows. The cap would silently drop rows the chart had already decided
   * to draw, which is exactly the bug that lost a linked pair (and its arrow)
   * off the bottom of the chart.
   *
   * `dueDate` is total here — every row in this query has one, by definition —
   * so the cut is deterministic and the rule is one a person can state: the
   * next 200 things due.
   */
  datedIssues(
    projectId: string,
    filter: IssueFilter,
    predicates: ResolvedPredicate[],
    take: number,
  ) {
    return prisma.issue.findMany({
      where: {
        ...issueFilterWhere({ projectIds: [projectId] }, filter, predicates),
        // BR-2: a due date is the minimum for a bar. Nothing without one is
        // ever given an invented position.
        dueDate: { not: null },
      },
      select: rowSelect,
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
      take: take + 1,
    });
  },

  /** Undated issues for the tray (BR-12). */
  unscheduledIssues(
    projectId: string,
    filter: IssueFilter,
    predicates: ResolvedPredicate[],
    take: number,
  ) {
    return prisma.issue.findMany({
      where: {
        ...issueFilterWhere({ projectIds: [projectId] }, filter, predicates),
        // BR-18: a start with no due date is still unscheduled — a bar needs a
        // due date (BR-2). Matching `startDate: null` too left those issues
        // on neither the chart nor the tray.
        dueDate: null,
      },
      select: rowSelect,
      orderBy: [{ rank: "asc" }, { id: "asc" }],
      take,
    });
  },

  /**
   * True totals for "200 of 236" and "Unscheduled 12" (BR-17).
   *
   * Counting stops at `cap + 1`, which bounds the work on a huge project; the
   * service clamps the result to the cap, which is what the response promises.
   * Through `countIssuesUpTo`, not Prisma's `count({ take })`, whose implicit
   * `ORDER BY id` sorted every match before the cap applied (PERF-37).
   */
  countByScheduled(
    projectId: string,
    filter: IssueFilter,
    predicates: ResolvedPredicate[],
    scheduled: boolean,
    cap: number,
  ) {
    return countIssuesUpTo(
      {
        ...issueFilterWhere({ projectIds: [projectId] }, filter, predicates),
        dueDate: scheduled ? { not: null } : null,
      },
      cap + 1,
    );
  },

  /**
   * The undated epics' roll-ups (BR-6), soonest rolled-up due date first, cut
   * in the database (PERF-31): per epic, the min start and min/max due of its
   * live dated children. The service turns each into a span.
   *
   * Only epics carrying no due date of their own: one that has dates keeps
   * them (BR-6), and `datedIssues` already draws it. An epic with no live
   * dated child has nothing to span, so it never appears here.
   *
   * The first `take` by rolled-up due date, PLUS every epic whose roll-up is
   * due on the same day as the last of them. The service breaks a same-day
   * tie by key, and that order is JavaScript's `localeCompare`, which no
   * database collation promises to match; bringing every epic tied on the
   * boundary day keeps the service's cut exactly what it was when it saw
   * every epic.
   *
   * Raw SQL driven from the epics (PERF-38, ADR-0047 amendment): a `LATERAL`
   * per epic reads its children off `issues_epicId_idx`, so the work is the
   * project's epics and their children. Prisma's `groupBy` joined the epics
   * against a seq scan of every live dated issue in the table, because
   * children may sit in any project (BR-6), and the boundary-day ties were a
   * second such read; here one window does both. The epics come from the
   * filter's translation (`issueWhereSql`) or, for a filter it doesn't know,
   * from Prisma by id: what a filter means stays in `issueFilterWhere`.
   * `date_trunc` on a `timestamp` (UTC wall clock) column is the UTC day
   * `startOfDay` gives, whatever the session's zone (RP-26).
   */
  async epicRollUps(
    projectId: string,
    filter: IssueFilter,
    predicates: ResolvedPredicate[],
    take: number,
  ): Promise<EpicRollUp[]> {
    const where = undatedEpicWhere(projectId, filter, predicates);
    const translated = issueWhereSql(where);
    let epics: Prisma.Sql;
    if (translated) {
      epics = Prisma.sql`SELECT "issues"."id" FROM "issues" WHERE ${translated}`;
    } else {
      const ids = (await prisma.issue.findMany({ where, select: { id: true } })).map((e) => e.id);
      if (ids.length === 0) return [];
      epics = Prisma.sql`SELECT "id" FROM unnest(${ids}::text[]) AS "u"("id")`;
    }
    const rows = await prisma.$queryRaw<
      { epicId: string; minStart: Date | null; minDue: Date | null; maxDue: Date | null }[]
    >`
      WITH "epics" AS (${epics}),
      "rolled" AS (
        SELECT "e"."id" AS "epicId", "r"."minStart", "r"."minDue", "r"."maxDue",
               ROW_NUMBER() OVER (ORDER BY "r"."maxDue", "e"."id") AS "n"
        FROM "epics" AS "e"
        CROSS JOIN LATERAL (
          SELECT MIN("c"."startDate") AS "minStart", MIN("c"."dueDate") AS "minDue", MAX("c"."dueDate") AS "maxDue"
          FROM "issues" AS "c"
          WHERE "c"."epicId" = "e"."id" AND "c"."deletedAt" IS NULL AND "c"."dueDate" IS NOT NULL
        ) AS "r"
        WHERE "r"."maxDue" IS NOT NULL
      )
      SELECT "epicId", "minStart", "minDue", "maxDue" FROM "rolled"
      WHERE "n" <= ${take}
         OR date_trunc('day', "maxDue") = (SELECT date_trunc('day', "maxDue") FROM "rolled" WHERE "n" = ${take})
      ORDER BY "n"`;
    return rows.map((r) => ({
      epicId: r.epicId,
      _min: { startDate: r.minStart, dueDate: r.minDue },
      _max: { dueDate: r.maxDue },
    }));
  },

  /**
   * How many undated epics roll up at all, for "200 of N" (BR-17). Bounded
   * like `countByScheduled`; the service clamps the sum to the same cap.
   * Left on Prisma's `count({ take })`: the `children` relation is outside
   * what `issueWhereSql` translates, and the set is a project's undated epics,
   * measured at 6–12 ms for 1,000 of them (PERF-37, ADR-0104).
   */
  countRolledUpEpics(
    projectId: string,
    filter: IssueFilter,
    predicates: ResolvedPredicate[],
    cap: number,
  ) {
    return prisma.issue.count({
      where: {
        ...undatedEpicWhere(projectId, filter, predicates),
        children: { some: liveDatedChild },
      },
      take: cap + 1,
    });
  },

  /**
   * Of these epics, the ones with a live dated child: drawn from their
   * children, so the tray does not offer them too. Bounded by the tray.
   */
  async epicsWithDatedChildren(epicIds: string[]): Promise<Set<string>> {
    if (epicIds.length === 0) return new Set();
    const rows = await prisma.issue.findMany({
      where: { id: { in: epicIds }, type: "EPIC", children: { some: liveDatedChild } },
      select: { id: true },
    });
    return new Set(rows.map((r) => r.id));
  },

  /** Whole rows for the rolled-up epics that made the cut. */
  rowsByIds(ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.issue.findMany({ where: { id: { in: ids } }, select: rowSelect });
  },

  /** Sprint bands (BR-9). Only sprints that have real dates to draw. */
  sprintsWithDates(projectId: string) {
    return prisma.sprint.findMany({
      where: {
        projectId,
        deletedAt: null,
        startDate: { not: null },
        endDate: { not: null },
      },
      select: { id: true, name: true, status: true, startDate: true, endDate: true },
      orderBy: { startDate: "asc" },
    });
  },

  /**
   * BLOCKS edges where BOTH ends are on screen (BR-7).
   *
   * An arrow to a bar that is not drawn is a line into empty space, so the
   * query is bounded by the visible set rather than by the project.
   */
  linksAmong(issueIds: string[]) {
    if (issueIds.length === 0) return Promise.resolve([]);
    return prisma.issueLink.findMany({
      where: {
        type: "BLOCKS",
        sourceId: { in: issueIds },
        targetId: { in: issueIds },
      },
      select: { id: true, sourceId: true, targetId: true },
    });
  },

  /** Version-checked reschedule (ADR-0011). Null on a lost update. */
  async setScheduleWithVersion(
    id: string,
    expectedVersion: number,
    data: { startDate?: Date | null; dueDate?: Date | null },
    actorId: string,
  ) {
    const result = await prisma.issue.updateMany({
      where: { id, version: expectedVersion, deletedAt: null },
      data: {
        ...(data.startDate !== undefined ? { startDate: data.startDate } : {}),
        ...(data.dueDate !== undefined ? { dueDate: data.dueDate } : {}),
        version: { increment: 1 },
        updatedBy: actorId,
      },
    });
    if (result.count === 0) return null;
    return prisma.issue.findFirst({ where: { id }, select: rowSelect });
  },
};
