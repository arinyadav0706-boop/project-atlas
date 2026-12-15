"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { BacklogItem } from "@/features/backlog/components/backlog-item";
import { BoardFilterBar } from "@/features/board/components/board-filter-bar";
import { issueFilterToQuery, isIssueFilterActive } from "@/features/issues/lib/issue-filter-query";
import { useIssueChanged } from "@/features/issues/components/drawer/issue-changed";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { InlineCreateIssue } from "@/features/backlog/components/inline-create-issue";
import { CreateSprintButton } from "./sprint-controls";
import {
  BACKLOG_LIST,
  SPRINT_PREFIX,
  backlogGroupId,
  epicOfGroup,
  isBacklogGroup,
  isBacklogList,
  sprintIdOf,
  sprintListId,
  type ListId,
} from "./planning/list-ids";
import { SprintSection } from "./planning/sprint-section";
import { CompletedSprintCard } from "./planning/completed-sprint-card";
import { BacklogGroup, DroppableList } from "./planning/droppable-list";
import { RowMenu } from "./planning/row-menu";
import type { BacklogDto } from "@/features/backlog/types/backlog.types";
import type { SprintPanelDto } from "@/features/sprints/types/sprint.types";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";

const collisionDetection: CollisionDetection = (args) => {
  const pointer = pointerWithin(args);
  return pointer.length > 0 ? pointer : rectIntersection(args);
};

// The Backlog page's planning view (ADR-0015): every non-completed sprint as its
// own droppable section, stacked over the backlog, all in one DndContext so
// issues drag between any sprint and the backlog. A drag within the backlog uses
// PATCH /rank (scope=backlog); any drag touching a sprint uses
// PATCH /issues/{id}/sprint (set/clear sprintId + rank). VIEWER is read-only.
export function SprintPlanningView({
  projectId,
  initialSprint,
  initialBacklog,
  epics,
  members,
  labels,
  components,
}: {
  projectId: string;
  initialSprint: SprintPanelDto;
  initialBacklog: BacklogDto;
  epics: { id: string; key: string; title: string }[];
  members: { userId: string; name: string }[];
  labels: { id: string; name: string; color: string }[];
  components: { id: string; name: string }[];
}) {
  const router = useRouter();
  const canWrite = initialSprint.canWrite && initialBacklog.canWrite;
  const canManage = initialSprint.canManage;
  const completedSprints = initialSprint.completedSprints;

  // Per-sprint item lists keyed by sprint id, plus the backlog list.
  const initialMap: Record<string, IssueListItemDto[]> = {};
  for (const s of initialSprint.sprints) initialMap[s.sprint.id] = s.items;

  const [sprintItems, setSprintItems] =
    useState<Record<string, IssueListItemDto[]>>(initialMap);
  // A refresh after a write brings new sprint items; adjusted during render so
  // the old ones are never painted. (The backlog list is filtered on the
  // server by this view's own filter, so it rereads itself instead.)
  const [seenSprint, setSeenSprint] = useState(initialSprint);
  if (seenSprint !== initialSprint) {
    setSeenSprint(initialSprint);
    setSprintItems(initialMap);
  }
  const [backlogItems, setBacklogItems] = useState<IssueListItemDto[]>(initialBacklog.items);
  const [nextCursor, setNextCursor] = useState<string | null>(initialBacklog.nextCursor);
  const [activeItem, setActiveItem] = useState<IssueListItemDto | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkTarget, setBulkTarget] = useState("backlog");
  const [bulkBusy, setBulkBusy] = useState(false);
  // Backlog "Group by epic" view (ADR-0026) — a view preference, local only.
  // Backlog filter (ADR-0008, shared with the Board). Server-applied: the
  // client never filters a page it already has, because the backlog is
  // keyset-paginated and a client-side filter would only narrow page one.
  const [filter, setFilter] = useState<IssueFilter>({});
  const [filtering, setFiltering] = useState(false);
  const [total, setTotal] = useState<number>(initialBacklog.total);
  const filterActive = isIssueFilterActive(filter);
  // Rank is a position in the WHOLE backlog. With rows hidden by a filter, a
  // drop between two visible rows means something the user did not intend, so
  // reordering is off until the filter is cleared (the note below says why).
  const backlogDraggable = canWrite && !filterActive;
  const [groupByEpic, setGroupByEpic] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());

  // Re-sync from fresh server props after a lifecycle refresh (create/start/
  // complete/delete/edit) — see ADR-0014 follow-up. Guarded by a signature so a
  // plain re-render (or an optimistic drag, which doesn't refresh) never wipes
  // local state.
  const propSig = JSON.stringify({
    s: initialSprint.sprints.map((x) => [x.sprint.id, x.sprint.status, x.items.map((i) => i.id)]),
    c: initialSprint.completedSprints.map((x) => x.id),
    bi: initialBacklog.items.map((i) => i.id),
    nc: initialBacklog.nextCursor,
  });
  const [syncedSig, setSyncedSig] = useState(propSig);
  if (propSig !== syncedSig) {
    setSyncedSig(propSig);
    const m: Record<string, IssueListItemDto[]> = {};
    for (const s of initialSprint.sprints) m[s.sprint.id] = s.items;
    setSprintItems(m);
    setBacklogItems(initialBacklog.items);
    setTotal(initialBacklog.total);
    setNextCursor(initialBacklog.nextCursor);
    setSelected(new Set());
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const readList = useCallback(
    (listId: ListId): IssueListItemDto[] => {
      if (listId === BACKLOG_LIST) return backlogItems;
      if (isBacklogGroup(listId)) {
        const epicId = epicOfGroup(listId);
        return backlogItems.filter((i) => (i.epicId ?? null) === epicId);
      }
      return sprintItems[sprintIdOf(listId)!] ?? [];
    },
    [backlogItems, sprintItems],
  );

  const listOf = useCallback(
    (cardId: string): ListId | null => {
      const backlogCard = backlogItems.find((i) => i.id === cardId);
      if (backlogCard) {
        // In grouped mode a backlog card belongs to its epic's group droppable.
        return groupByEpic ? backlogGroupId(backlogCard.epicId ?? null) : BACKLOG_LIST;
      }
      for (const sid of Object.keys(sprintItems)) {
        if (sprintItems[sid]!.some((i) => i.id === cardId)) return sprintListId(sid);
      }
      return null;
    },
    [backlogItems, sprintItems, groupByEpic],
  );

  const isListId = useCallback(
    (id: string): id is ListId =>
      id === BACKLOG_LIST ||
      isBacklogGroup(id) ||
      (id.startsWith(SPRINT_PREFIX) && sprintIdOf(id as ListId) !== null),
    [],
  );

  const onDragStart = useCallback(
    (event: DragStartEvent) => {
      const id = String(event.active.id);
      const from = listOf(id);
      setActiveItem(from ? readList(from).find((i) => i.id === id) ?? null : null);
    },
    [listOf, readList],
  );

  const onDragEnd = useCallback(
    async (event: DragEndEvent) => {
      setActiveItem(null);
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const activeId = String(active.id);
      const overId = String(over.id);

      const from = listOf(activeId);
      if (!from) return;
      const to: ListId | null = isListId(overId) ? (overId as ListId) : listOf(overId);
      if (!to) return;

      const moved = readList(from).find((i) => i.id === activeId);
      if (!moved) return;

      // Neighbours within the DESTINATION's visible list (a sprint, the flat
      // backlog, or a single epic group — readList scopes it), active removed.
      const destVisible = readList(to).filter((i) => i.id !== activeId);
      const insertAt = isListId(overId)
        ? destVisible.length
        : (() => {
            const idx = destVisible.findIndex((i) => i.id === overId);
            return idx >= 0 ? idx : destVisible.length;
          })();
      const beforeId = destVisible[insertAt - 1]?.id ?? null;
      const afterId = destVisible[insertAt]?.id ?? null;

      const destSprintId = sprintIdOf(to); // null for any backlog list
      // Reassign the parent epic only when grouped and landing in a backlog
      // group; otherwise the epic is left unchanged (undefined = don't touch).
      const destEpicId: string | null | undefined =
        groupByEpic && isBacklogList(to) ? epicOfGroup(to) : undefined;

      const backlogSnapshot = backlogItems;
      const sprintSnapshot = sprintItems;
      const movedNew: IssueListItemDto = {
        ...moved,
        epicId: destEpicId !== undefined ? destEpicId : moved.epicId,
      };

      // Optimistic reconstruction of the FULL arrays (one rank space for the
      // backlog, ADR-0013). Insert relative to the destination neighbours so the
      // global order matches the rank the server will assign.
      const withoutActive = (list: IssueListItemDto[]) => list.filter((i) => i.id !== activeId);
      const insertRelative = (list: IssueListItemDto[]) => {
        const copy = withoutActive(list);
        let at = copy.length;
        if (beforeId) {
          const bi = copy.findIndex((i) => i.id === beforeId);
          if (bi >= 0) at = bi + 1;
        } else if (afterId) {
          const ai = copy.findIndex((i) => i.id === afterId);
          if (ai >= 0) at = ai;
        } else {
          at = 0; // empty destination group → front of the backlog
        }
        copy.splice(at, 0, movedNew);
        return copy;
      };

      const nextSprints: Record<string, IssueListItemDto[]> = {};
      for (const sid of Object.keys(sprintItems)) nextSprints[sid] = withoutActive(sprintItems[sid]!);
      let nextBacklog = withoutActive(backlogItems);
      if (destSprintId === null) nextBacklog = insertRelative(backlogItems);
      else nextSprints[destSprintId] = insertRelative(sprintItems[destSprintId] ?? []);

      setBacklogItems(nextBacklog);
      setSprintItems(nextSprints);

      const rollback = () => {
        setBacklogItems(backlogSnapshot);
        setSprintItems(sprintSnapshot);
      };

      try {
        const touchesSprint = !isBacklogList(from) || !isBacklogList(to);
        const epicField = destEpicId !== undefined ? { epicId: destEpicId } : {};
        const updated = touchesSprint
          ? await apiRequest<{ version: number }>(`/api/issues/${activeId}/sprint`, {
              method: "PATCH",
              body: { sprintId: destSprintId, beforeId, afterId, ...epicField, expectedVersion: moved.version },
            })
          : await apiRequest<{ version: number }>(`/api/issues/${activeId}/rank`, {
              method: "PATCH",
              body: { scope: "backlog", beforeId, afterId, ...epicField, expectedVersion: moved.version },
            });

        // Refresh the moved card's version wherever it now lives.
        const bump = (list: IssueListItemDto[]) =>
          list.map((i) => (i.id === activeId ? { ...i, version: updated.version } : i));
        if (destSprintId === null) setBacklogItems(bump);
        else setSprintItems((m) => ({ ...m, [destSprintId]: bump(m[destSprintId] ?? []) }));
      } catch (error) {
        rollback();
        toast.error(error instanceof Error ? error.message : "Couldn't move that issue.");
      }
    },
    [backlogItems, sprintItems, listOf, readList, isListId, groupByEpic],
  );

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const q = issueFilterToQuery(filter);
      q.set("cursor", nextCursor);
      const page = await apiRequest<BacklogDto>(
        `/api/projects/${projectId}/backlog?${q.toString()}`,
      );
      setBacklogItems((prev) => [...prev, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load more.");
    } finally {
      setLoadingMore(false);
    }
  }, [projectId, nextCursor, loadingMore, filter]);

  // Applying a filter re-reads page ONE. The cursor is a position in the old
  // result set, so carrying it over would page into a list that no longer
  // exists — the classic keyset-plus-filter bug.
  const applyFilter = useCallback(
    async (next: IssueFilter) => {
      setFilter(next);
      setFiltering(true);
      try {
        const page = await apiRequest<BacklogDto>(
          `/api/projects/${projectId}/backlog?${issueFilterToQuery(next).toString()}`,
        );
        setBacklogItems(page.items);
        setNextCursor(page.nextCursor);
        setTotal(page.total);
        // A filtered list is a different set; a selection made against the old
        // one would bulk-move issues the user can no longer see.
        setSelected(new Set());
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Couldn't apply the filter.");
      } finally {
        setFiltering(false);
      }
    },
    [projectId],
  );

  const onChanged = useCallback(() => router.refresh(), [router]);

  // An edit in the issue drawer: the drawer refreshes the server data (the
  // sprints); page one of the backlog is reread under the current filter.
  useIssueChanged(
    useCallback(() => {
      void applyFilter(filter);
    }, [applyFilter, filter]),
  );

  const toggleCollapse = useCallback((id: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  // Backlog epic groups (ADR-0026): one per project epic (a drop target even
  // when empty) + a trailing "No epic" group. Items are the backlog filtered by
  // parent — the backlog stays one rank space (ADR-0013); this is a view.
  const backlogGroups = epics
    .map((e) => ({
      listId: backlogGroupId(e.id),
      epicKey: e.key as string | null,
      title: e.title,
      items: backlogItems.filter((i) => (i.epicId ?? null) === e.id),
    }))
    .concat({
      listId: backlogGroupId(null),
      epicKey: null,
      title: "No epic",
      items: backlogItems.filter((i) => !i.epicId),
    });

  // Planned-sprint queue order (FUT-8). Reorder = swap two planned sprints and
  // send the full planning order (ACTIVE ids first — they always sort first).
  const plannedIds = initialSprint.sprints
    .filter((s) => s.sprint.status === "PLANNED")
    .map((s) => s.sprint.id);
  const activeIds = initialSprint.sprints
    .filter((s) => s.sprint.status === "ACTIVE")
    .map((s) => s.sprint.id);

  // Plain function (not memoised): it must read the CURRENT plannedIds/activeIds
  // each render — a useCallback keyed on [projectId, router] would capture the
  // first (empty) render's arrays and silently no-op.
  const moveSprint = async (sprintId: string, direction: "up" | "down") => {
    const order = [...plannedIds];
    const i = order.indexOf(sprintId);
    const j = direction === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j]!, order[i]!];
    try {
      await apiRequest(`/api/projects/${projectId}/sprints/order`, {
        method: "PATCH",
        body: { sprintIds: [...activeIds, ...order] },
      });
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't reorder the sprints.");
    }
  };

  // Sprint targets a row can be moved into via the "…" menu (non-drag path).
  const sprintOptions = initialSprint.sprints.map((s) => ({
    id: s.sprint.id,
    name: s.sprint.name,
  }));

  // Menu-driven move: append the issue to the destination list's end, then
  // refresh (menu actions are infrequent — no optimistic bookkeeping needed).
  const moveViaMenu = useCallback(
    async (item: IssueListItemDto, targetSprintId: string | null) => {
      const destList = targetSprintId === null ? backlogItems : sprintItems[targetSprintId] ?? [];
      const beforeId = destList[destList.length - 1]?.id ?? null;
      try {
        await apiRequest(`/api/issues/${item.id}/sprint`, {
          method: "PATCH",
          body: { sprintId: targetSprintId, beforeId, afterId: null, expectedVersion: item.version },
        });
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Couldn't move that issue.");
      }
    },
    [backlogItems, sprintItems, router],
  );

  const rowMenu = useCallback(
    (item: IssueListItemDto, currentSprintId: string | null) =>
      canWrite ? (
        <RowMenu
          projectId={projectId}
          item={item}
          currentSprintId={currentSprintId}
          sprintOptions={sprintOptions}
          onMove={moveViaMenu}
        />
      ) : null,
    // sprintOptions is derived from props each render; safe to omit from deps.
    [canWrite, projectId, moveViaMenu], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // --- Bulk select + move (a power-user, non-drag path) ---
  const toggleSelect = useCallback((id: string, on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const rowLeading = useCallback(
    (item: IssueListItemDto) =>
      canWrite ? (
        <span onPointerDown={(e: React.PointerEvent) => e.stopPropagation()}>
          <Checkbox
            aria-label={`Select ${item.key}`}
            checked={selected.has(item.id)}
            onCheckedChange={(v) => toggleSelect(item.id, v === true)}
          />
        </span>
      ) : null,
    [canWrite, selected, toggleSelect],
  );

  const bulkMove = useCallback(async () => {
    if (selected.size === 0 || bulkBusy) return;
    const targetSprintId = bulkTarget === "backlog" ? null : bulkTarget;
    const ids = [...selected];
    setBulkBusy(true);
    try {
      // Append each to the destination end, chaining so order is preserved.
      let prevId =
        targetSprintId === null
          ? backlogItems.at(-1)?.id ?? null
          : sprintItems[targetSprintId]?.at(-1)?.id ?? null;
      for (const id of ids) {
        const from = listOf(id);
        // Skip issues already in the destination (nothing to move).
        if (from === (targetSprintId === null ? BACKLOG_LIST : sprintListId(targetSprintId))) {
          continue;
        }
        const item = from ? readList(from).find((i) => i.id === id) : undefined;
        if (!item) continue;
        await apiRequest(`/api/issues/${id}/sprint`, {
          method: "PATCH",
          body: { sprintId: targetSprintId, beforeId: prevId, afterId: null, expectedVersion: item.version },
        });
        prevId = id;
      }
      toast.success(`Moved ${ids.length} ${ids.length === 1 ? "issue" : "issues"}`);
      setSelected(new Set());
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't move the selected issues.");
    } finally {
      setBulkBusy(false);
    }
  }, [selected, bulkBusy, bulkTarget, backlogItems, sprintItems, listOf, readList, router]);

  return (
    <DndContext
      // A fixed id: dnd-kit numbers its aria ids from a module counter, which
      // differs between the server render and the client and fails hydration.
      id="backlog-dnd"
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
    >
      {/* Sprint sections (ACTIVE first, then PLANNED) */}
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">Sprints</h2>
        {canManage && <CreateSprintButton projectId={projectId} onChanged={onChanged} />}
      </div>

      {initialSprint.sprints.length === 0 ? (
        <p className="mb-6 rounded-lg border border-dashed border-border bg-surface-sunken/40 px-6 py-8 text-center text-xs text-muted-foreground">
          {canManage
            ? "No sprints yet. Create one, then drag issues from the backlog to plan it."
            : "No sprints are planned yet."}
        </p>
      ) : (
        <div className="mb-6 flex flex-col gap-4">
          {initialSprint.sprints.map(({ sprint }) => (
            <SprintSection
              key={sprint.id}
              sprint={sprint}
              items={sprintItems[sprint.id] ?? []}
              canWrite={canWrite}
              canManage={canManage}
              onChanged={onChanged}
              completeTargets={initialSprint.sprints
                .filter((s) => s.sprint.status === "PLANNED" && s.sprint.id !== sprint.id)
                .map((s) => ({ id: s.sprint.id, name: s.sprint.name }))}
              queuePosition={
                sprint.status === "PLANNED"
                  ? {
                      canMoveUp: plannedIds.indexOf(sprint.id) > 0,
                      canMoveDown: plannedIds.indexOf(sprint.id) < plannedIds.length - 1,
                      onMove: (dir) => moveSprint(sprint.id, dir),
                    }
                  : null
              }
              renderLeading={rowLeading}
              renderTrailing={(item) => rowMenu(item, sprint.id)}
            />
          ))}
        </div>
      )}

      {/* Backlog section */}
      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="flex items-baseline gap-2 text-sm font-semibold text-foreground">
            Backlog
            {/* Count under the active filter. The list is keyset-paginated, so
                without the server's total this could only say "50 loaded". */}
            <span className="text-xs font-normal text-muted-foreground">
              {filterActive ? `${total} matching` : `${total}`}
            </span>
            {filtering && (
              <span className="text-xs font-normal text-muted-foreground">Filtering…</span>
            )}
          </h2>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Group by</span>
            <Select
              value={groupByEpic ? "epic" : "none"}
              onValueChange={(v) => setGroupByEpic(v === "epic")}
            >
              <SelectTrigger className="h-8 w-24 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>
                <SelectItem value="epic">Epic</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* The same composable filter the Board uses (ADR-0008) — one type, one
            parser, one `where`. `sprints` is deliberately omitted: the backlog
            IS the unsprinted set, so a sprint filter here is meaningless. */}
        <BoardFilterBar
          members={members}
          labels={labels}
          components={components}
          epics={epics}
          filter={filter}
          onChange={applyFilter}
        />

        {/* Reordering a filtered backlog is disabled on purpose. Rank is a
            position in the FULL list; dropping between two visible rows when
            hidden rows sit between them does something the user did not mean.
            Jira takes the same line. Clearing the filter restores dragging. */}
        {filterActive && canWrite && (
          <p className="mb-2 rounded-md border border-border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground">
            Reordering is off while a filter is active — rank is a position in the
            whole backlog, and hidden rows sit between the ones you can see.
          </p>
        )}

        {backlogItems.length === 0 && filterActive && (
          <p className="rounded-lg border border-dashed border-border bg-surface-sunken/40 px-4 py-8 text-center text-xs text-muted-foreground">
            No unscheduled issues match this filter.
          </p>
        )}

        {groupByEpic ? (
          <div className="flex flex-col gap-3">
            {backlogGroups.map((g) => (
              <BacklogGroup
                key={g.listId}
                group={g}
                collapsed={collapsedGroups.has(g.listId)}
                onToggle={() => toggleCollapse(g.listId)}
                canWrite={backlogDraggable}
                renderLeading={rowLeading}
                renderTrailing={(item) => rowMenu(item, null)}
              />
            ))}
          </div>
        ) : (
          <DroppableList
            listId={BACKLOG_LIST}
            items={backlogItems}
            canWrite={backlogDraggable}
            emptyText="The backlog is empty — new issues land here until they're scheduled."
            renderLeading={rowLeading}
            renderTrailing={(item) => rowMenu(item, null)}
          />
        )}
        {canWrite && <InlineCreateIssue projectId={projectId} onCreated={onChanged} />}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 bg-surface-sunken/40 px-4 py-2.5 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <span className="font-medium text-foreground">
              Showing {backlogItems.length} of {total} issues
            </span>
            {nextCursor && (
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-micro font-semibold text-primary">
                More in backlog
              </span>
            )}
          </div>
          {nextCursor ? (
            <Button
              variant="outline"
              size="sm"
              onClick={loadMore}
              loading={loadingMore}
              className="h-8 gap-1.5 text-xs"
            >
              Load next 50 issues
            </Button>
          ) : (
            <span className="text-micro text-muted-foreground">All backlog issues loaded</span>
          )}
        </div>
      </section>

      {/* Completed sprints (history) */}
      {completedSprints.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 text-sm font-semibold text-foreground">Completed sprints</h2>
          <div className="flex flex-col gap-2">
            {completedSprints.map((s) => (
              <CompletedSprintCard
                key={s.id}
                sprint={s}
                canManage={canManage}
                onChanged={onChanged}
              />
            ))}
          </div>
        </section>
      )}

      <DragOverlay>
        {activeItem && (
          <BacklogItem item={activeItem} canWrite={canWrite} overlay />
        )}
      </DragOverlay>

      {/* Bulk action bar — appears while issues are selected */}
      {selected.size > 0 && (
        <div className="sticky bottom-4 z-20 mt-4 flex flex-wrap items-center gap-3 rounded-full border border-border/80 bg-background/90 px-4 py-2 shadow-pop backdrop-blur-md">
          <span className="text-xs font-semibold text-foreground">
            {selected.size} selected
          </span>
          <div className="ml-auto flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Move to</span>
            <Select value={bulkTarget} onValueChange={setBulkTarget}>
              <SelectTrigger className="h-8 w-40 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="backlog">Backlog</SelectItem>
                {sprintOptions.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="xs" onClick={bulkMove} loading={bulkBusy} className="h-8 px-3 text-xs">
              Move
            </Button>
            <Button size="xs" variant="ghost" onClick={() => setSelected(new Set())} className="h-8 px-2.5 text-xs">
              Clear
            </Button>
          </div>
        </div>
      )}
    </DndContext>
  );
}
