"use client";

import type { ProjectMemberDto } from "@/features/projects/types/project.types";
import type { FilterNamesDto } from "@/features/saved-views/types/saved-view.types";
import { normalizeLinkQuery } from "@/features/saved-views/lib/link-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { AppFrame } from "@/shared/components/layout/app-frame";
import { issueFilterToQuery } from "@/features/issues/lib/issue-filter-query";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { BulkActionBar } from "@/features/bulk-edit/components/bulk-action-bar";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";
import type { BulkEditChanges } from "@/features/bulk-edit/validation/bulk-edit.schemas";
import type { BulkEditResultDto } from "@/features/bulk-edit/types/bulk-edit.types";
import type { CustomFieldDefinitionDto } from "@/features/custom-fields/types/custom-field.types";
import { ViewPanel, type PanelCounts } from "@/features/saved-views/components/view-panel";
import { ViewSwitcher } from "@/features/saved-views/components/view-switcher";
import { IssueTable } from "@/features/saved-views/components/issue-table";
import { MoreFiltersPanel } from "@/features/saved-views/components/more-filters-panel";
import {
  SORT_TEXT,
  WorkspaceFilterRow,
  filterChips,
  projectText,
  type PersonOption,
  type ProjectOption,
} from "@/features/saved-views/components/workspace-filter-row";
import {
  AllViewsDialog,
  CountLine,
  DeleteViewDialog,
  EmptyResult,
  Notice,
  TableFooter,
  WorkspaceHeader,
} from "@/features/saved-views/components/workspace-parts";
import { SaveViewDialog, type SaveViewMode } from "@/features/saved-views/components/save-view-dialog";
import {
  DEFAULT_PAGE_SIZE,
  DEFAULT_SORT,
  type CrossProjectIssueDto,
  type IssueQueryResultDto,
  type SavedViewDto,
  type SavedViewSortDto,
} from "@/features/saved-views/types/saved-view.types";

// The cross-project issue list and its saved views: Stitch 13, 13b, 13c
// (22_saved_views §5, ADR-0069).
//
// The question (filter, sort, page size, and the view it came from) is
// mirrored into the URL on every change, so any state is a link. Saving is for
// the questions worth naming.

function buildQuery(
  filter: IssueFilter,
  sort: SavedViewSortDto,
  page: { cursor?: string; pageSize?: number } = {},
) {
  const q = issueFilterToQuery(filter);
  if (sort !== DEFAULT_SORT) q.set("sort", sort);
  if (page.cursor) q.set("cursor", page.cursor);
  if (page.pageSize && page.pageSize !== DEFAULT_PAGE_SIZE) q.set("take", String(page.pageSize));
  return q;
}

/**
 * The URL for the current question, without the page position: a cursor is an
 * opaque row id, so a link reopens the list at its first page
 * (06_Issues_Gate_Report.md §3). `view` names the view it came from, so a
 * reload keeps the header, the panel's mark and Save.
 */
function shareableUrl(filter: IssueFilter, sort: SavedViewSortDto, pageSize: number, viewId: string | null) {
  const q = buildQuery(filter, sort, { pageSize });
  if (viewId) q.set("view", viewId);
  const text = q.toString();
  return text ? `/issues?${text}` : "/issues";
}

/** Same filter, ignoring key order. */
function sameFilter(a: IssueFilter, b: IssueFilter): boolean {
  return issueFilterToQuery(a).toString() === issueFilterToQuery(b).toString();
}

export function IssueWorkspace({
  projects,
  people,
  currentUserId,
  views,
  counts,
  filterableFields,
  initialView,
  initialFilter,
  initialSort = DEFAULT_SORT,
  initialPageSize = DEFAULT_PAGE_SIZE,
  droppedParams,
  linkKey,
  filterNames,
}: {
  projects: ProjectOption[];
  /** For the Assignee picker: people the viewer may see (BR-18). */
  people: PersonOption[];
  currentUserId: string;
  /** From the server; a save, rename or delete refreshes the route. */
  views: SavedViewDto[];
  /** The panel's capped counts, still resolving when the list first paints. */
  counts: PanelCounts;
  /** Fields at least one project enables — the ones worth offering (ADR-0043). */
  filterableFields: CustomFieldDefinitionDto[];
  /** `?view=`, when the link named a view the caller may open. */
  initialView: SavedViewDto | null;
  /** Parsed from the URL server-side, so a shared link opens filtered. */
  initialFilter: IssueFilter;
  /** `?sort=` from the URL, so a link to a sorted list stays sorted. */
  initialSort?: SavedViewSortDto;
  /** `?take=` from the URL, so a shared link keeps the sender's page size. */
  initialPageSize?: number;
  /** Link values that failed and were left out (BR-19). */
  droppedParams: string[];
  /** Names for the ids in the link's filter and every view's (audit I-19). */
  filterNames: FilterNamesDto;
  /**
   * The query the server rendered this page for, normalized. It changes when
   * a link brings a new question to the page already open (audit I-16).
   */
  linkKey: string;
}) {
  const router = useRouter();
  const [activeSnapshot, setActiveSnapshot] = useState<SavedViewDto | null>(initialView);
  // The panel's copy is fresher after a refresh; the snapshot covers the
  // moment between a save and that refresh.
  const activeView = activeSnapshot
    ? (views.find((v) => v.id === activeSnapshot.id) ?? activeSnapshot)
    : null;
  const [filter, setFilter] = useState<IssueFilter>(initialFilter);
  const [sort, setSort] = useState<SavedViewSortDto>(initialSort);
  const [dropped, setDropped] = useState(droppedParams);

  const [result, setResult] = useState<IssueQueryResultDto | null>(null);
  const [items, setItems] = useState<CrossProjectIssueDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [pageSize, setPageSize] = useState<number>(initialPageSize);
  /**
   * The cursor that opened each page after the first — so `cursors.length + 1`
   * is the page number and `cursors.at(-1)` is what the current page was
   * fetched with. A stack, because the API is keyset-paginated: going back
   * re-uses the cursor you arrived with.
   */
  const [cursors, setCursors] = useState<string[]>([]);
  const scroller = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [applying, setApplying] = useState(false);
  // Anchor for shift-click range selection.
  const lastClicked = useRef<string | null>(null);

  const [dialog, setDialog] = useState<SaveViewMode | null>(null);
  const [allViewsOpen, setAllViewsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [deleting, setDeleting] = useState<SavedViewDto | null>(null);
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);

  // Guards against a slow request landing after a faster later one.
  const requestId = useRef(0);

  const run = useCallback(
    async (
      nextFilter: IssueFilter,
      nextSort: SavedViewSortDto,
      page: { cursor?: string; pageSize: number },
    ) => {
      const id = ++requestId.current;
      setLoading(true);
      try {
        const data = await apiRequest<IssueQueryResultDto>(
          `/api/issues?${buildQuery(nextFilter, nextSort, page).toString()}`,
        );
        if (id !== requestId.current) return;
        setResult(data);
        setItems(data.items);
        // A new question means a new list; a carried selection would tick
        // rows that are no longer on screen.
        setSelected(new Set());
      } catch (error) {
        if (id !== requestId.current) return;
        toast.error(error instanceof Error ? error.message : "Couldn't load issues.");
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [],
  );

  const activeViewId = activeView?.id ?? null;

  // The query this page last wrote to the address bar. A server render for
  // that same query is a refresh (after saving a view) and keeps the state; a
  // render for any other query is a link followed while the page was open:
  // the sidebar's Issues, ⌘K's "Search issues", a person's issues. Those
  // start the question over, as a fresh visit to that link would (I-16).
  const lastWritten = useRef(linkKey);
  // A refresh this page asked for (a view saved or deleted) may render the
  // address as it was a moment before; its answer is not a new link.
  const refreshingViews = useRef(false);
  const refreshViews = useCallback(() => {
    refreshingViews.current = true;
    router.refresh();
  }, [router]);
  useEffect(() => {
    if (linkKey === lastWritten.current || refreshingViews.current) return;
    lastWritten.current = linkKey;
    setActiveSnapshot(initialView);
    setFilter(initialFilter);
    setSort(initialSort);
    setPageSize(initialPageSize);
    setDropped(droppedParams);
    setCursors([]);
    // Only a new link resets; the other props arrive with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkKey]);
  // Every server render brings a fresh list of views: the refresh has landed.
  useEffect(() => {
    refreshingViews.current = false;
  }, [views]);

  // Re-query whenever the question or the page changes, and keep the URL in
  // step. `replaceState`, not a push: typing should not add history entries.
  useEffect(() => {
    void run(filter, sort, { cursor: cursors.at(-1), pageSize });
    const url = shareableUrl(filter, sort, pageSize, activeViewId);
    lastWritten.current = normalizeLinkQuery(url.split("?")[1] ?? "");
    window.history.replaceState(null, "", url);
  }, [filter, sort, pageSize, cursors, run, activeViewId]);

  /** Any change to the question returns to page one. */
  const resetPage = useCallback(() => {
    setCursors((prev) => (prev.length === 0 ? prev : []));
  }, []);

  const applyFilter = useCallback(
    (next: IssueFilter) => {
      setFilter(next);
      resetPage();
    },
    [resetPage],
  );

  const applySort = useCallback(
    (next: SavedViewSortDto) => {
      setSort(next);
      resetPage();
    },
    [resetPage],
  );

  const goToTop = useCallback(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, []);

  const toggleRow = useCallback(
    (id: string, shiftKey: boolean) => {
      setSelected((prev) => {
        const next = new Set(prev);
        const anchor = lastClicked.current;
        if (shiftKey && anchor && anchor !== id) {
          const from = items.findIndex((i) => i.id === anchor);
          const to = items.findIndex((i) => i.id === id);
          if (from !== -1 && to !== -1) {
            const [lo, hi] = from < to ? [from, to] : [to, from];
            const turnOn = !prev.has(id);
            for (const item of items.slice(lo, hi + 1)) {
              if (turnOn) next.add(item.id);
              else next.delete(item.id);
            }
            return next;
          }
        }
        if (!next.delete(id)) next.add(id);
        return next;
      });
      lastClicked.current = id;
    },
    [items],
  );

  const allOnPageSelected = items.length > 0 && items.every((i) => selected.has(i.id));

  /**
   * Statuses for a bulk status change — only when the selection sits in ONE
   * project, because statuses are per project (30_workflow BR-1).
   */
  const selectedProjectId = useMemo(() => {
    const ids = new Set(items.filter((i) => selected.has(i.id)).map((i) => i.projectId));
    return ids.size === 1 ? [...ids][0]! : null;
  }, [items, selected]);

  const [bulkStatuses, setBulkStatuses] = useState<WorkflowStatusDto[]>([]);
  const [bulkMembers, setBulkMembers] = useState<{ userId: string; name: string }[]>([]);
  useEffect(() => {
    if (!selectedProjectId) {
      setBulkStatuses([]);
      setBulkMembers([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const [res, members] = await Promise.all([
          apiRequest<{ statuses: WorkflowStatusDto[] }>(
            `/api/projects/${selectedProjectId}/statuses`,
          ),
          // The project's people for the assignee list; without them the bar
          // still offers me and nobody.
          apiRequest<ProjectMemberDto[]>(`/api/projects/${selectedProjectId}/members`).catch(
            () => [] as ProjectMemberDto[],
          ),
        ]);
        if (!cancelled) {
          setBulkStatuses(res.statuses);
          setBulkMembers(
            members
              .map((m) => ({ userId: m.userId, name: m.name }))
              .sort((a, b) => a.name.localeCompare(b.name)),
          );
        }
      } catch {
        if (!cancelled) {
          setBulkStatuses([]);
          setBulkMembers([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedProjectId]);

  async function applyBulk(changes: BulkEditChanges) {
    setApplying(true);
    try {
      const res = await apiRequest<BulkEditResultDto>("/api/issues/bulk", {
        method: "POST",
        body: { issueIds: [...selected], changes },
      });
      const parts = [`${res.updated} updated`];
      if (res.skipped > 0) parts.push(`${res.skipped} unchanged`);
      if (res.failed > 0) parts.push(`${res.failed} couldn't be changed`);
      if (res.failed > 0) {
        // Naming the first few failures stops someone repeating them.
        const reasons = res.results
          .filter((r) => r.outcome === "failed")
          .slice(0, 3)
          .map((r) => `${r.key ?? "?"}: ${r.message ?? r.reason}`)
          .join("\n");
        toast.warning(parts.join(" · "), { description: reasons, duration: 10000 });
      } else {
        toast.success(parts.join(" · "));
      }
      if (res.notificationsSuppressed) {
        toast.info("Some assignment notifications were skipped to avoid flooding inboxes.");
      }
      setSelected(new Set());
      // Re-read the same page: a bulk edit should leave you on the rows you edited.
      await run(filter, sort, { cursor: cursors.at(-1), pageSize });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't apply the changes.");
    } finally {
      setApplying(false);
    }
  }

  function selectView(view: SavedViewDto | null) {
    setActiveSnapshot(view);
    setDropped([]);
    applyFilter(view?.filter ?? {});
    applySort(view?.sort ?? DEFAULT_SORT);
    goToTop();
  }

  async function saveInPlace() {
    if (!activeView) return;
    setBusy("save");
    try {
      const view = await apiRequest<SavedViewDto>(`/api/saved-views/${activeView.id}`, {
        method: "PATCH",
        body: { filter, sort },
      });
      setActiveSnapshot(view);
      toast.success(`Saved "${view.name}".`);
      refreshViews();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save the view.");
    } finally {
      setBusy(null);
    }
  }

  async function deleteView(view: SavedViewDto) {
    setBusy("delete");
    try {
      await apiRequest(`/api/saved-views/${view.id}`, { method: "DELETE" });
      if (activeView?.id === view.id) selectView(null);
      setDeleting(null);
      toast.success(`Deleted "${view.name}".`);
      refreshViews();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't delete the view.");
    } finally {
      setBusy(null);
    }
  }

  const dirty = activeView
    ? !sameFilter(activeView.filter, filter) || activeView.sort !== sort
    : buildQuery(filter, sort).toString().length > 0;
  const narrowed = issueFilterToQuery(filter).toString().length > 0;

  const summary = useMemo(
    () => [
      ...filterChips(filter, people, currentUserId, filterNames).map((c) => c.label),
      `Project: ${projectText(filter, projects)}`,
      ...(filter.search ? [`Search: “${filter.search}”`] : []),
      `Sort: ${SORT_TEXT[sort]}`,
    ],
    [filter, people, currentUserId, projects, sort],
  );

  const from = cursors.length * pageSize + 1;
  const to = cursors.length * pageSize + items.length;

  return (
    <AppFrame>
      <div className="flex min-h-0 flex-1">
      <ViewPanel
        views={views}
        activeViewId={activeViewId}
        currentUserId={currentUserId}
        counts={counts}
        onSelect={selectView}
        onNew={() => setDialog({ kind: "create" })}
        onViewAll={() => setAllViewsOpen(true)}
      />

      <div ref={scroller} className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-surface p-4 md:p-6">
        <div className="mb-3 xl:hidden">
          <ViewSwitcher
            views={views}
            activeView={activeView}
            onSelect={selectView}
            onClear={() => selectView(null)}
            onDelete={(view) => setDeleting(view)}
          />
        </div>

        <WorkspaceHeader
          view={activeView}
          dirty={dirty}
          saving={busy === "save"}
          onDiscard={() => activeView && selectView(activeView)}
          onSave={() => void saveInPlace()}
          onSaveAsNew={() => setDialog({ kind: "create" })}
          onEditFilters={() => setMoreOpen(true)}
          onEditView={() => activeView && setDialog({ kind: "edit", view: activeView })}
          onDelete={() => activeView && setDeleting(activeView)}
        />

        {activeView?.filterCorrupt && !dirty && (
          <Notice
            title="This view's saved filter could not be read."
            action={
              activeView.canEdit ? (
                <button
                  type="button"
                  onClick={() => setMoreOpen(true)}
                  className="shrink-0 text-[13px] font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  Fix filters
                </button>
              ) : undefined
            }
          >
            It was saved in a format this version no longer accepts, so its filters were cleared.
            {activeView.canEdit ? " Fix the filters and save the view again." : " Ask its owner to fix it."}
          </Notice>
        )}

        {dropped.length > 0 && (
          <Notice
            title="Part of this link wasn't understood and was left out:"
            action={
              <button
                type="button"
                onClick={() => setDropped([])}
                aria-label="Dismiss"
                className="shrink-0 text-[13px] font-semibold text-accent hover:underline"
              >
                OK
              </button>
            }
          >
            {dropped.join(", ")}.
          </Notice>
        )}

        <WorkspaceFilterRow
          names={filterNames}
          filter={filter}
          sort={sort}
          projects={projects}
          people={people}
          currentUserId={currentUserId}
          onChange={applyFilter}
          onSort={applySort}
          moreOpen={moreOpen}
          onMoreOpenChange={setMoreOpen}
          moreFilters={<MoreFiltersPanel filter={filter} fields={filterableFields} onChange={applyFilter} />}
        />

        <CountLine
          total={result?.totalCount ?? null}
          capped={result?.totalCountCapped ?? false}
          projects={result?.projectsMatched ?? 0}
          loading={loading}
        />

        <div className="shrink-0 overflow-hidden rounded-[14px] border border-border bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.02)]">
          <IssueTable
            rows={items}
            loading={loading}
            selected={selected}
            onToggle={toggleRow}
            onToggleAll={() =>
              setSelected(allOnPageSelected ? new Set() : new Set(items.map((i) => i.id)))
            }
            empty={
              <EmptyResult
                search={filter.search}
                narrowed={narrowed}
                noProjects={result?.projectsInScope === 0}
                onClearSearch={() => {
                  const next = { ...filter };
                  delete next.search;
                  applyFilter(next);
                }}
                onClearAll={() => applyFilter({})}
              />
            }
          />
          {result && items.length > 0 && (
            <TableFooter
              from={from}
              to={to}
              total={result.totalCount}
              capped={result.totalCountCapped}
              pageSize={pageSize}
              hasPrev={cursors.length > 0}
              hasNext={result.nextCursor != null}
              busy={loading}
              onPrev={() => {
                setCursors((prev) => prev.slice(0, -1));
                goToTop();
              }}
              onNext={() => {
                const cursor = result.nextCursor;
                if (!cursor) return;
                setCursors((prev) => [...prev, cursor]);
                goToTop();
              }}
              onPageSize={(size) => {
                setPageSize(size);
                resetPage();
                goToTop();
              }}
            />
          )}
        </div>

        {selected.size > 0 && (
          <div className="sticky bottom-0 z-10 mt-4 rounded-xl border border-border bg-surface px-4 py-2 shadow-pop">
            <BulkActionBar
              count={selected.size}
              currentUserId={currentUserId}
              statuses={bulkStatuses}
              members={bulkMembers}
              applying={applying}
              onApply={applyBulk}
              onClear={() => setSelected(new Set())}
            />
          </div>
        )}
      </div>
      </div>

      <SaveViewDialog
        mode={dialog}
        onClose={() => setDialog(null)}
        filter={filter}
        sort={sort}
        summary={summary}
        onSaved={(view) => {
          setActiveSnapshot(view);
          refreshViews();
        }}
      />

      <AllViewsDialog
        open={allViewsOpen}
        onOpenChange={setAllViewsOpen}
        views={views}
        currentUserId={currentUserId}
        activeViewId={activeViewId}
        onSelect={selectView}
        onDelete={(view) => setDeleting(view)}
      />

      <DeleteViewDialog
        view={deleting}
        busy={busy === "delete"}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && void deleteView(deleting)}
      />
    </AppFrame>
  );
}
