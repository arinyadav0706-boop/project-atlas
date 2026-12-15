import { prisma } from "@/shared/lib/db";
// The same filter language the Board uses (ADR-0008) — one translation, so the
// two surfaces cannot disagree about what a filter means.
import { issueFilterWhere } from "@/features/issues/repositories/issue-filter.repository";
import { issueCardSelect } from "@/features/issues/repositories/issue-card.repository";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";

// Prisma is imported ONLY in *.repository.ts. The backlog reads the Issue table
// filtered to one project's unscheduled issues (`sprintId = null`), ordered by
// the shared `rank` (ADR-0009/0013) — covered by issues(projectId, sprintId, rank).


// Keyset pagination — never return an unbounded set (Performance doc, standard
// #1). `id` is the final tiebreaker so the order is total and the cursor
// deterministic even if two ranks ever tie across statuses.
export const DEFAULT_BACKLOG_PAGE_SIZE = 50;
export const MAX_BACKLOG_PAGE_SIZE = 100;

export const BacklogRepository = {
  // One page of unscheduled issues ordered by rank. Fetches `take + 1` to let
  // the service detect whether a further page exists.
  listUnscheduled(
    projectId: string,
    filter: IssueFilter = {},
    page: { cursor?: string; take?: number } = {},
  ) {
    const take = Math.min(
      page.take ?? DEFAULT_BACKLOG_PAGE_SIZE,
      MAX_BACKLOG_PAGE_SIZE,
    );
    return prisma.issue.findMany({
      where: planningWhere(projectId, null, filter),
      select: issueCardSelect,
      orderBy: [{ rank: "asc" }, { id: "asc" }],
      take: take + 1,
      ...(page.cursor ? { cursor: { id: page.cursor }, skip: 1 } : {}),
    });
  },

  // Total under the active filter. The list is keyset-paginated, so without
  // this a filtered backlog could show "50 items" when it means "50 so far".
  countUnscheduled(projectId: string, filter: IssueFilter = {}) {
    return prisma.issue.count({ where: planningWhere(projectId, null, filter) });
  },

  // True per-epic counts for the grouped backlog (BR-11, ADR-0065): one
  // grouped count under the filter. Subtasks are already out, so an issue's
  // own epicId is its group.
  async epicCounts(projectId: string, filter: IssueFilter = {}) {
    const rest = { ...filter };
    delete rest.epicId;
    delete rest.noEpic;
    const rows = await prisma.issue.groupBy({
      by: ["epicId"],
      where: planningWhere(projectId, null, rest),
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.epicId, r._count._all]));
  },

  // The project's epics for the group headers, oldest first (the board's
  // lane order, ADR-0064).
  epics(projectId: string) {
    return prisma.issue.findMany({
      where: { projectId, type: "EPIC", deletedAt: null },
      select: { id: true, key: true, title: true, status: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
  },
};

// `sprintId: null` and "no subtasks" are the backlog's DEFINITION, not filters
// the caller may override. A backlog showing sprinted issues would not be a
// backlog; nor would one listing subtasks (26_subtasks BR-5) — a subtask is not
// independently plannable, and a backlog four times longer than the number of
// real decisions in it is a worse backlog.
//
// Shared with the sprint sections (07_sprint BR-13): a sprint's planning list
// is the same definition with `sprintId = X`.
export function planningWhere(projectId: string, sprintId: string | null, filter: IssueFilter) {
  const { type, ...rest } = filter;
  // Rewritten through the SHARED filter rather than pinned as a raw clause: a
  // hand-written `type: { not: SUBTASK }` spread on top would silently discard
  // the caller's own `type` filter, so "backlog, bugs only" would quietly
  // become "backlog, everything but subtasks".
  //
  // `type: SUBTASK` asks the backlog for exactly what it must never show, so it
  // is dropped. Every other type already excludes subtasks by itself, because a
  // subtask's type IS SUBTASK.
  const scoped: IssueFilter = {
    ...rest,
    ...(type && type !== "SUBTASK" ? { type } : {}),
    subtask: "exclude",
  };
  return { ...issueFilterWhere({ projectIds: [projectId] }, scoped), sprintId };
}
