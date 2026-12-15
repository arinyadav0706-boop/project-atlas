import { Prisma } from "@prisma/client";
import { prisma } from "@/shared/lib/db";
// One filter language for every project list view — see issue-filter.repository.ts.
import {
  issueFilterWhere,
  issueOrderBy,
} from "@/features/issues/repositories/issue-filter.repository";
// One card shape for every list surface — see issue-card.repository.ts.
import { issueCardSelect } from "@/features/issues/repositories/issue-card.repository";
import {
  NO_VALUE_LANE,
  type BoardFilter,
  type BoardGroupDto,
  type BoardSortDto,
} from "@/features/board/types/board.types";
import type { IssuePriorityDto } from "@/features/issues/types/issue.types";

// Prisma is imported ONLY in *.repository.ts. The board reads the Issue table
// filtered by (projectId + BoardFilter), grouped by status, ordered by `rank`.

// Each column is bounded — never return an unbounded set (Performance doc,
// standard #1).
//
// It used to be bounded by a hard cap of 100 with **no way to see past it**:
// card 101 in a column existed, counted in the column header, and could not be
// reached from the board at all. The count made that worse rather than better,
// because "137" beside a list of 100 is a number the reader has no way to
// reconcile. That was tracked as UX-5 and is now closed — the cap is a PAGE,
// and a column with more says so and can load it.
export const BOARD_COLUMN_PAGE = 50;
/** Ceiling on an explicitly requested page size, as everywhere else. */
export const BOARD_COLUMN_LIMIT = 100;
/** A lane's column page: lanes stack, so each shows fewer (ADR-0064). */
export const BOARD_LANE_PAGE = 20;

/** One swimlane, as a read narrows to it (05_board BR-11). */
export interface LaneScope {
  group: Exclude<BoardGroupDto, "NONE">;
  key: string;
}

/**
 * The condition for one lane. A subtask has no epic of its own and reaches
 * one through its parent (26_subtasks BR-3), so an epic lane takes the epic's
 * children and their subtasks, and "No epic" only what has neither.
 */
export function laneWhere(lane: LaneScope): Prisma.IssueWhereInput {
  const none = lane.key === NO_VALUE_LANE;
  switch (lane.group) {
    case "ASSIGNEE":
      return { assigneeId: none ? null : lane.key };
    case "PRIORITY":
      return { priority: lane.key as IssuePriorityDto };
    case "EPIC":
      return none
        ? { epicId: null, OR: [{ parentId: null }, { parent: { epicId: null } }] }
        : { OR: [{ epicId: lane.key }, { parent: { epicId: lane.key } }] };
  }
}

function boardWhere(
  projectId: string,
  filter: BoardFilter,
  extra: Prisma.IssueWhereInput[] = [],
): Prisma.IssueWhereInput {
  const base = issueFilterWhere({ projectIds: [projectId] }, filter);
  // AND, not a spread: the filter and a lane can each hold an OR.
  return extra.length ? { AND: [base, ...extra] } : base;
}


export const BoardRepository = {
  // Cards for one column, ordered by rank. A column is a STATUS ID now
  // (30_workflow BR-5) — a project may have three columns in the same category,
  // and grouping by category would merge them into one.
  //
  // Keyset, like every other list in the product: `take + 1` answers "is there
  // more" without a second query, and the cursor is the card id. Deliberately
  // NOT an offset — a board column is the one place someone drags rows around
  // while paging through it, and offsets shift under exactly that.
  columnItems(
    projectId: string,
    statusId: string,
    filter: BoardFilter,
    page: { cursor?: string; take: number } = { take: BOARD_COLUMN_PAGE },
    view: { sort: BoardSortDto; lane?: LaneScope } = { sort: "RANK" },
  ) {
    return prisma.issue.findMany({
      where: boardWhere(projectId, filter, [
        { statusId },
        ...(view.lane ? [laneWhere(view.lane)] : []),
      ]),
      select: issueCardSelect,
      // Every sort ends in `id`, so the keyset cursor is stable (BR-10).
      orderBy: issueOrderBy(view.sort),
      take: page.take + 1,
      ...(page.cursor ? { cursor: { id: page.cursor }, skip: 1 } : {}),
    });
  },

  /** Cards per (lane value, status) in one grouped count (BR-11). */
  async laneCounts(
    projectId: string,
    filter: BoardFilter,
    group: Exclude<BoardGroupDto, "NONE">,
  ): Promise<{ key: string; statusId: string; count: number }[]> {
    const where = boardWhere(projectId, filter);
    if (group === "ASSIGNEE") {
      const rows = await prisma.issue.groupBy({
        by: ["assigneeId", "statusId"],
        where,
        _count: { _all: true },
      });
      return rows.map((r) => ({
        key: r.assigneeId ?? NO_VALUE_LANE,
        statusId: r.statusId,
        count: r._count._all,
      }));
    }
    if (group === "PRIORITY") {
      const rows = await prisma.issue.groupBy({
        by: ["priority", "statusId"],
        where,
        _count: { _all: true },
      });
      return rows.map((r) => ({ key: r.priority, statusId: r.statusId, count: r._count._all }));
    }
    // Epic: issues by their own epic, subtasks by their parent's.
    const [own, subtasks] = await Promise.all([
      prisma.issue.groupBy({
        by: ["epicId", "statusId"],
        where: { AND: [where, { parentId: null }] },
        _count: { _all: true },
      }),
      prisma.issue.groupBy({
        by: ["parentId", "statusId"],
        where: { AND: [where, { parentId: { not: null } }] },
        _count: { _all: true },
      }),
    ]);
    const parentIds = [...new Set(subtasks.map((r) => r.parentId).filter((id): id is string => !!id))];
    const parents = parentIds.length
      ? await prisma.issue.findMany({
          where: { id: { in: parentIds } },
          select: { id: true, epicId: true },
        })
      : [];
    const epicOf = new Map(parents.map((p) => [p.id, p.epicId]));
    return [
      ...own.map((r) => ({
        key: r.epicId ?? NO_VALUE_LANE,
        statusId: r.statusId,
        count: r._count._all,
      })),
      ...subtasks.map((r) => ({
        key: (r.parentId && epicOf.get(r.parentId)) || NO_VALUE_LANE,
        statusId: r.statusId,
        count: r._count._all,
      })),
    ];
  },

  /** Names and avatars for assignee lanes; inactive people keep their lane. */
  people(organizationId: string, ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.user.findMany({
      where: { id: { in: ids }, organizationId },
      select: { id: true, name: true, avatarUrl: true },
    });
  },

  /** Keys and titles for epic lanes, oldest first (ADR-0064). */
  epics(projectId: string, ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.issue.findMany({
      where: { id: { in: ids }, projectId },
      select: { id: true, key: true, title: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
  },

  // Per-column totals under the active filter — accurate even though each
  // column is capped.
  countByStatusId(projectId: string, filter: BoardFilter) {
    return prisma.issue.groupBy({
      by: ["statusId"],
      where: boardWhere(projectId, filter),
      _count: { _all: true },
    });
  },

  // Per-CATEGORY totals, for the filter chips that still speak in categories.
  countByCategory(projectId: string, filter: BoardFilter) {
    return prisma.issue.groupBy({
      by: ["status"],
      where: issueFilterWhere({ projectIds: [projectId] }, filter),
      _count: { _all: true },
    });
  },
};
