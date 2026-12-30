"use client";

import { issueFilterToQuery } from "@/features/issues/lib/issue-filter-query";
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
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { Bleed } from "@/shared/components/layout/app-frame";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { IssueFilterRow, type FilterOptions } from "@/features/issues/components/issue-filter-row";
import { IssueBulkBar } from "@/features/issues/components/issue-bulk-bar";
import { LazyCreateIssueDialog } from "@/features/issues/components/lazy-create-issue-dialog";
import type { GroupState } from "@/features/issues/components/issue-group";
import { useIssueChanged } from "@/features/issues/components/drawer/issue-changed";
import { RowEditingProvider, type RowEditing } from "@/features/issues/components/issue-row-cells";
import { useRowEdits } from "@/features/issues/hooks/use-row-edits";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";
import { isIssueFilterActive } from "@/features/issues/lib/issue-filter-query";
import { reportBulk } from "@/features/bulk-edit/lib/report-bulk";
import type {
  BulkDeleteResultDto,
  BulkEditResultDto,
} from "@/features/bulk-edit/types/bulk-edit.types";
import type { BulkEditChanges } from "@/features/bulk-edit/validation/bulk-edit.schemas";
import {
  backlogApiQuery,
  backlogSearch,
  type BacklogQuery,
} from "@/features/backlog/lib/backlog-url";
import {
  BACKLOG_EPIC_GROUPS_PAGE,
  type BacklogDto,
  type BacklogEpicGroupDto,
  type BacklogGroupDto,
} from "@/features/backlog/types/backlog.types";
import {
  SPRINT_SECTION_PAGE,
  type SprintIssuePageDto,
  type SprintPanelDto,
  type SprintWithProgressDto,
} from "@/features/sprints/types/sprint.types";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import {
  BACKLOG_LIST,
  backlogGroupId,
  epicOfGroup,
  isBacklogGroup,
  isBacklogList,
  sprintIdOf,
  sprintListId,
  type ListId,
} from "./planning/list-ids";
import { DragRow, PlanningList, markDragEnd } from "./planning/planning-list";
import { MoreButton, SprintCard } from "./planning/sprint-card";
import { BacklogCard, CompletedSprints, EpicGroupHeader, MoreEpicsRow } from "./planning/backlog-card";
import {
  CompleteSprintDialog,
  CreateSprintDialog,
  DeleteSprintDialog,
  EditSprintDialog,
  StartSprintDialog,
} from "./planning/sprint-dialogs";

// The Backlog page (Stitch 08/08b/08c; 06_backlog, 07_sprint, ADR-0065): one
// card per open sprint, then the backlog (flat, or in epic groups), then the
// closed history. Filter and group live in the URL (06_backlog BR-12); every
// list pages on its own (BR-10, 07_sprint BR-13). Drag moves issues between
// any two lists — PATCH /rank inside the backlog, PATCH /sprint across — and is
// off while a filter is on (BR-8). VIEWER is read-only.

const SEARCH_DELAY_MS = 300;

const GROUP_CHOICES: { value: BacklogGroupDto; short: string }[] = [
  { value: "NONE", short: "None" },
  { value: "EPIC", short: "Epic" },
];

/** Stitch 08/08c's "Group: None ▾": plain words, a blue chip once grouped. */
function GroupMenu({
  value,
  onChange,
}: {
  value: BacklogGroupDto;
  onChange: (value: BacklogGroupDto) => void;
}) {
  const current = GROUP_CHOICES.find((c) => c.value === value);
  const grouped = value !== "NONE";
  return (
    <div className="flex items-center gap-1 whitespace-nowrap text-xs text-muted-foreground">
      <span>Group:</span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Group: ${current?.short ?? value}`}
            className={cn(
              "flex items-center gap-1 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
              grouped
                ? "bg-accent-tint px-2 py-0.5 font-semibold text-accent"
                : "font-medium text-foreground hover:text-accent",
            )}
          >
            <span>{current?.short ?? value}</span>
            <MaterialSymbol
              name={ms.expand_more}
              size={12}
              className={grouped ? "text-brand" : "text-muted-foreground"}
            />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {GROUP_CHOICES.map((choice) => (
            <DropdownMenuItem
              key={choice.value}
              onSelect={() => onChange(choice.value)}
              className={cn(choice.value === value && "font-semibold")}
            >
              {choice.short}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

const collisionDetection: CollisionDetection = (args) => {
  const pointer = pointerWithin(args);
  return pointer.length > 0 ? pointer : rectIntersection(args);
};

function pageState(
  page: { items: IssueListItemDto[]; nextCursor: string | null; total: number },
  pageSize: number,
): GroupState {
  return {
    total: page.total,
    items: page.items,
    nextCursor: page.nextCursor,
    pageStart: 0,
    pageSize,
    cursors: page.nextCursor ? [null, page.nextCursor] : [null],
    loading: false,
  };
}

/** Every list's first page, and which epic groups still have to read theirs. */
function fromProps(panel: SprintPanelDto, backlog: BacklogDto, pageSize: number) {
  const sections: Record<string, GroupState> = {};
  const unloaded = new Set<string>();
  for (const s of panel.sprints) sections[sprintListId(s.sprint.id)] = pageState(s, SPRINT_SECTION_PAGE);
  if (backlog.groups) {
    for (const g of backlog.groups) {
      const key = backlogGroupId(g.epicId);
      sections[key] = pageState({ items: g.items ?? [], nextCursor: g.nextCursor, total: g.count }, pageSize);
      if (g.items === null) unloaded.add(key);
    }
  } else {
    sections[BACKLOG_LIST] = pageState(backlog, pageSize);
  }
  return { sections, unloaded };
}

/** The epic-group paging as the first page left it (PERF-31). */
function firstEpicPage(backlog: BacklogDto) {
  return {
    groups: [] as BacklogEpicGroupDto[],
    cursor: backlog.epicCursor,
    more: backlog.moreEpics,
    loading: false,
  };
}

type DialogState =
  | { kind: "create" }
  | { kind: "start" | "complete" | "edit" | "delete"; sprint: SprintWithProgressDto }
  | null;

const COMPLETED = "completed";

export function SprintPlanningView({
  projectId,
  projectName,
  query,
  panel,
  backlog,
  pageSize,
  options,
  rowEdit,
  thisYear,
}: {
  projectId: string;
  projectName: string;
  query: BacklogQuery;
  panel: SprintPanelDto;
  backlog: BacklogDto;
  pageSize: number;
  options: FilterOptions;
  /**
   * Inline edit (04_issues BR-21, FILT-15), as the project Issues page knows
   * it: whether the viewer may edit this project's issues, and its workflow.
   */
  rowEdit: {
    canEdit: boolean;
    statuses: readonly WorkflowStatusDto[];
    allowedMoves: Record<string, string[]> | null;
  };
  thisYear: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [navigating, startNavigation] = useTransition();
  const canWrite = panel.canWrite && backlog.canWrite;
  const canManage = panel.canManage;
  const narrowed = isIssueFilterActive(query.filter);
  // Rank is a position in the whole list; with rows hidden a drop between two
  // visible ones means something nobody intended (06_backlog BR-8).
  const draggable = canWrite && !narrowed;

  // New server data (a navigation, or a refresh after a write) replaces every
  // list. Adjusted during render so stale rows are never painted.
  const view = backlogSearch(query);
  const [seen, setSeen] = useState({ panel, backlog, view });
  const [{ sections, unloaded }, setLists] = useState(() => fromProps(panel, backlog, pageSize));
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [openState, setOpenState] = useState<Record<string, boolean>>({});
  // Epic groups past the first page (PERF-31), loaded by "Show N more epics".
  const [moreEpics, setMoreEpics] = useState(() => firstEpicPage(backlog));
  if (seen.panel !== panel || seen.backlog !== backlog) {
    setSeen({ panel, backlog, view });
    const next = fromProps(panel, backlog, pageSize);
    // A refresh (same filter and group, after a write) keeps the epic groups
    // loaded past the first page, with their lists as they stand: otherwise a
    // drop into one would fold it back behind "Show more". A navigation starts
    // again from the first page.
    const inFirst = new Set((backlog.groups ?? []).map((g) => g.epicId));
    const kept =
      seen.view === view && backlog.groups
        ? moreEpics.groups.filter((g) => !inFirst.has(g.epicId))
        : [];
    for (const g of kept) {
      const key = backlogGroupId(g.epicId);
      if (sections[key]) next.sections[key] = sections[key];
      if (unloaded.has(key)) next.unloaded.add(key);
    }
    setMoreEpics(kept.length > 0 ? { ...moreEpics, groups: kept, loading: false } : firstEpicPage(backlog));
    setLists(next);
    setSelected(new Set());
    // A group that comes back unread starts closed again.
    setOpenState((o) => Object.fromEntries(Object.entries(o).filter(([k]) => !next.unloaded.has(k))));
  }
  const setSections = useCallback(
    (update: (all: Record<string, GroupState>) => Record<string, GroupState>) =>
      setLists((l) => ({ ...l, sections: update(l.sections) })),
    [],
  );
  // Responses for lists that have since been replaced are dropped.
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1;
  }, [panel, backlog]);

  // ---- Inline edit (FILT-15) ----------------------------------------------
  // A row changes where it is; a status edit doesn't move it between lists or
  // touch the sprint's numbers until the page is next read (BR-21).
  const replaceItem = useCallback(
    (id: string, next: (item: IssueListItemDto) => IssueListItemDto) =>
      setSections((all) =>
        Object.fromEntries(
          Object.entries(all).map(([k, list]) => [
            k,
            list.items.some((i) => i.id === id)
              ? { ...list, items: list.items.map((i) => (i.id === id ? next(i) : i)) }
              : list,
          ]),
        ),
      ),
    [setSections],
  );
  const members = options.members;
  const membersOf = useCallback(() => members, [members]);
  const edits = useRowEdits({ replaceItem, membersOf, generation });
  const rowOptions = useMemo(
    () => ({ statuses: rowEdit.statuses, allowedMoves: rowEdit.allowedMoves, members }),
    [rowEdit.statuses, rowEdit.allowedMoves, members],
  );
  const editing: RowEditing = {
    canEdit: () => rowEdit.canEdit,
    optionsFor: () => rowOptions,
    pending: edits.pending,
    onEdit: (item, edit) => void edits.onEdit(item, edit),
    showStart: false,
  };

  const isOpen = (key: string, byDefault = !unloaded.has(key)) =>
    key in openState ? openState[key]! : byDefault;

  const navigate = useCallback(
    (next: BacklogQuery) => {
      startNavigation(() => {
        router.replace(`${pathname}${backlogSearch(next)}`, { scroll: false });
      });
    },
    [pathname, router],
  );
  const refresh = useCallback(() => startNavigation(() => router.refresh()), [router]);
  // An edit in the issue drawer can move an issue between lists or change a
  // count; the page is read again.
  useIssueChanged(refresh);

  // ---- Search (debounced into the URL, like the Board) --------------------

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
      const filter: IssueFilter = { ...query.filter };
      if (value) filter.search = value;
      else delete filter.search;
      navigate({ ...query, filter });
    }, SEARCH_DELAY_MS);
  };

  // ---- Paging -------------------------------------------------------------

  const urlFor = useCallback(
    (key: string, extra: Record<string, string>) => {
      const sprintId = sprintIdOf(key as ListId);
      if (sprintId) return `/api/sprints/${sprintId}/issues${backlogApiQuery(query.filter, extra)}`;
      if (isBacklogGroup(key)) {
        const epicId = epicOfGroup(key as ListId);
        const filter: IssueFilter = { ...query.filter, epicId: epicId ?? undefined };
        return `/api/projects/${projectId}/backlog${backlogApiQuery(
          filter,
          epicId ? extra : { ...extra, noEpic: "true" },
        )}`;
      }
      return `/api/projects/${projectId}/backlog${backlogApiQuery(query.filter, extra)}`;
    },
    [projectId, query.filter],
  );

  const loadPage = useCallback(
    async (key: string, page: number, size: number, mode: "replace" | "append") => {
      const list = sections[key];
      if (!list) return;
      const cursor = page === 0 ? null : list.cursors[page];
      if (page > 0 && !cursor) return;
      const mine = generation.current;
      setSections((all) => ({ ...all, [key]: { ...all[key]!, loading: true } }));
      try {
        const res = await apiRequest<SprintIssuePageDto>(
          urlFor(key, { take: String(size), ...(cursor ? { cursor } : {}) }),
        );
        if (generation.current !== mine) return;
        setSections((all) => {
          const prev = all[key]!;
          const cursors = page === 0 && size !== prev.pageSize ? [null] : [...prev.cursors];
          cursors[page + 1] = res.nextCursor;
          if (!res.nextCursor) cursors.length = page + 1;
          return {
            ...all,
            [key]: {
              total: res.total,
              items: mode === "append" ? [...prev.items, ...res.items] : res.items,
              nextCursor: res.nextCursor,
              pageStart: mode === "append" ? prev.pageStart : page,
              pageSize: size,
              cursors,
              loading: false,
            },
          };
        });
      } catch (error) {
        if (generation.current !== mine) return;
        setSections((all) => ({ ...all, [key]: { ...all[key]!, loading: false } }));
        toast.error(error instanceof Error ? error.message : "Could not load issues.");
      }
    },
    [sections, setSections, urlFor],
  );

  const showMoreEpics = async () => {
    const cursor = moreEpics.cursor;
    if (!cursor || moreEpics.loading) return;
    const mine = generation.current;
    setMoreEpics((m) => ({ ...m, loading: true }));
    try {
      const res = await apiRequest<BacklogDto>(
        `/api/projects/${projectId}/backlog${backlogApiQuery(query.filter, {
          group: "EPIC",
          epicCursor: cursor,
        })}`,
      );
      if (generation.current !== mine) return;
      // Closed, like any group that doesn't open with the page: each reads its
      // issues when opened, and is a drop target once open.
      const fresh = (res.groups ?? []).filter((g) => !(backlogGroupId(g.epicId) in sections));
      setLists((l) => {
        const nextSections = { ...l.sections };
        const nextUnloaded = new Set(l.unloaded);
        for (const g of fresh) {
          const key = backlogGroupId(g.epicId);
          nextSections[key] = pageState({ items: [], nextCursor: null, total: g.count }, pageSize);
          nextUnloaded.add(key);
        }
        return { sections: nextSections, unloaded: nextUnloaded };
      });
      setMoreEpics((m) => ({
        groups: [...m.groups, ...fresh],
        cursor: res.epicCursor,
        more: res.moreEpics,
        loading: false,
      }));
    } catch (error) {
      if (generation.current !== mine) return;
      setMoreEpics((m) => ({ ...m, loading: false }));
      toast.error(error instanceof Error ? error.message : "Could not load more epics.");
    }
  };

  const toggle = (key: string) => {
    const opening = !isOpen(key);
    setOpenState((o) => ({ ...o, [key]: opening }));
    if (opening && unloaded.has(key)) {
      setLists((l) => {
        const rest = new Set(l.unloaded);
        rest.delete(key);
        return { ...l, unloaded: rest };
      });
      void loadPage(key, 0, sections[key]?.pageSize ?? pageSize, "replace");
    }
  };

  // ---- Drag ---------------------------------------------------------------

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const [dragged, setDragged] = useState<IssueListItemDto | null>(null);

  const listOf = (id: string): ListId | null => {
    for (const [key, list] of Object.entries(sections)) {
      if (list.items.some((i) => i.id === id)) return key as ListId;
    }
    return null;
  };

  function onDragStart(event: DragStartEvent) {
    const id = String(event.active.id);
    const from = listOf(id);
    setDragged(from ? (sections[from]!.items.find((i) => i.id === id) ?? null) : null);
  }

  async function onDragEnd(event: DragEndEvent) {
    markDragEnd();
    setDragged(null);
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    const from = listOf(activeId);
    const to = overId in sections ? (overId as ListId) : listOf(overId);
    if (!from || !to) return;
    const moved = sections[from]!.items.find((i) => i.id === activeId);
    if (!moved) return;

    // Neighbours in the destination as shown, the moved row taken out.
    const fromItems = sections[from]!.items.filter((i) => i.id !== activeId);
    const base = from === to ? fromItems : sections[to]!.items;
    const overIndex = base.findIndex((i) => i.id === overId);
    // Dropping on a row below the dragged one in the same list lands after it.
    const sameListDown =
      from === to && sections[from]!.items.findIndex((i) => i.id === overId) >
        sections[from]!.items.findIndex((i) => i.id === activeId);
    const insertAt = overIndex >= 0 ? overIndex + (sameListDown ? 1 : 0) : base.length;
    const beforeId = base[insertAt - 1]?.id ?? null;
    const afterId = base[insertAt]?.id ?? null;

    const destSprintId = sprintIdOf(to);
    // Landing in another epic group re-parents the issue (06_backlog BR-7).
    const destEpicId = isBacklogGroup(to) && to !== from ? epicOfGroup(to) : undefined;
    const movedNew: IssueListItemDto =
      destEpicId !== undefined ? { ...moved, epicId: destEpicId } : moved;

    const snapshot = { [from]: sections[from]!, [to]: sections[to]! };
    setSections((all) => {
      const next = { ...all };
      if (from !== to) next[from] = { ...all[from]!, items: fromItems, total: all[from]!.total - 1 };
      next[to] = {
        ...all[to]!,
        items: [...base.slice(0, insertAt), movedNew, ...base.slice(insertAt)],
        total: from === to ? all[to]!.total : all[to]!.total + 1,
      };
      return next;
    });

    try {
      const epicField = destEpicId !== undefined ? { epicId: destEpicId } : {};
      const crossesSprint = !isBacklogList(from) || !isBacklogList(to);
      const updated = crossesSprint
        ? await apiRequest<{ version: number }>(`/api/issues/${activeId}/sprint`, {
            method: "PATCH",
            body: { sprintId: destSprintId, beforeId, afterId, ...epicField, expectedVersion: moved.version },
          })
        : await apiRequest<{ version: number }>(`/api/issues/${activeId}/rank`, {
            method: "PATCH",
            body: { scope: "backlog", beforeId, afterId, ...epicField, expectedVersion: moved.version },
          });
      setSections((all) => ({
        ...all,
        [to]: {
          ...all[to]!,
          items: all[to]!.items.map((i) => (i.id === activeId ? { ...i, version: updated.version } : i)),
        },
      }));
      // A sprint's header counts are the server's (07_sprint BR-7).
      if (sprintIdOf(from) !== destSprintId) refresh();
    } catch (error) {
      setSections((all) => ({ ...all, ...snapshot }));
      toast.error(error instanceof Error ? error.message : "Couldn't move that issue.");
    }
  }

  // ---- Planned-sprint queue (BR-11) ---------------------------------------

  const planned = panel.sprints.filter((s) => s.sprint.status === "PLANNED").map((s) => s.sprint.id);
  const activeIds = panel.sprints.filter((s) => s.sprint.status === "ACTIVE").map((s) => s.sprint.id);
  const moveSprint = async (sprintId: string, direction: -1 | 1) => {
    const order = [...planned];
    const i = order.indexOf(sprintId);
    const j = i + direction;
    if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j]!, order[i]!];
    try {
      await apiRequest(`/api/projects/${projectId}/sprints/order`, {
        method: "PATCH",
        body: { sprintIds: [...activeIds, ...order] },
      });
      refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't reorder the sprints.");
    }
  };

  // ---- Selection and the bulk bar (Stitch 08b) ----------------------------

  const onSelect = useCallback((id: string, on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const [bulkBusy, setBulkBusy] = useState(false);

  async function applyBulk(changes: BulkEditChanges) {
    setBulkBusy(true);
    try {
      const result = await apiRequest<BulkEditResultDto>("/api/issues/bulk", {
        method: "POST",
        body: { issueIds: [...selected], changes },
      });
      reportBulk(result.updated, "updated", result.skipped, result.results);
      refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not change the issues.");
    } finally {
      setBulkBusy(false);
    }
  }

  async function deleteBulk() {
    setBulkBusy(true);
    try {
      const result = await apiRequest<BulkDeleteResultDto>("/api/issues/bulk/delete", {
        method: "POST",
        body: { issueIds: [...selected] },
      });
      reportBulk(result.deleted, "deleted", 0, result.results);
      refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete the issues.");
    } finally {
      setBulkBusy(false);
    }
  }

  // ---- Dialogs ------------------------------------------------------------

  const [dialog, setDialog] = useState<DialogState>(null);
  const [createIn, setCreateIn] = useState<string | null>(null);
  const closeDialog = (open: boolean) => {
    if (!open) setDialog(null);
  };
  const activeSprint = panel.sprints.find((s) => s.sprint.status === "ACTIVE")?.sprint ?? null;
  const goToSprint = (sprintId: string) =>
    document
      .getElementById(`sprint-${sprintId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });

  // ---- Rendering ----------------------------------------------------------

  const list = (
    key: ListId,
    empty: string,
    extra: { onViewAll?: () => void; sizes?: boolean } = {},
  ) => {
    const state = sections[key];
    if (!state) return null;
    return (
      <PlanningList
        listId={key}
        state={state}
        draggable={draggable}
        selectable={canWrite}
        selected={selected}
        onSelect={onSelect}
        canCreate={canWrite}
        onCreate={() => setCreateIn(key)}
        onShowMore={() =>
          void loadPage(
            key,
            state.pageStart + Math.ceil(state.items.length / state.pageSize),
            state.pageSize,
            "append",
          )
        }
        onPage={(page) => void loadPage(key, page, state.pageSize, "replace")}
        onPageSize={(size) => void loadPage(key, 0, size, "replace")}
        onViewAll={extra.onViewAll}
        sizes={extra.sizes}
        empty={empty}
        thisYear={thisYear}
      />
    );
  };

  const groups = backlog.groups;
  const epicGroup = (g: BacklogEpicGroupDto) => {
    const key = backlogGroupId(g.epicId);
    const open = isOpen(key);
    return (
      <div key={key} className="border-b border-border last:border-b-0">
        <EpicGroupHeader
          epicKey={g.epicKey}
          title={g.title}
          count={sections[key]?.total ?? g.count}
          open={open}
          onToggle={() => toggle(key)}
        />
        {open &&
          list(
            key,
            g.epicId ? `Drag issues here to add them to ${g.title}` : "Issues with no epic land here",
          )}
      </div>
    );
  };

  return (
    <Bleed fill={false} className={cn("pb-10", navigating && "opacity-80 transition-opacity")}>
      <IssueFilterRow
        query={query}
        // Each card is a sprint already; the bulk bar keeps the list.
        options={{ ...options, sprints: [] }}
        search={search}
        onSearch={onSearch}
        onChange={navigate}
        onClear={() => {
          setSearch("");
          navigate({ ...query, filter: {} });
        }}
        epicPill
        look="backlog"
        trailing={
          <div className="flex items-center gap-3">
            <GroupMenu value={query.group} onChange={(group) => navigate({ ...query, group })} />
            {canManage && (
              <button
                type="button"
                onClick={() => setDialog({ kind: "create" })}
                // Stitch's #2F7EDA words are 4.1:1 at 12px; they take the accent ink (UI-48).
                className="flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-brand bg-surface px-3.5 text-xs font-semibold text-accent transition-colors hover:bg-accent-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <MaterialSymbol name={ms.add_wght600} size={14} />
                Create sprint
              </button>
            )}
          </div>
        }
      />

      <div className="flex flex-col gap-4 px-4 md:px-6" aria-busy={navigating}>
        {!canWrite && (
          // The same line the Board shows a viewer (Stitch 07b).
          <div className="flex h-10 items-center gap-2.5 rounded-[10px] border border-border bg-surface px-4">
            <MaterialSymbol name={ms.visibility_opsz24} size={18} className="text-muted-foreground" />
            <span className="truncate text-[13px] text-foreground-soft">
              You have view access to {projectName}. Ask a project lead to make changes.
            </span>
          </div>
        )}
        {canWrite && narrowed && (
          <p role="status" className="text-xs text-muted-foreground">
            Dragging is off while a filter is on: rank is a position in the whole list, and hidden
            issues sit between the ones you can see. Select issues to move them instead.
          </p>
        )}

        <RowEditingProvider value={editing}>
        <DndContext
          // A fixed id: dnd-kit numbers its aria ids from a module counter, which
          // differs between the server render and the client and fails hydration.
          id="backlog-dnd"
          sensors={sensors}
          collisionDetection={collisionDetection}
          onDragStart={onDragStart}
          onDragEnd={(event) => void onDragEnd(event)}
          onDragCancel={() => {
            markDragEnd();
            setDragged(null);
          }}
        >
          {panel.sprints.length === 0 && (
            <p className="rounded-[14px] border border-dashed border-outline-variant bg-surface-sunken px-6 py-8 text-center text-xs text-muted-foreground">
              {canManage
                ? "No sprints yet. Create one, then drag issues from the backlog to plan it."
                : "No sprints are planned yet."}
            </p>
          )}

          {panel.sprints.map(({ sprint }) => {
            const key = sprintListId(sprint.id);
            const position = planned.indexOf(sprint.id);
            return (
              <SprintCard
                key={sprint.id}
                sprint={sprint}
                open={isOpen(key)}
                onToggle={() => toggle(key)}
                canManage={canManage}
                onStart={() => setDialog({ kind: "start", sprint })}
                onComplete={() => setDialog({ kind: "complete", sprint })}
                onEdit={() => setDialog({ kind: "edit", sprint })}
                onDelete={() => setDialog({ kind: "delete", sprint })}
                queue={
                  sprint.status === "PLANNED"
                    ? {
                        up: position > 0 ? () => void moveSprint(sprint.id, -1) : null,
                        down:
                          position < planned.length - 1 ? () => void moveSprint(sprint.id, 1) : null,
                      }
                    : null
                }
              >
                {list(
                  key,
                  narrowed
                    ? "No issues in this sprint match the filter."
                    : `Drag issues here to plan ${sprint.name}`,
                  {
                    sizes: false,
                    // The same issues the card counts: this page's filter, and
                    // no subtasks, which a sprint card never lists (audit P-11).
                    onViewAll: () => {
                      const q = issueFilterToQuery({
                        ...query.filter,
                        sprintId: sprint.id,
                        subtask: "exclude",
                      });
                      q.set("group", "none");
                      router.push(`/projects/${projectId}/issues?${q.toString()}`);
                    },
                  },
                )}
              </SprintCard>
            );
          })}

          <BacklogCard
            total={backlog.total}
            filtered={narrowed}
            menu={
              canWrite ? (
                <MoreButton label="Backlog actions">
                  <DropdownMenuItem onSelect={() => setCreateIn(BACKLOG_LIST)}>Create issue</DropdownMenuItem>
                </MoreButton>
              ) : undefined
            }
          >
            {groups ? (
              groups.length === 0 ? (
                <p className="px-4 py-8 text-center text-xs text-muted-foreground">
                  No backlog issues match this filter.
                </p>
              ) : (
                <>
                  {/* Epic groups in their order, those loaded past the first
                      page after them, then "Show N more epics", then Deleted
                      epic and No epic — today's order once every page is in. */}
                  {[...groups.filter((g) => g.epicKey !== null), ...moreEpics.groups].map(epicGroup)}
                  {moreEpics.cursor && moreEpics.more > 0 && (
                    <MoreEpicsRow
                      count={Math.min(moreEpics.more, BACKLOG_EPIC_GROUPS_PAGE)}
                      loading={moreEpics.loading}
                      onShowMore={() => void showMoreEpics()}
                    />
                  )}
                  {groups.filter((g) => g.epicKey === null).map(epicGroup)}
                </>
              )
            ) : (
              list(
                BACKLOG_LIST,
                narrowed
                  ? "No backlog issues match this filter."
                  : "The backlog is empty — new issues land here until they're planned.",
              )
            )}
          </BacklogCard>

          <DragOverlay>{dragged && <DragRow item={dragged} thisYear={thisYear} />}</DragOverlay>
        </DndContext>
        </RowEditingProvider>

        {panel.completedSprints.length > 0 && (
          <CompletedSprints
            sprints={panel.completedSprints}
            // Stitch 08 draws the history closed.
            open={isOpen(COMPLETED, false)}
            onToggle={() => setOpenState((o) => ({ ...o, [COMPLETED]: !isOpen(COMPLETED, false) }))}
            canManage={canManage}
            onDelete={(sprint) => setDialog({ kind: "delete", sprint })}
            reportHref={(sprintId) => `/projects/${projectId}/reports?sprintId=${sprintId}`}
          />
        )}

        {selected.size > 0 && (
          <IssueBulkBar
            count={selected.size}
            options={options}
            fields={["sprint", "assignee", "priority"]}
            sprintLabel="Move to sprint"
            noSprintLabel="Backlog"
            busy={bulkBusy}
            look="backlog"
            onApply={(changes) => void applyBulk(changes)}
            onDelete={deleteBulk}
            onClear={() => setSelected(new Set())}
          />
        )}
      </div>

      {canManage && (
        <CreateSprintDialog
          projectId={projectId}
          open={dialog?.kind === "create"}
          onOpenChange={closeDialog}
          onChanged={refresh}
        />
      )}
      {dialog && dialog.kind !== "create" && (
        <>
          <EditSprintDialog
            sprint={dialog.sprint}
            open={dialog.kind === "edit"}
            onOpenChange={closeDialog}
            onChanged={refresh}
          />
          <DeleteSprintDialog
            sprint={dialog.sprint}
            open={dialog.kind === "delete"}
            onOpenChange={closeDialog}
            onChanged={refresh}
          />
          <StartSprintDialog
            sprint={dialog.sprint}
            projectName={projectName}
            activeSprint={activeSprint}
            open={dialog.kind === "start"}
            onOpenChange={closeDialog}
            onChanged={refresh}
            onGoTo={goToSprint}
          />
          <CompleteSprintDialog
            sprint={dialog.sprint}
            targets={panel.sprints
              .filter((s) => s.sprint.status === "PLANNED" && s.sprint.id !== dialog.sprint.id)
              .map((s) => s.sprint)}
            backlogIssues={panel.backlogIssues}
            open={dialog.kind === "complete"}
            onOpenChange={closeDialog}
            onChanged={refresh}
          />
        </>
      )}

      {canWrite && (
        <LazyCreateIssueDialog
          projectId={projectId}
          lockProject
          sprintId={createIn ? sprintIdOf(createIn as ListId) : null}
          // "+ Create issue" inside an epic group makes an issue of that epic
          // (audit P-7).
          epicId={createIn && isBacklogGroup(createIn) ? epicOfGroup(createIn as ListId) : null}
          trigger={null}
          open={createIn !== null}
          onOpenChange={(open) => {
            if (!open) setCreateIn(null);
          }}
          onCreated={refresh}
        />
      )}
    </Bleed>
  );
}
