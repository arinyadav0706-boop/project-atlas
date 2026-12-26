import {
  BOARD_COLUMN_LIMIT,
  BOARD_COLUMN_PAGE,
  BOARD_LANE_PAGE,
  BoardRepository,
  type LaneScope,
} from "@/features/board/repositories/board.repository";
import { LANE_PRIORITIES } from "@/features/board/validation/board.schemas";
import { ProjectService } from "@/features/projects/services/project.service";
import { WorkflowRepository } from "@/features/workflow/repositories/workflow.repository";
// One card shape + mapper for every list surface (ADR-0018/0026).
import { dayFromIso } from "@/shared/lib/org-day";
import { withOrgToday } from "@/shared/lib/org-day.server";
import { toIssueCardDto } from "@/features/issues/services/issue-card.mapper";
import { NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import {
  NO_VALUE_LANE,
  type BoardColumnDto,
  type BoardDto,
  type BoardFilter,
  type BoardGroupDto,
  type BoardLaneDto,
  type BoardSortDto,
  type BoardViewDto,
} from "@/features/board/types/board.types";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";
import type {
  IssueListItemDto,
  IssueStatusCounts,
} from "@/features/issues/types/issue.types";
import { elevate, canWriteContent } from "@/features/authorization/permission";

// Business rules from docs/02_Modules/05_board.md. RBAC is enforced here,
// server-side. The reorder write lives in IssueService.reorder (shared with
// the Backlog); this service owns the read-only board view.



const canWrite = canWriteContent;

/** At most this many lanes per read (BOARD-1), the first few with cards. */
export const MAX_BOARD_LANES = 50;
export const BOARD_LANES_OPEN = 3;

const PRIORITY_LABEL = {
  HIGHEST: "Highest",
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
  LOWEST: "Lowest",
} as const;

/** Existence and tenant scope (F-1): a project outside the caller's org is absent. */
async function authorize(actor: Actor, projectId: string) {
  const context = await ProjectService.getContext(projectId);
  if (!context || context.organizationId !== actor.organizationId) {
    throw new NotFoundError("Project not found.");
  }
  return context;
}

/** First page of each status column, in one lane or across the board. */
async function readColumns(
  projectId: string,
  statuses: WorkflowStatusDto[],
  filter: BoardFilter,
  sort: BoardSortDto,
  lane?: LaneScope,
): Promise<Omit<BoardColumnDto, "count">[]> {
  const take = lane ? BOARD_LANE_PAGE : BOARD_COLUMN_PAGE;
  const today = dayFromIso(filter.today);
  // One bounded, index-covered read per column, in parallel.
  return Promise.all(
    statuses.map(async (status) => ({
      status,
      ...page(
        await BoardRepository.columnItems(projectId, status.id, filter, { take }, { sort, lane }),
        take,
        today,
      ),
    })),
  );
}

export const BoardService = {
  // BR-1/BR-2/BR-5: any authenticated org member may VIEW a project's board
  // (projects are org-visible, 03_projects.md BR-7); drag rights are role-gated
  // via `canWrite`. VIEWER (or a non-member) gets a read-only board.
  async getBoard(
    actor: Actor,
    projectId: string,
    applied: BoardFilter,
    view: BoardViewDto = { sort: "RANK", group: "NONE" },
  ): Promise<BoardDto> {
    const context = await authorize(actor, projectId);
    // "Overdue" and "this week" on the organization's clock (ADR-0095).
    const filter = await withOrgToday(actor.organizationId, applied);
    const role = elevate(actor, await ProjectService.getMemberRole(projectId, actor.userId));

    // The project's own statuses decide the columns (30_workflow BR-5), so the
    // board is data-driven: two columns for a team that wants two, twelve for a
    // team that wants twelve.
    const statuses = await WorkflowRepository.list(projectId);
    const grouped = view.group !== "NONE";

    const [columns, byCategory, byStatusId, transitions, lanes] = await Promise.all([
      // Grouped, the cards live in the lanes and the columns only head them.
      grouped
        ? statuses.map((status) => ({ status, items: [], nextCursor: null }))
        : readColumns(projectId, statuses, filter, view.sort),
      BoardRepository.countByCategory(projectId, filter),
      BoardRepository.countByStatusId(projectId, filter),
      context.enforceTransitions ? WorkflowRepository.listTransitions(projectId) : null,
      view.group !== "NONE"
        ? readLanes(actor, projectId, statuses, filter, view.sort, view.group)
        : { lanes: null, total: 0 },
    ]);

    // The chips still speak in categories — "3 in progress" means the same
    // thing whether a team has one in-progress column or four.
    const counts: IssueStatusCounts = {
      ALL: 0,
      TODO: 0,
      IN_PROGRESS: 0,
      IN_REVIEW: 0,
      DONE: 0,
    };
    for (const row of byCategory) {
      counts[row.status] = row._count._all;
      counts.ALL += row._count._all;
    }

    const totals = new Map(byStatusId.map((r) => [r.statusId, r._count._all]));

    // BR-12: only an enforcing project has moves to refuse.
    let allowedMoves: Record<string, string[]> | null = null;
    if (transitions) {
      allowedMoves = Object.fromEntries(statuses.map((s) => [s.id, [] as string[]]));
      for (const t of transitions) allowedMoves[t.fromStatusId]?.push(t.toStatusId);
    }

    return {
      columns: columns.map((c) => ({ ...c, count: totals.get(c.status.id) ?? 0 })),
      counts,
      appliedFilter: applied,
      canWrite: canWrite(role),
      sort: view.sort,
      group: view.group,
      allowedMoves,
      lanes: lanes.lanes,
      lanesTotal: lanes.total,
    };
  },

  /** One lane's columns, for a lane opened after the board loaded (BR-11). */
  async getLane(
    actor: Actor,
    projectId: string,
    lane: LaneScope,
    applied: BoardFilter,
    sort: BoardSortDto,
  ): Promise<{ columns: BoardColumnDto[] }> {
    await authorize(actor, projectId);
    const filter = await withOrgToday(actor.organizationId, applied);
    const statuses = await WorkflowRepository.list(projectId);
    const [columns, counts] = await Promise.all([
      readColumns(projectId, statuses, filter, sort, lane),
      BoardRepository.laneCounts(projectId, filter, lane.group),
    ]);
    const mine = new Map(
      counts.filter((c) => c.key === lane.key).map((c) => [c.statusId, c.count]),
    );
    return { columns: columns.map((c) => ({ ...c, count: mine.get(c.status.id) ?? 0 })) };
  },

  /**
   * The next page of ONE column (UX-5).
   *
   * Deliberately not "reload the whole board with a bigger page": the other
   * columns have not changed, refetching them would discard their own paging,
   * and a board with twelve statuses would re-read eleven of them to grow one.
   *
   * Same permission path as `getBoard` — the read is re-authorised here rather
   * than trusting that the caller already loaded the board, because a route is
   * reachable directly.
   */
  async getColumnPage(
    actor: Actor,
    projectId: string,
    statusId: string,
    applied: BoardFilter,
    cursor: string | undefined,
    take = BOARD_COLUMN_PAGE,
    view: { sort: BoardSortDto; lane?: LaneScope } = { sort: "RANK" },
  ): Promise<{ items: IssueListItemDto[]; nextCursor: string | null }> {
    await authorize(actor, projectId);
    const filter = await withOrgToday(actor.organizationId, applied);
    // The status must belong to THIS project, or a status id from another
    // project would read that project's cards through this one's permission
    // check.
    const statuses = await WorkflowRepository.list(projectId);
    if (!statuses.some((s) => s.id === statusId)) {
      throw new NotFoundError("Status not found.");
    }

    const size = Math.min(Math.max(take, 1), BOARD_COLUMN_LIMIT);
    const rows = await BoardRepository.columnItems(
      projectId,
      statusId,
      filter,
      { cursor, take: size },
      view,
    );
    return page(rows, size, dayFromIso(filter.today));
  },
};

/**
 * The lanes for a grouped board (BR-11): one grouped count, then names, then
 * cards for the first few. Ordered before the cap, so the cap drops the tail.
 */
async function readLanes(
  actor: Actor,
  projectId: string,
  statuses: WorkflowStatusDto[],
  filter: BoardFilter,
  sort: BoardSortDto,
  group: Exclude<BoardGroupDto, "NONE">,
): Promise<{ lanes: BoardLaneDto[]; total: number }> {
  const rows = await BoardRepository.laneCounts(projectId, filter, group);
  const byKey = new Map<string, Record<string, number>>();
  for (const row of rows) {
    const counts = byKey.get(row.key) ?? {};
    counts[row.statusId] = (counts[row.statusId] ?? 0) + row.count;
    byKey.set(row.key, counts);
  }
  const keys = [...byKey.keys()];
  const named = keys.filter((k) => k !== NO_VALUE_LANE);

  type Head = Pick<BoardLaneDto, "key" | "label" | "avatarUrl" | "issueKey">;
  let heads: Head[];
  if (group === "ASSIGNEE") {
    const people = await BoardRepository.people(actor.organizationId, named);
    heads = people
      .map((p) => ({ key: p.id, label: p.name, avatarUrl: p.avatarUrl, issueKey: null }))
      .sort((a, b) => a.label.localeCompare(b.label));
  } else if (group === "EPIC") {
    const epics = await BoardRepository.epics(projectId, named);
    heads = epics.map((e) => ({ key: e.id, label: e.title, avatarUrl: null, issueKey: e.key }));
    // An epic deleted after its children were filed keeps their lane, named
    // as what it is, rather than hiding the cards.
    const found = new Set(epics.map((e) => e.id));
    for (const key of named) {
      if (!found.has(key)) heads.push({ key, label: "Deleted epic", avatarUrl: null, issueKey: null });
    }
  } else {
    heads = LANE_PRIORITIES.filter((p) => byKey.has(p)).map((p) => ({
      key: p,
      label: PRIORITY_LABEL[p],
      avatarUrl: null,
      issueKey: null,
    }));
  }
  if (byKey.has(NO_VALUE_LANE)) {
    heads.push({
      key: NO_VALUE_LANE,
      label: group === "EPIC" ? "No epic" : "Unassigned",
      avatarUrl: null,
      issueKey: null,
    });
  }

  const shown = heads.slice(0, MAX_BOARD_LANES);
  const lanes = await Promise.all(
    shown.map(async (head, index): Promise<BoardLaneDto> => {
      const counts = byKey.get(head.key) ?? {};
      const count = Object.values(counts).reduce((sum, n) => sum + n, 0);
      const columns =
        index < BOARD_LANES_OPEN
          ? (await readColumns(projectId, statuses, filter, sort, { group, key: head.key })).map(
              (c) => ({ ...c, count: counts[c.status.id] ?? 0 }),
            )
          : null;
      return { ...head, count, counts, columns };
    }),
  );
  return { lanes, total: heads.length };
}

/**
 * Split a `take + 1` read into the page and its next cursor.
 *
 * One helper rather than the same three lines in both callers — the bug it
 * prevents is the classic one where the extra row is returned to the client on
 * one path and trimmed on the other, so the last page shows 51 cards.
 */
function page(
  rows: Parameters<typeof toIssueCardDto>[0][],
  take: number,
  today: Date,
): { items: IssueListItemDto[]; nextCursor: string | null } {
  const hasMore = rows.length > take;
  const items = (hasMore ? rows.slice(0, take) : rows).map((row) => toIssueCardDto(row, today));
  return { items, nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null };
}
