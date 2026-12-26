import { Prisma } from "@prisma/client";
import { prisma } from "@/shared/lib/db";
import { statusCategoryOf } from "@/features/workflow/lib/status-history";

// Prisma is imported ONLY in *.repository.ts. Home reads existing entities
// (issues/projects) scoped to the caller; personalization tables have their own
// repositories. Every read here is bounded.

// Shape matching IssueListItemDto (see issues/types) so the service maps 1:1.
const issueCardSelect = {
  id: true,
  projectId: true,
  key: true,
  type: true,
  title: true,
  status: true,
  priority: true,
  storyPoints: true,
  dueDate: true,
  updatedAt: true,
  version: true,
  assignee: { select: { id: true, name: true, avatarUrl: true } },
  project: { select: { name: true } },
} as const;

// A safety bound, not a page size: one person finishing more than this many
// issues in 30 days is not a real workload, so below it the count is exact.
const COMPLETED_CANDIDATE_CAP = 1000;

// "Blocked" (ADR-0046 §3): an open BLOCKS link from a live, unfinished issue.
const BLOCKED = {
  linksIn: { some: { type: "BLOCKS" as const, source: { deletedAt: null, status: { not: "DONE" as const } } } },
};

/** BR-13: whose list a My work tab is, as one `where` for the list and its counts. */
export type WorkTabKey = "assigned" | "reported" | "mentioned";

function workTabWhere(projectIds: string[], userId: string, tab: WorkTabKey): Prisma.IssueWhereInput {
  const open = { projectId: { in: projectIds }, deletedAt: null, status: { not: "DONE" as const } };
  if (tab === "assigned") return { ...open, assigneeId: userId };
  if (tab === "reported") return { ...open, reporterId: userId };
  // The issue filter's `mentionedUserId` (22_saved_views BR-14b), so "View all" lists the same set.
  return { ...open, comments: { some: { deletedAt: null, mentions: { some: { userId, deletedAt: null } } } } };
}

export const HomeRepository = {
  // Active projects in the caller's org that they are a member of — the scope
  // for every personal section (BR-7).
  memberProjectIds(organizationId: string, userId: string) {
    return prisma.projectMember.findMany({
      where: {
        userId,
        deletedAt: null,
        project: { organizationId, status: "ACTIVE", deletedAt: null },
      },
      select: { projectId: true },
    });
  },

  // BR-1: my open assigned work, across projects, due/priority ordered.
  myWork(projectIds: string[], userId: string, take: number) {
    return prisma.issue.findMany({
      where: {
        projectId: { in: projectIds },
        assigneeId: userId,
        deletedAt: null,
        status: { not: "DONE" },
      },
      select: issueCardSelect,
      orderBy: [
        { dueDate: { sort: "asc", nulls: "last" } },
        { priority: "desc" },
        { updatedAt: "desc" },
        { id: "asc" },
      ],
      take,
    });
  },

  // BR-8 / BR-13: a tab's real size, and how much of it is due this week.
  async workTabCounts(projectIds: string[], userId: string, tab: WorkTabKey, monday: Date, nextMonday: Date) {
    const where = workTabWhere(projectIds, userId, tab);
    const [total, dueThisWeek] = await Promise.all([
      prisma.issue.count({ where }),
      prisma.issue.count({ where: { ...where, dueDate: { gte: monday, lt: nextMonday } } }),
    ]);
    return { total, dueThisWeek };
  },

  // BR-10 / BR-18: the Summary row's counts. The due window comes from the
  // period; overdue is counted on its own, never inside it (12_Metrics).
  async summaryCounts(projectIds: string[], userId: string, dueFrom: Date, dueBefore: Date, today: Date) {
    const mine = { projectId: { in: projectIds }, assigneeId: userId, deletedAt: null };
    const open = { ...mine, status: { not: "DONE" as const } };
    const [openCount, due, overdue, inProgress, inReview, blocked, projects] = await Promise.all([
      prisma.issue.count({ where: open }),
      prisma.issue.count({ where: { ...open, dueDate: { gte: dueFrom, lt: dueBefore } } }),
      prisma.issue.count({ where: { ...open, dueDate: { lt: today } } }),
      prisma.issue.count({ where: { ...mine, status: "IN_PROGRESS" } }),
      prisma.issue.count({ where: { ...mine, status: "IN_REVIEW" } }),
      // The same predicate as the issue filter's `blocked` (ADR-0046 §3): a
      // blocker that is finished or deleted no longer blocks.
      prisma.issue.count({ where: { ...open, ...BLOCKED } }),
      prisma.issue.groupBy({ by: ["projectId"], where: open }),
    ]);
    return { open: openCount, due, overdue, inProgress, inReview, blocked, projects: projects.length };
  },

  // BR-10 "Completed": each of my issues' moves into DONE since `since`. Issue
  // has no completed-at column, so the audit log is the record. Candidates are
  // my DONE issues touched since then (a transition bumps updatedAt), which
  // keeps the audit read to ids that can possibly match.
  async completions(projectIds: string[], userId: string, since: Date) {
    const candidates = await prisma.issue.findMany({
      where: {
        projectId: { in: projectIds },
        assigneeId: userId,
        deletedAt: null,
        status: "DONE",
        updatedAt: { gte: since },
      },
      select: { id: true },
      take: COMPLETED_CANDIDATE_CAP,
    });
    if (candidates.length === 0) return [];
    const rows = await prisma.auditLog.findMany({
      where: {
        entityType: "Issue",
        action: "ISSUE_STATUS_CHANGED",
        entityId: { in: candidates.map((c) => c.id) },
        createdAt: { gte: since },
        // Both row shapes; statusCategoryOf then rules out a status that is
        // only NAMED "DONE" (projects rename their columns).
        OR: [
          { afterData: { path: ["category"], equals: "DONE" } },
          { afterData: { path: ["status"], equals: "DONE" } },
        ],
      },
      select: { entityId: true, afterData: true, createdAt: true },
    });
    return rows
      .filter((r) => statusCategoryOf(r.afterData) === "DONE")
      .map((r) => ({ issueId: r.entityId, at: r.createdAt }));
  },

  // BR-19: ACTIVE, dated sprints in my projects, with my issues in each split open/done.
  async mySprintCandidates(projectIds: string[], userId: string) {
    const groups = await prisma.issue.groupBy({
      by: ["sprintId", "status"],
      where: {
        projectId: { in: projectIds },
        assigneeId: userId,
        deletedAt: null,
        sprint: { status: "ACTIVE", deletedAt: null, startDate: { not: null }, endDate: { not: null } },
      },
      _count: { _all: true },
    });
    const ids = [...new Set(groups.flatMap((g) => (g.sprintId ? [g.sprintId] : [])))];
    if (ids.length === 0) return [];
    const sprints = await prisma.sprint.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, projectId: true, startDate: true, endDate: true },
    });
    return sprints.map((sprint) => {
      const mine = groups.filter((g) => g.sprintId === sprint.id);
      return {
        ...sprint,
        open: mine.filter((g) => g.status !== "DONE").reduce((n, g) => n + g._count._all, 0),
        all: mine.reduce((n, g) => n + g._count._all, 0),
      };
    });
  },

  // BR-17: my open work by status, optionally only one sprint's.
  async statusMix(projectIds: string[], userId: string, sprintId: string | null) {
    const open = {
      projectId: { in: projectIds },
      assigneeId: userId,
      deletedAt: null,
      status: { not: "DONE" as const },
      ...(sprintId ? { sprintId } : {}),
    };
    const [byStatus, blocked] = await Promise.all([
      prisma.issue.groupBy({ by: ["status"], where: open, _count: { _all: true } }),
      prisma.issue.count({ where: { ...open, ...BLOCKED } }),
    ]);
    const count = (status: string) => byStatus.find((g) => g.status === status)?._count._all ?? 0;
    return { todo: count("TODO"), inProgress: count("IN_PROGRESS"), inReview: count("IN_REVIEW"), blocked };
  },

  // BR-21 attention sources. Each is bounded and scoped to my member projects.
  blockersOnMine(projectIds: string[], userId: string, since: Date, take: number) {
    return prisma.issueLink.findMany({
      where: {
        type: "BLOCKS",
        createdAt: { gte: since },
        source: { deletedAt: null, status: { not: "DONE" } },
        target: { projectId: { in: projectIds }, assigneeId: userId, deletedAt: null, status: { not: "DONE" } },
      },
      select: {
        id: true,
        createdAt: true,
        createdBy: true,
        source: { select: { key: true, title: true } },
        target: { select: { id: true, key: true, projectId: true } },
      },
      orderBy: { createdAt: "desc" },
      take,
    });
  },

  overdueMine(projectIds: string[], userId: string, today: Date, take: number) {
    return prisma.issue.findMany({
      where: {
        projectId: { in: projectIds },
        assigneeId: userId,
        deletedAt: null,
        status: { not: "DONE" },
        dueDate: { lt: today },
      },
      select: { id: true, key: true, title: true, projectId: true, dueDate: true },
      // The most recently missed first: they rank with the newest attention.
      orderBy: [{ dueDate: "desc" }, { id: "asc" }],
      take,
    });
  },

  mentionsOfMe(projectIds: string[], userId: string, since: Date, take: number) {
    return prisma.commentMention.findMany({
      where: {
        userId,
        deletedAt: null,
        createdAt: { gte: since },
        comment: {
          deletedAt: null,
          // Not my own; a rule's comment has no author and still counts (SQL's
          // NOT (authorId = me) would silently drop those nulls).
          OR: [{ authorId: null }, { authorId: { not: userId } }],
          issue: { projectId: { in: projectIds }, deletedAt: null },
        },
      },
      select: {
        id: true,
        createdAt: true,
        comment: {
          select: {
            id: true,
            parentCommentId: true,
            body: true,
            authorId: true,
            automationRuleId: true,
            author: { select: { name: true } },
            issue: { select: { id: true, key: true, title: true, projectId: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take,
    });
  },

  // BR-13 "Reported by me": the BR-1 query, keyed on the reporter.
  myReported(projectIds: string[], userId: string, take: number) {
    return prisma.issue.findMany({
      where: {
        projectId: { in: projectIds },
        reporterId: userId,
        deletedAt: null,
        status: { not: "DONE" },
      },
      select: issueCardSelect,
      orderBy: [
        { dueDate: { sort: "asc", nulls: "last" } },
        { priority: "desc" },
        { updatedAt: "desc" },
        { id: "asc" },
      ],
      take,
    });
  },

  // BR-13 "Mentioned": open issues, one per row, by their latest mention of
  // me. Grouped in SQL: reading mentions and deduping afterwards came up short
  // whenever a few busy issues held most of the mentions.
  async mentionedIssueIds(projectIds: string[], userId: string, take: number): Promise<string[]> {
    if (projectIds.length === 0) return [];
    const rows = await prisma.$queryRaw<{ issueId: string }[]>`
      SELECT c."issueId" AS "issueId"
      FROM comment_mentions m
      JOIN comments c ON c.id = m."commentId"
      JOIN issues i ON i.id = c."issueId"
      WHERE m."userId" = ${userId}
        AND m."deletedAt" IS NULL
        AND c."deletedAt" IS NULL
        AND i."deletedAt" IS NULL
        AND i.status <> 'DONE'
        AND i."projectId" IN (${Prisma.join(projectIds)})
      GROUP BY c."issueId"
      ORDER BY MAX(m."createdAt") DESC, c."issueId" ASC
      LIMIT ${take}`;
    return rows.map((r) => r.issueId);
  },

  // BR-14: the issues whose activity is "about my work" — assigned to me or
  // reported by me — most recently touched first, capped so the event reads
  // below always get a bounded IN list.
  activityCandidates(projectIds: string[], userId: string, take: number) {
    return prisma.issue.findMany({
      where: {
        projectId: { in: projectIds },
        deletedAt: null,
        OR: [{ assigneeId: userId }, { reporterId: userId }],
      },
      select: { id: true, key: true, title: true, projectId: true },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take,
    });
  },

  // BR-14 comments: everyone's but mine. A rule's comment has no author, and
  // `authorId <> me` alone would drop it (SQL NULL never compares unequal).
  recentComments(issueIds: string[], userId: string, since: Date, take: number) {
    return prisma.comment.findMany({
      where: {
        issueId: { in: issueIds },
        deletedAt: null,
        createdAt: { gte: since },
        OR: [{ authorId: null }, { authorId: { not: userId } }],
      },
      select: {
        id: true,
        issueId: true,
        body: true,
        createdAt: true,
        author: { select: { id: true, name: true, avatarUrl: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take,
    });
  },

  // BR-14 status changes and reassignments, from the audit trail.
  recentIssueEvents(
    issueIds: string[],
    userId: string,
    since: Date,
    actions: ("ISSUE_STATUS_CHANGED" | "ISSUE_ASSIGNEE_CHANGED")[],
    take: number,
  ) {
    return prisma.auditLog.findMany({
      where: {
        entityType: "Issue",
        action: { in: actions },
        entityId: { in: issueIds },
        createdAt: { gte: since },
        OR: [{ actorId: null }, { actorId: { not: userId } }],
      },
      select: { id: true, action: true, entityId: true, actorId: true, afterData: true, createdAt: true },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take,
    });
  },

  usersByIds(ids: string[], organizationId: string) {
    return prisma.user.findMany({
      where: { id: { in: ids }, organizationId },
      select: { id: true, name: true, avatarUrl: true },
    });
  },

  // BR-15: three grouped reads for the whole strip, whatever its length.
  async projectStats(projectIds: string[]) {
    const [byStatus, activeSprints, members] = await Promise.all([
      prisma.issue.groupBy({
        by: ["projectId", "status"],
        where: { projectId: { in: projectIds }, deletedAt: null },
        _count: { _all: true },
      }),
      prisma.sprint.groupBy({
        by: ["projectId"],
        where: { projectId: { in: projectIds }, status: "ACTIVE", deletedAt: null },
        _count: { _all: true },
      }),
      prisma.projectMember.groupBy({
        by: ["projectId"],
        where: { projectId: { in: projectIds }, deletedAt: null },
        _count: { _all: true },
      }),
    ]);
    return { byStatus, activeSprints, members };
  },

  // BR-16: my open issues due from the start of today to the end of the window ([from, to)).
  upcomingDue(projectIds: string[], userId: string, from: Date, to: Date, take: number) {
    return prisma.issue.findMany({
      where: {
        projectId: { in: projectIds },
        assigneeId: userId,
        deletedAt: null,
        status: { not: "DONE" },
        dueDate: { gte: from, lt: to },
      },
      select: { id: true, key: true, title: true, projectId: true, dueDate: true },
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
      take,
    });
  },

  // BR-16: sprints starting (planned) or ending (active) inside the window.
  upcomingSprints(projectIds: string[], from: Date, to: Date, take: number) {
    return prisma.sprint.findMany({
      where: {
        projectId: { in: projectIds },
        deletedAt: null,
        project: { deletedAt: null },
        OR: [
          { status: "PLANNED", startDate: { gte: from, lt: to } },
          { status: "ACTIVE", endDate: { gte: from, lt: to } },
        ],
      },
      select: {
        id: true,
        name: true,
        status: true,
        startDate: true,
        endDate: true,
        project: { select: { id: true, key: true, name: true } },
      },
      orderBy: [{ startDate: "asc" }, { id: "asc" }],
      take,
    });
  },

  // Live issues for "Continue working" candidate ids, scoped + not done. Order
  // is re-applied by the engagement score in the service.
  issuesByIds(ids: string[], projectIds: string[]) {
    return prisma.issue.findMany({
      where: {
        id: { in: ids },
        projectId: { in: projectIds },
        deletedAt: null,
        status: { not: "DONE" },
      },
      select: issueCardSelect,
    });
  },

  // Candidates for the "assigned & changed since I looked" attention source.
  attentionCandidates(projectIds: string[], userId: string, take: number) {
    return prisma.issue.findMany({
      where: {
        projectId: { in: projectIds },
        assigneeId: userId,
        deletedAt: null,
        status: { not: "DONE" },
      },
      select: {
        id: true,
        key: true,
        title: true,
        projectId: true,
        updatedAt: true,
        updatedBy: true,
      },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take,
    });
  },

  // Lean project rows for the Home strip, scoped to active + in-org.
  projectsByIds(ids: string[], organizationId: string) {
    return prisma.project.findMany({
      where: { id: { in: ids }, organizationId, status: "ACTIVE", deletedAt: null },
      select: { id: true, key: true, name: true, description: true },
    });
  },
};
