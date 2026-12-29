import type { Prisma } from "@prisma/client";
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
    const rows = await prisma.issue.groupBy({
      by: ["epicId"],
      where: planningWhere(projectId, null, groupFilter(filter)),
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.epicId, r._count._all]));
  },

  // One page of the epics that head a group, oldest first (the board's lane
  // order, ADR-0064), keyset by (createdAt, id); `take + 1` tells the service
  // whether more follow (PERF-31). An epic heads a group when it has backlog
  // issues under the filter — the same issues `epicCounts` counts — or, when
  // `openEmpty`, whenever it is not done: an open epic is a drop target even
  // when empty.
  epicGroupPage(
    projectId: string,
    filter: IssueFilter,
    openEmpty: boolean,
    page: { after?: string; take: number },
  ) {
    return prisma.issue.findMany({
      where: epicGroupWhere(projectId, filter, openEmpty),
      select: { id: true, key: true, title: true, status: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: page.take + 1,
      ...(page.after ? { cursor: { id: page.after }, skip: 1 } : {}),
    });
  },

  // How many group epics come after `after` (all of them without it), for
  // "Show N more epics".
  countEpicGroups(projectId: string, filter: IssueFilter, openEmpty: boolean, after?: string) {
    return prisma.issue.count({
      where: epicGroupWhere(projectId, filter, openEmpty),
      ...(after
        ? { orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }], cursor: { id: after }, skip: 1 }
        : {}),
    });
  },

  // The epicIds backlog issues still carry that are no longer this project's
  // live epics: each is a "Deleted epic" group. Grouped in the database, so
  // the read is as long as the answer, not as the project's epics.
  async deletedEpicIds(projectId: string, filter: IssueFilter): Promise<string[]> {
    const rows = await prisma.issue.groupBy({
      by: ["epicId"],
      where: {
        ...planningWhere(projectId, null, groupFilter(filter)),
        epic: { is: { NOT: liveEpicWhere(projectId) } },
      },
      orderBy: { epicId: "asc" },
    });
    return rows.map((r) => r.epicId).filter((id): id is string => id !== null);
  },
};

// Every group is read under the page's filter minus the group itself.
function groupFilter(filter: IssueFilter): IssueFilter {
  const rest = { ...filter };
  delete rest.epicId;
  delete rest.noEpic;
  return rest;
}

function liveEpicWhere(projectId: string) {
  return { projectId, type: "EPIC", deletedAt: null } satisfies Prisma.IssueWhereInput;
}

function epicGroupWhere(projectId: string, filter: IssueFilter, openEmpty: boolean): Prisma.IssueWhereInput {
  return {
    ...liveEpicWhere(projectId),
    OR: [
      { children: { some: planningWhere(projectId, null, groupFilter(filter)) } },
      ...(openEmpty ? [{ status: { not: "DONE" as const } }] : []),
    ],
  };
}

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
