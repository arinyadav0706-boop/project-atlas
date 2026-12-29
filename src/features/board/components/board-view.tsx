"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { Bleed, Workspace } from "@/shared/components/layout/app-frame";
import { LazyCreateIssueDialog } from "@/features/issues/components/lazy-create-issue-dialog";
import {
  ChoiceMenu,
  IssueFilterRow,
  type FilterOptions,
} from "@/features/issues/components/issue-filter-row";
import { statusPillClass } from "@/features/issues/components/issue-list-parts";
import {
  boardApiQuery,
  boardSearch,
  isBoardNarrowed,
  type BoardQuery,
} from "@/features/board/lib/board-url";
import type {
  BoardColumnDto,
  BoardDto,
  BoardGroupDto,
  BoardLaneDto,
  BoardSortDto,
} from "@/features/board/types/board.types";
import type { IssueDetailDto, IssueListItemDto } from "@/features/issues/types/issue.types";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";
import { BoardCard } from "./board-card";
import { BoardColumn, COLUMN_DROP_PREFIX, type BlockedDrop } from "./board-column";
import { BoardLaneHeader } from "./board-lane";

// The project board (05_board; Stitch 07, 07b, 07c).
//
// The URL is the state (BR-13): a filter, sort or group change is a `replace`
// navigation and the server renders the board. This component takes over from
// there: paging a column, opening a lane, dragging. A drag re-lays the cards
// at once and persists; if the server refuses, the previous layout comes back.

const SEARCH_DELAY_MS = 300;
const PLAIN_PAGE = 50;
const LANE_PAGE = 20;
/** The plain board has one invisible lane. */
const PLAIN = "";
const NUMBERS = new Intl.NumberFormat("en-US");

const GROUP_CHOICES: { value: BoardGroupDto; short: string }[] = [
  { value: "NONE", short: "None" },
  { value: "ASSIGNEE", short: "Assignee" },
  { value: "EPIC", short: "Epic" },
  { value: "PRIORITY", short: "Priority" },
];
const SORT_CHOICES: { value: BoardSortDto; short: string; long: string }[] = [
  { value: "RANK", short: "Rank", long: "Rank (the team's order)" },
  { value: "PRIORITY_DESC", short: "Priority", long: "Highest priority first" },
  { value: "DUE_DATE_ASC", short: "Due date", long: "Due soonest" },
  { value: "CREATED_DESC", short: "Newest", long: "Newest first" },
  { value: "UPDATED_DESC", short: "Updated", long: "Recently updated" },
];

interface Container {
  items: IssueListItemDto[];
  count: number;
  nextCursor: string | null;
}
type Containers = Record<string, Container>;

interface LaneState {
  head: Omit<BoardLaneDto, "columns">;
  open: boolean;
  loaded: boolean;
}

// "::" can't occur in a cuid, a priority or "none".
const cid = (lane: string, statusId: string) => `${lane}::${statusId}`;
const parseCid = (id: string) => {
  const at = id.lastIndexOf("::");
  return { lane: id.slice(0, at), statusId: id.slice(at + 2) };
};

function containersOf(lane: string, columns: BoardColumnDto[]): Containers {
  return Object.fromEntries(
    columns.map((c) => [
      cid(lane, c.status.id),
      { items: c.items, count: c.count, nextCursor: c.nextCursor },
    ]),
  );
}

function fromBoard(board: BoardDto): { containers: Containers; lanes: LaneState[] } {
  if (!board.lanes) return { containers: containersOf(PLAIN, board.columns), lanes: [] };
  let containers: Containers = {};
  const lanes = board.lanes.map(({ columns, ...head }) => {
    if (columns) containers = { ...containers, ...containersOf(head.key, columns) };
    return { head, open: columns !== null, loaded: columns !== null };
  });
  return { containers, lanes };
}

// The drop target is whatever the cursor is over, not the dragged card's
// nearest corner: a wide card near a column edge would otherwise land in the
// next column. Pointer first, with a rect fallback for keyboard drags.
const collisionDetection: CollisionDetection = (args) => {
  const pointer = pointerWithin(args);
  return pointer.length > 0 ? pointer : rectIntersection(args);
};

export function BoardView({
  projectId,
  projectName,
  query,
  board,
  options,
  thisYear,
}: {
  projectId: string;
  projectName: string;
  query: BoardQuery;
  board: BoardDto;
  options: FilterOptions;
  thisYear: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [navigating, startNavigation] = useTransition();
  const canWrite = board.canWrite;
  const grouped = board.group !== "NONE";
  const pageSize = grouped ? LANE_PAGE : PLAIN_PAGE;

  // New server data (a navigation, or a refresh after an edit in the drawer)
  // replaces the board wholesale, during render so stale cards never paint.
  const [seen, setSeen] = useState(board);
  const [state, setState] = useState(() => fromBoard(board));
  const [columnCounts, setColumnCounts] = useState(() =>
    Object.fromEntries(board.columns.map((c) => [c.status.id, c.count])),
  );
  if (seen !== board) {
    setSeen(board);
    setState(fromBoard(board));
    setColumnCounts(Object.fromEntries(board.columns.map((c) => [c.status.id, c.count])));
  }
  const { containers, lanes } = state;
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const markBusy = (key: string, on: boolean) =>
    setBusy((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });

  const statuses: WorkflowStatusDto[] = useMemo(() => {
    const all = board.columns.map((c) => c.status);
    // The Status filter narrows the board to one column (BR-13).
    const only = all.filter((s) => s.id === query.statusId);
    return only.length > 0 ? only : all;
  }, [board.columns, query.statusId]);
  const statusById = useMemo(
    () => new Map(board.columns.map((c) => [c.status.id, c.status])),
    [board.columns],
  );

  const navigate = useCallback(
    (next: BoardQuery) => {
      startNavigation(() => {
        router.replace(`${pathname}${boardSearch(next)}`, { scroll: false });
      });
    },
    [pathname, router],
  );
  const refresh = () => startNavigation(() => router.refresh());

  const [search, setSearch] = useState(query.filter.search ?? "");
  const [seenSearch, setSeenSearch] = useState(query.filter.search);
  if (seenSearch !== query.filter.search) {
    setSeenSearch(query.filter.search);
    setSearch(query.filter.search ?? "");
  }
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    },
    [],
  );
  const onSearch = (text: string) => {
    setSearch(text);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      const value = text.trim();
      const filter = { ...query.filter };
      if (value) filter.search = value;
      else delete filter.search;
      navigate({ ...query, filter });
    }, SEARCH_DELAY_MS);
  };

  // ---- Paging and lanes -------------------------------------------------

  /** The next page of one column, appended; the other columns keep theirs. */
  async function loadMore(key: string) {
    const container = containers[key];
    if (!container?.nextCursor || busy.has(key)) return;
    const { lane, statusId } = parseCid(key);
    markBusy(key, true);
    try {
      const page = await apiRequest<{ items: IssueListItemDto[]; nextCursor: string | null }>(
        `/api/projects/${projectId}/board/columns/${statusId}${boardApiQuery(query, {
          cursor: container.nextCursor,
          take: String(pageSize),
          ...(lane !== PLAIN ? { lane } : {}),
        })}`,
      );
      setState((prev) => {
        const current = prev.containers[key];
        if (!current) return prev;
        // A page that arrives twice must not duplicate a card: dnd-kit and
        // React both key on the id.
        const have = new Set(current.items.map((i) => i.id));
        return {
          ...prev,
          containers: {
            ...prev.containers,
            [key]: {
              ...current,
              items: [...current.items, ...page.items.filter((i) => !have.has(i.id))],
              nextCursor: page.nextCursor,
            },
          },
        };
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't load more cards.");
    } finally {
      markBusy(key, false);
    }
  }

  async function toggleLane(key: string) {
    const lane = lanes.find((l) => l.head.key === key);
    if (!lane) return;
    const open = !lane.open;
    setState((prev) => ({
      ...prev,
      lanes: prev.lanes.map((l) => (l.head.key === key ? { ...l, open } : l)),
    }));
    if (!open || lane.loaded) return;
    markBusy(`lane:${key}`, true);
    try {
      const { columns } = await apiRequest<{ columns: BoardColumnDto[] }>(
        `/api/projects/${projectId}/board/lanes/${encodeURIComponent(key)}${boardApiQuery(query)}`,
      );
      setState((prev) => ({
        containers: { ...prev.containers, ...containersOf(key, columns) },
        lanes: prev.lanes.map((l) => (l.head.key === key ? { ...l, loaded: true } : l)),
      }));
    } catch (error) {
      setState((prev) => ({
        ...prev,
        lanes: prev.lanes.map((l) => (l.head.key === key ? { ...l, open: false } : l)),
      }));
      toast.error(error instanceof Error ? error.message : "Couldn't open that lane.");
    } finally {
      markBusy(`lane:${key}`, false);
    }
  }

  // ---- Drag and drop ----------------------------------------------------

  const sensors = useSensors(
    // A small movement threshold lets a plain click open the issue.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const [drag, setDrag] = useState<{ card: IssueListItemDto; from: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [overCard, setOverCard] = useState<string | null>(null);

  const containerOf = useCallback(
    (cardId: string): string | null =>
      Object.keys(containers).find((k) => containers[k]!.items.some((i) => i.id === cardId)) ??
      null,
    [containers],
  );
  const targetOf = (overId: string) =>
    overId.startsWith(COLUMN_DROP_PREFIX) ? overId.slice(COLUMN_DROP_PREFIX.length) : containerOf(overId);

  /** Why a card from `fromStatus` can't go to `toStatus`, or null if it can. */
  function blockedMove(fromStatus: string, toStatus: string): BlockedDrop | null {
    if (!board.allowedMoves || fromStatus === toStatus) return null;
    const allowed = board.allowedMoves[fromStatus] ?? [];
    if (allowed.includes(toStatus)) return null;
    return {
      from: statusById.get(fromStatus)?.name ?? "here",
      to: statusById.get(toStatus)?.name ?? "there",
      allowed: allowed.map((id) => statusById.get(id)?.name).filter((n): n is string => !!n),
    };
  }

  const onDragStart = (event: DragStartEvent) => {
    const id = String(event.active.id);
    const from = containerOf(id);
    const card = from ? containers[from]?.items.find((i) => i.id === id) : undefined;
    setDrag(from && card ? { card, from } : null);
  };
  const onDragOver = (event: DragOverEvent) => {
    const id = event.over ? String(event.over.id) : null;
    setOver(id ? targetOf(id) : null);
    // Under Rank a drop on a card lands before it; under any other sort the
    // sort decides, so the slot just marks the column.
    setOverCard(id && !id.startsWith(COLUMN_DROP_PREFIX) && board.sort === "RANK" ? id : null);
  };

  async function onDragEnd(event: DragEndEvent) {
    const started = drag;
    setDrag(null);
    setOver(null);
    setOverCard(null);
    const { active, over: target } = event;
    if (!started || !target) return;
    const activeId = String(active.id);
    const overId = String(target.id);
    if (activeId === overId) return;
    const from = started.from;
    const to = targetOf(overId);
    if (!to) return;
    const src = parseCid(from);
    const dst = parseCid(to);
    // Lanes are read-only groupings (ADR-0064): a card stays in its lane.
    if (src.lane !== dst.lane) return;
    // The veil already said why; the server would refuse it too (BR-12).
    if (blockedMove(src.statusId, dst.statusId)) return;
    const ranked = board.sort === "RANK";
    // Under another sort a card's place in its column is the sort's (BR-10).
    if (!ranked && from === to) return;

    const moved = containers[from]?.items.find((i) => i.id === activeId);
    const destStatus = statusById.get(dst.statusId);
    if (!moved || !destStatus) return;

    const snapshot = { state, columnCounts };
    const sourceAfter = containers[from]!.items.filter((i) => i.id !== activeId);
    const dest = from === to ? sourceAfter : [...(containers[to]?.items ?? [])];
    const insertAt = !ranked
      ? 0
      : overId.startsWith(COLUMN_DROP_PREFIX)
        ? dest.length
        : (() => {
            const index = dest.findIndex((i) => i.id === overId);
            return index >= 0 ? index : dest.length;
          })();
    // The card's category comes from its new status, even for the optimistic
    // frame, so its colouring can't drift (30_workflow BR-2).
    dest.splice(insertAt, 0, { ...moved, status: destStatus.category, workflowStatus: destStatus });
    const beforeId = dest[insertAt - 1]?.id ?? null;
    const afterId = dest[insertAt + 1]?.id ?? null;

    const moving = from !== to;
    setState((prev) => ({
      lanes: moving
        ? prev.lanes.map((l) =>
            l.head.key === src.lane
              ? {
                  ...l,
                  head: {
                    ...l.head,
                    counts: {
                      ...l.head.counts,
                      [src.statusId]: (l.head.counts[src.statusId] ?? 1) - 1,
                      [dst.statusId]: (l.head.counts[dst.statusId] ?? 0) + 1,
                    },
                  },
                }
              : l,
          )
        : prev.lanes,
      containers: {
        ...prev.containers,
        [from]: {
          ...prev.containers[from]!,
          items: sourceAfter,
          count: prev.containers[from]!.count - (moving ? 1 : 0),
        },
        [to]: {
          ...(from === to ? prev.containers[from]! : prev.containers[to]!),
          items: dest,
          count: (prev.containers[to]?.count ?? 0) + (moving ? 1 : 0),
        },
      },
    }));
    if (moving) {
      setColumnCounts((c) => ({
        ...c,
        [src.statusId]: (c[src.statusId] ?? 1) - 1,
        [dst.statusId]: (c[dst.statusId] ?? 0) + 1,
      }));
    }

    try {
      if (ranked) {
        // Optimistic concurrency (ADR-0011): the version the card was dragged
        // from; the server refuses the move if it changed since.
        const updated = await apiRequest<{ version: number }>(`/api/issues/${activeId}/rank`, {
          method: "PATCH",
          body: {
            ...(moving ? { statusId: dst.statusId } : {}),
            beforeId,
            afterId,
            expectedVersion: moved.version,
          },
        });
        setVersion(to, activeId, updated.version);
      } else {
        // A status change that keeps the rank; then the column is read again
        // so the card sits where the sort puts it.
        await apiRequest<IssueDetailDto>(`/api/issues/${activeId}/transition`, {
          method: "POST",
          body: { statusId: dst.statusId, expectedVersion: moved.version },
        });
        await rereadColumn(to);
      }
    } catch (error) {
      setState(snapshot.state);
      setColumnCounts(snapshot.columnCounts);
      toast.error(error instanceof Error ? error.message : "Couldn't move that card.");
    }
  }

  function setVersion(key: string, cardId: string, version: number) {
    setState((prev) => {
      const container = prev.containers[key];
      if (!container) return prev;
      return {
        ...prev,
        containers: {
          ...prev.containers,
          [key]: {
            ...container,
            items: container.items.map((i) => (i.id === cardId ? { ...i, version } : i)),
          },
        },
      };
    });
  }

  async function rereadColumn(key: string) {
    const { lane, statusId } = parseCid(key);
    const loaded = containers[key]?.items.length ?? 0;
    const page = await apiRequest<{ items: IssueListItemDto[]; nextCursor: string | null }>(
      `/api/projects/${projectId}/board/columns/${statusId}${boardApiQuery(query, {
        take: String(Math.min(Math.max(loaded + 1, pageSize), 100)),
        ...(lane !== PLAIN ? { lane } : {}),
      })}`,
    );
    setState((prev) => ({
      ...prev,
      containers: {
        ...prev.containers,
        [key]: { ...prev.containers[key]!, items: page.items, nextCursor: page.nextCursor },
      },
    }));
  }

  // ---- Create -----------------------------------------------------------

  const [createIn, setCreateIn] = useState<string | null>(null);
  async function onCreated(issue: IssueDetailDto) {
    const target = createIn ? statusById.get(createIn) : undefined;
    if (target && issue.workflowStatus?.id !== target.id) {
      try {
        await apiRequest(`/api/issues/${issue.id}/transition`, {
          method: "POST",
          body: { statusId: target.id, expectedVersion: issue.version },
        });
      } catch {
        toast.warning(
          `${issue.key} is in ${issue.workflowStatus?.name ?? "the first status"}: the workflow doesn't allow a move straight to ${target.name}.`,
        );
      }
    }
    refresh();
  }

  // ---- Render -----------------------------------------------------------

  const narrowed = isBoardNarrowed(query);
  const empty = board.counts.ALL === 0;
  const dragFrom = drag ? parseCid(drag.from) : null;
  // Columns share the width, as Stitch's four do at 1280, and stop at 420px;
  // below 260px the row scrolls, which is the honest answer for a team with
  // twelve statuses.
  const COLUMN_BOX = "min-w-[260px] max-w-[420px] flex-1 basis-0";

  const column = (lane: string, status: WorkflowStatusDto, inLane: boolean) => {
    const key = cid(lane, status.id);
    const container = containers[key] ?? { items: [], count: 0, nextCursor: null };
    const sameLane = dragFrom?.lane === lane;
    const blocked = dragFrom && sameLane ? blockedMove(dragFrom.statusId, status.id) : null;
    return (
      <div key={key} className={COLUMN_BOX}>
        <BoardColumn
          droppableId={`${COLUMN_DROP_PREFIX}${key}`}
          label={inLane ? `${status.name} column, ${laneLabel(lane)}` : `${status.name} column`}
          status={status}
          items={container.items}
          count={inLane ? container.count : (columnCounts[status.id] ?? container.count)}
          canWrite={canWrite}
          pageSize={pageSize}
          hasMore={container.nextCursor !== null}
          loadingMore={busy.has(key)}
          onLoadMore={() => void loadMore(key)}
          onCreate={canWrite && !inLane && !empty ? () => setCreateIn(status.id) : undefined}
          showHeader={!inLane}
          inLane={inLane}
          blocked={blocked}
          dropping={!!drag && over === key && drag.from !== key && !blocked && sameLane}
          // Where a drop lands: before the card under the cursor, or last.
          dropBefore={overCard}
          hideEpic={board.group === "EPIC"}
          tall={empty && !inLane}
          thisYear={thisYear}
        />
      </div>
    );
  };
  const laneLabel = (key: string) => lanes.find((l) => l.head.key === key)?.head.label ?? "";

  return (
    <Bleed className={cn(navigating && "opacity-80 transition-opacity")}>
      <IssueFilterRow
        look="board"
        query={query}
        options={options}
        search={search}
        onSearch={onSearch}
        onChange={navigate}
        onClear={() => {
          setSearch("");
          navigate({ ...query, filter: {}, statusId: undefined });
        }}
        trailing={
          <>
            <ChoiceMenu
              label="Group"
              value={query.group}
              choices={GROUP_CHOICES}
              onChange={(group) => navigate({ ...query, group })}
            />
            <ChoiceMenu
              label="Sort"
              value={query.sort}
              choices={SORT_CHOICES}
              onChange={(sort) => navigate({ ...query, sort })}
            />
          </>
        }
      />

      {!canWrite && (
        // Stitch 07b.
        <div className="mx-4 mb-5 flex h-10 shrink-0 items-center gap-2.5 rounded-[10px] border border-border bg-surface px-4 md:mx-8">
          <MaterialSymbol name={ms.visibility_wght450} size={18} className="text-muted-foreground" />
          <span className="truncate text-[13px] text-foreground-soft">
            You have view access to {projectName}. Ask a project lead to make changes.
          </span>
        </div>
      )}
      {drag && board.sort !== "RANK" && (
        <p role="status" className="mx-4 mb-2 shrink-0 text-xs text-muted-foreground md:mx-8">
          Sorted by {SORT_CHOICES.find((s) => s.value === board.sort)?.long.toLowerCase()}: drop on
          another column to change the status. The order inside a column follows the sort.
        </p>
      )}
      {grouped && board.lanesTotal > lanes.length && (
        <p className="mx-4 mb-2 shrink-0 text-xs text-muted-foreground md:mx-8">
          Showing the first {lanes.length} of {NUMBERS.format(board.lanesTotal)} groups. Narrow the
          filter to see the rest.
        </p>
      )}

      <DndContext
        // A fixed id: dnd-kit numbers its aria ids from a module counter, which
        // differs between the server render and the client and fails hydration.
        id="board-dnd"
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={(event) => void onDragEnd(event)}
        onDragCancel={() => {
          setDrag(null);
          setOver(null);
          setOverCard(null);
        }}
      >
        <Workspace
          className="relative overflow-auto"
        >
          {!grouped ? (
            // Wells hug their cards (Stitch 07) while each column's drop
            // target stretches to the row, so the row is at least the board.
            <div className="flex min-h-full gap-4 px-4 pb-4 md:px-8">
              {statuses.map((status) => column(PLAIN, status, false))}
            </div>
          ) : (
            <div className="flex flex-col gap-2 px-4 pb-4 md:px-8">
              {/* One row of column heads over every lane. */}
              <div className="sticky top-0 z-20 flex gap-4 bg-background pb-2">
                {statuses.map((status) => (
                  <div key={status.id} className={COLUMN_BOX}>
                    <div className="flex h-10 items-center gap-2 rounded-[12px] border border-border bg-surface-sunken px-4">
                      <h2 className={cn("truncate rounded-[6px] px-2 py-0.5 text-xs font-semibold", statusPillClass(status.color))}>
                        {status.name}
                      </h2>
                      <span className="text-xs font-medium tabular-nums text-muted-foreground">
                        {NUMBERS.format(columnCounts[status.id] ?? 0)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              {lanes.map((lane) => (
                <section
                  key={lane.head.key}
                  aria-label={`${lane.head.label} lane`}
                  className="flex flex-col gap-2"
                >
                  <BoardLaneHeader
                    lane={lane.head}
                    onlyStatusId={statuses.length === 1 && statuses[0]?.id === query.statusId ? query.statusId : null}
                    group={board.group as Exclude<BoardGroupDto, "NONE">}
                    open={lane.open}
                    loading={busy.has(`lane:${lane.head.key}`)}
                    dimmed={!!dragFrom && dragFrom.lane !== lane.head.key}
                    onToggle={() => void toggleLane(lane.head.key)}
                  />
                  {lane.open && lane.loaded && (
                    <div
                      className={cn(
                        "flex gap-4 transition-opacity",
                        dragFrom && dragFrom.lane !== lane.head.key && "opacity-50",
                      )}
                    >
                      {statuses.map((status) => column(lane.head.key, status, true))}
                    </div>
                  )}
                </section>
              ))}
            </div>
          )}

          {empty && (
            // Stitch 07c, centred over the 480px empty wells.
            <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex h-[480px] flex-col items-center justify-center p-6 text-center">
              <div className="pointer-events-auto flex flex-col items-center">
                <div className="mb-4 flex size-24 items-center justify-center rounded-2xl bg-accent-tint text-accent">
                  <MaterialSymbol name={ms.view_kanban_wght450} size={40} />
                </div>
                <h3 className="mb-1.5 text-lg font-semibold text-foreground">No issues on this board</h3>
                <p className="mb-6 text-sm text-muted-foreground">
                  {narrowed
                    ? "Try clearing filters or create the first issue."
                    : "Create the first issue to start the board."}
                </p>
                <div className="flex items-center gap-3">
                  {narrowed && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch("");
                        navigate({ ...query, filter: {}, statusId: undefined });
                      }}
                      className="rounded-full border border-outline-variant bg-surface px-4 py-2 text-sm font-medium text-foreground-soft shadow-card transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    >
                      Clear filters
                    </button>
                  )}
                  {canWrite && (
                    <button
                      type="button"
                      onClick={() => setCreateIn(statuses[0]?.id ?? null)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-eagle px-4 text-[13px] font-semibold text-white shadow-card transition-colors hover:bg-eagle-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    >
                      <MaterialSymbol name={ms.add_wght450} size={16} />
                      Create issue
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </Workspace>

        <DragOverlay>
          {drag && <BoardCard item={drag.card} canWrite={canWrite} overlay thisYear={thisYear} />}
        </DragOverlay>
      </DndContext>

      {canWrite && (
        <LazyCreateIssueDialog
          projectId={projectId}
          lockProject
          statusName={createIn ? statusById.get(createIn)?.name : undefined}
          trigger={null}
          open={createIn !== null}
          onOpenChange={(open) => !open && setCreateIn(null)}
          onCreated={onCreated}
        />
      )}
    </Bleed>
  );
}
