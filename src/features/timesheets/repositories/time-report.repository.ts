import { Prisma } from "@prisma/client";
import { prisma } from "@/shared/lib/db";
import { sheetSelect } from "@/features/timesheets/repositories/timesheet.repository";

// Time reports (36_time_reports v2, ADR-0085). Read-only aggregates over
// work_logs. Prisma only here.
//
// One FROM/WHERE serves every query, so each grouping counts exactly the same
// logs and the totals reconcile (BR-4). Issue lines take their project through
// the issue; soft-deleted issues, projects, activities and clients drop out
// (BR-14), while archived ones still group their past time. Every read is
// bounded by the organization, the period (≤ 366 days, validated upstream)
// and, outside an org-wide scope, the people in scope — served by the
// (organizationId, workDate) and (userId, workDate) indexes.
//
// A log's client is the one stored on it (activity lines) or else its
// project's (issue lines can't store one — work_logs_tags_only_on_activities),
// so a client's row carries the time on its projects (Stitch 31d).

export interface ReportFilter {
  organizationId: string;
  /** null = everyone in the organization (a VIEW_TIME_REPORTS scope). */
  userIds: string[] | null;
  from: string;
  to: string;
  approvedOnly: boolean;
  projectId?: string;
  activityId?: string;
  clientId?: string;
}

const FROM = Prisma.sql`
  FROM "work_logs" wl
  JOIN "timesheets" t ON t."id" = wl."timesheetId"
  LEFT JOIN "issues" i ON i."id" = wl."issueId"
  LEFT JOIN "projects" p ON p."id" = COALESCE(wl."projectId", i."projectId")
  LEFT JOIN "activities" a ON a."id" = wl."activityId"
  LEFT JOIN "clients" sc ON sc."id" = wl."clientId"
  LEFT JOIN "clients" c ON c."id" = COALESCE(wl."clientId", p."clientId") AND c."deletedAt" IS NULL
`;

function where(f: ReportFilter): Prisma.Sql {
  const all = [
    Prisma.sql`wl."organizationId" = ${f.organizationId}`,
    Prisma.sql`wl."deletedAt" IS NULL`,
    Prisma.sql`wl."workDate" >= ${f.from}::date`,
    Prisma.sql`wl."workDate" <= ${f.to}::date`,
    Prisma.sql`(wl."issueId" IS NULL OR i."deletedAt" IS NULL)`,
    Prisma.sql`(p."id" IS NULL OR p."deletedAt" IS NULL)`,
    Prisma.sql`(wl."activityId" IS NULL OR a."deletedAt" IS NULL)`,
    Prisma.sql`(wl."clientId" IS NULL OR sc."deletedAt" IS NULL)`,
  ];
  if (f.userIds) all.push(Prisma.sql`wl."userId" = ANY(${f.userIds}::text[])`);
  if (f.approvedOnly) all.push(Prisma.sql`t."status" = 'APPROVED'`);
  if (f.projectId) all.push(Prisma.sql`p."id" = ${f.projectId}`);
  if (f.activityId) all.push(Prisma.sql`wl."activityId" = ${f.activityId}`);
  if (f.clientId) all.push(Prisma.sql`c."id" = ${f.clientId}`);
  return Prisma.sql`WHERE ${Prisma.join(all, " AND ")}`;
}

const SUMS = Prisma.sql`
  COALESCE(SUM(wl."minutes"), 0)::int AS "logged",
  COALESCE(SUM(CASE WHEN wl."billable" THEN wl."minutes" ELSE 0 END), 0)::int AS "billable"
`;

export interface GroupRow {
  key: string | null;
  logged: number;
  billable: number;
  people: number;
  days: number;
}

export type ReportGroupBy = "person" | "project" | "activity" | "client";

const GROUP_KEY: Record<ReportGroupBy, Prisma.Sql> = {
  person: Prisma.sql`wl."userId"`,
  project: Prisma.sql`p."id"`,
  activity: Prisma.sql`wl."activityId"`,
  client: Prisma.sql`c."id"`,
};

export interface DetailRow {
  id: string;
  workDate: Date;
  minutes: number;
  billable: boolean;
  note: string | null;
  userName: string;
  userEmail: string;
  teamName: string | null;
  projectName: string | null;
  issueKey: string | null;
  issueTitle: string | null;
  activityName: string | null;
  categoryName: string | null;
  clientName: string | null;
  status: string;
}

export const TimeReportRepository = {
  async totals(f: ReportFilter) {
    const [row] = await prisma.$queryRaw<
      { logged: number; billable: number; people: number; days: number; logs: number }[]
    >(Prisma.sql`
      SELECT ${SUMS},
        COUNT(DISTINCT wl."userId")::int AS "people",
        COUNT(DISTINCT wl."workDate")::int AS "days",
        COUNT(*)::int AS "logs"
      ${FROM} ${where(f)}
    `);
    return row ?? { logged: 0, billable: 0, people: 0, days: 0, logs: 0 };
  },

  async byDay(f: ReportFilter) {
    return prisma.$queryRaw<{ day: Date; logged: number; billable: number }[]>(Prisma.sql`
      SELECT wl."workDate" AS "day", ${SUMS}
      ${FROM} ${where(f)}
      GROUP BY wl."workDate"
    `);
  },

  /** One row per group key (bounded: people in the org, projects, activities, clients). */
  async groups(f: ReportFilter, by: ReportGroupBy): Promise<GroupRow[]> {
    const key = GROUP_KEY[by];
    return prisma.$queryRaw<GroupRow[]>(Prisma.sql`
      SELECT ${key} AS "key", ${SUMS},
        COUNT(DISTINCT wl."userId")::int AS "people",
        COUNT(DISTINCT wl."workDate")::int AS "days"
      ${FROM} ${where(f)}
      GROUP BY ${key}
    `);
  },

  /** A person's work items (BR-9): one row per issue or activity line. */
  async items(f: ReportFilter, offset: number, take: number) {
    const rows = await prisma.$queryRaw<
      {
        issueId: string | null;
        activityId: string | null;
        projectId: string | null;
        clientId: string | null;
        logged: number;
        billable: number;
        total: number;
      }[]
    >(Prisma.sql`
      SELECT wl."issueId" AS "issueId", wl."activityId" AS "activityId", p."id" AS "projectId",
        c."id" AS "clientId", ${SUMS}, (COUNT(*) OVER ())::int AS "total"
      ${FROM} ${where(f)}
      GROUP BY wl."issueId", wl."activityId", p."id", c."id"
      ORDER BY "logged" DESC, wl."issueId" NULLS LAST, wl."activityId" NULLS LAST, p."id" NULLS LAST, c."id" NULLS LAST
      OFFSET ${offset} LIMIT ${take}
    `);
    return rows;
  },

  /** Weeks overlapping the period for one person, with minutes inside it (≤ 53). */
  async weeks(f: ReportFilter & { userId: string }) {
    const inPeriod = { ...f, userIds: [f.userId] };
    const [sheets, minutes] = await Promise.all([
      prisma.timesheet.findMany({
        where: {
          organizationId: f.organizationId,
          userId: f.userId,
          deletedAt: null,
          periodStart: { lte: new Date(`${f.to}T00:00:00.000Z`) },
          periodEnd: { gte: new Date(`${f.from}T00:00:00.000Z`) },
        },
        select: sheetSelect,
        orderBy: { periodStart: "asc" },
        take: 60,
      }),
      prisma.$queryRaw<{ timesheetId: string; logged: number }[]>(Prisma.sql`
        SELECT wl."timesheetId" AS "timesheetId", ${SUMS}
        ${FROM} ${where(inPeriod)}
        GROUP BY wl."timesheetId"
      `),
    ]);
    return { sheets, minutes };
  },

  async countLogs(f: ReportFilter): Promise<number> {
    const [row] = await prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
      SELECT COUNT(*)::int AS "n" ${FROM} ${where(f)}
    `);
    return row?.n ?? 0;
  },

  /** One batch of the Detailed CSV, keyset on (workDate, id) (BR-19). */
  async detail(f: ReportFilter, after: { workDate: string; id: string } | null, take: number) {
    const cursor = after
      ? Prisma.sql`AND (wl."workDate", wl."id") > (${after.workDate}::date, ${after.id})`
      : Prisma.empty;
    return prisma.$queryRaw<DetailRow[]>(Prisma.sql`
      SELECT wl."id", wl."workDate", wl."minutes", wl."billable", wl."note",
        u."name" AS "userName", u."email" AS "userEmail", tm."name" AS "teamName",
        p."name" AS "projectName",
        i."key" AS "issueKey",
        i."title" AS "issueTitle", a."name" AS "activityName", ac."name" AS "categoryName",
        c."name" AS "clientName", t."status"::text AS "status"
      ${FROM}
      JOIN "users" u ON u."id" = wl."userId"
      LEFT JOIN "activity_categories" ac ON ac."id" = a."categoryId"
      LEFT JOIN "team_memberships" m ON m."userId" = wl."userId"
      LEFT JOIN "teams" tm ON tm."id" = m."teamId" AND tm."deletedAt" IS NULL
      ${where(f)} ${cursor}
      ORDER BY wl."workDate", wl."id"
      LIMIT ${take}
    `);
  },

  // ── Names, one batched read each ─────────────────────────────────────────

  /** Active people (expected hours) — the scope's members, or the whole org. */
  activePeople(organizationId: string, userIds: string[] | null) {
    return prisma.user.findMany({
      where: {
        organizationId,
        isActive: true,
        deletedAt: null,
        ...(userIds ? { id: { in: userIds } } : {}),
      },
      select: { id: true, name: true, email: true, avatarUrl: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: 10_000,
    });
  },

  usersByIds(organizationId: string, ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.user.findMany({
      where: { organizationId, id: { in: ids } },
      select: { id: true, name: true, email: true, avatarUrl: true, isActive: true },
    });
  },

  userInOrg(organizationId: string, id: string) {
    return prisma.user.findFirst({
      where: { organizationId, id, deletedAt: null },
      select: { id: true, name: true, email: true, avatarUrl: true, isActive: true },
    });
  },

  projectsByIds(organizationId: string, ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.project.findMany({
      where: { organizationId, id: { in: ids } },
      select: { id: true, key: true, name: true, client: { select: { id: true, name: true } } },
    });
  },

  activitiesByIds(organizationId: string, ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.activity.findMany({
      where: { organizationId, id: { in: ids } },
      select: { id: true, name: true, archivedAt: true, category: { select: { name: true } } },
    });
  },

  clientsByIds(organizationId: string, ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.client.findMany({
      where: { organizationId, id: { in: ids } },
      select: { id: true, name: true, archivedAt: true },
    });
  },

  issuesByIds(ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.issue.findMany({
      where: { id: { in: ids } },
      select: { id: true, key: true, title: true, projectId: true },
    });
  },

  /** Projects per client in the report, for the client rows' sublabel. */
  async clientProjects(f: ReportFilter) {
    return prisma.$queryRaw<{ clientId: string; projectName: string }[]>(Prisma.sql`
      SELECT DISTINCT c."id" AS "clientId", p."name" AS "projectName"
      ${FROM} ${where(f)} AND c."id" IS NOT NULL AND p."id" IS NOT NULL
      LIMIT 2000
    `);
  },
};
