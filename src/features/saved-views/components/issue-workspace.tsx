"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ListFilter, Save, TriangleAlert } from "lucide-react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { Button } from "@/shared/components/ui/button";
import { EmptyState } from "@/shared/components/ui/empty-state";
import {
  AppFrame,
  Toolbar,
  Workspace,
  WorkspaceHeader,
} from "@/shared/components/layout/app-frame";
import { DataTable } from "@/shared/components/data/data-table";
import { Pagination } from "@/shared/components/data/pagination";
import { PAGE_SIZE_OPTIONS } from "@/shared/lib/pagination";
import { issueColumns, SORT_BY_COLUMN } from "@/features/saved-views/components/issue-columns";
import { ViewSwitcher } from "@/features/saved-views/components/view-switcher";
import { issueFilterToQuery } from "@/features/issues/lib/issue-filter-query";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { BulkActionBar } from "@/features/bulk-edit/components/bulk-action-bar";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";
import type { BulkEditChanges } from "@/features/bulk-edit/validation/bulk-edit.schemas";
import type { BulkEditResultDto } from "@/features/bulk-edit/types/bulk-edit.types";
import { CustomFieldFilters } from "@/features/custom-fields/components/custom-field-filters";
import type { CustomFieldDefinitionDto } from "@/features/custom-fields/types/custom-field.types";
import {
  IssueFilterBar,
  type ProjectOption,
} from "@/features/saved-views/components/issue-filter-bar";
import { SaveViewDialog } from "@/features/saved-views/components/save-view-dialog";
import {
  DEFAULT_PAGE_SIZE,
  DEFAULT_SORT,
  type CrossProjectIssueDto,
  type IssueQueryResultDto,
  type SavedViewDto,
  type SavedViewSortDto,
} from "@/features/saved-views/types/saved-view.types";

// The cross-project issue list and its saved views (22_saved_views.md §5).
//
// The filter is mirrored into the URL on every change, so any state is
// shareable as a link without saving anything. Saving is for the queries worth
// naming — which is the distinction Jira blurs by making every filter a stored
// object.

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
 * The URL for the current question — filter, sort and page size, but NOT the
 * page position.
 *
 * `/api/issues` paginates by cursor, and a cursor is an opaque row id, not an
 * ordinal: `?page=3` cannot be resolved without walking pages 1 and 2 first.
 * Putting a cursor in the URL would make a shared link show the right rows and
 * an unusable Previous button. So a link reopens the same filtered, sorted list
 * at its first page, and the page position stays in memory. Offset addressing
 * would fix this; see 06_Issues_Gate_Report.md §3.
 */
function shareableUrl(filter: IssueFilter, sort: SavedViewSortDto, pageSize: number) {
  const q = buildQuery(filter, sort, { pageSize }).toString();
  return q ? `/issues?${q}` : "/issues";
}

/** Same filter, ignoring key order — decides whether "Save" is offered. */
function sameFilter(a: IssueFilter, b: IssueFilter): boolean {
  return issueFilterToQuery(a).toString() === issueFilterToQuery(b).toString();
}

export function IssueWorkspace({
  projects,
  currentUserId,
  initialViews,
  filterableFields,
  initialFilter,
  initialSort = DEFAULT_SORT,
  initialPageSize = DEFAULT_PAGE_SIZE,
}: {
  projects: ProjectOption[];
  currentUserId: string;
  initialViews: SavedViewDto[];
  /** Fields at least one project enables — the ones worth offering (ADR-0043). */
  filterableFields: CustomFieldDefinitionDto[];
  /** Parsed from the URL server-side, so a shared link opens filtered. */
  initialFilter: IssueFilter;
  /**
   * `?sort=` from the URL.
   *
   * It was written to the URL and never read back: `buildQuery` put `sort=` in
   * the address bar, the component initialised to DEFAULT_SORT regardless, and
   * the first `replaceState` then deleted it. So a link to a sorted list
   * reopened unsorted, and the URL you copied stopped being the list you were
   * looking at. Found by a Home "View all" that asked for due-date order.
   */
  initialSort?: SavedViewSortDto;
  /** `?take=` from the URL, so a shared link keeps the sender's page size. */
  initialPageSize?: number;
}) {
  const [views, setViews] = useState(initialViews);
  const [activeView, setActiveView] = useState<SavedViewDto | null>(null);
  const [filter, setFilter] = useState<IssueFilter>(initialFilter);
  const [sort, setSort] = useState<SavedViewSortDto>(initialSort);

  const [result, setResult] = useState<IssueQueryResultDto | null>(null);
  const [items, setItems] = useState<CrossProjectIssueDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [saveOpen, setSaveOpen] = useState(false);
  const [pageSize, setPageSize] = useState<number>(initialPageSize);
  /**
   * The cursor that opened each page after the first — so `cursors.length + 1`
   * is the page number and `cursors.at(-1)` is what the current page was
   * fetched with.
   *
   * A stack rather than an offset because the API is keyset-paginated: going
   * back means re-using the cursor you arrived with, not subtracting 50 from
   * something. It costs one array of strings and no extra requests, and it is
   * the standard way to give a cursor API a Previous button without loading
   * rows the user cannot see.
   */
  const [cursors, setCursors] = useState<string[]>([]);
  const scroller = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [applying, setApplying] = useState(false);
  // Anchor for shift-click range selection — the behaviour every list of
  // checkboxes is expected to have and nobody mentions until it is missing.
  const lastClicked = useRef<string | null>(null);

  // Guards against a slow first request landing after a faster later one and
  // overwriting it — the classic filter-as-you-type race.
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
      // A new question means a new list; carrying the selection would leave
      // ids checked that are no longer on screen.
      setSelected(new Set());
    } catch (error) {
      if (id !== requestId.current) return;
      toast.error(error instanceof Error ? error.message : "Couldn't load issues.");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  // Re-query whenever the question or the page changes, and keep the URL in
  // step so the current list is always copy-pasteable. `replaceState` rather
  // than a router push: typing in the search box should not add a history entry
  // per keystroke.
  useEffect(() => {
    void run(filter, sort, { cursor: cursors.at(-1), pageSize });
    window.history.replaceState(null, "", shareableUrl(filter, sort, pageSize));
  }, [filter, sort, pageSize, cursors, run]);

  /**
   * Any change to the QUESTION returns to page one.
   *
   * Staying on page 4 of a filter you just replaced shows rows 151–200 of a
   * different result set, which is the classic table bug. The functional
   * update keeps the existing empty array when there is nothing to reset, so a
   * keystroke in the search box does not re-fire the effect twice with a new
   * `[]` identity.
   */
  const resetPage = useCallback(() => {
    setCursors((prev) => (prev.length === 0 ? prev : []));
  }, []);

  /**
   * The only two ways the question changes.
   *
   * Wrappers rather than a `resetPage()` remembered at each of the six call
   * sites — the seventh is the one that ships on page 4 of the wrong result
   * set. Nothing calls `setFilter`/`setSort` directly below this line.
   */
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

  const nextPage = useCallback(() => {
    const cursor = result?.nextCursor;
    if (!cursor) return;
    setCursors((prev) => [...prev, cursor]);
    goToTop();
  }, [result, goToTop]);

  const prevPage = useCallback(() => {
    setCursors((prev) => prev.slice(0, -1));
    goToTop();
  }, [goToTop]);

  /**
   * Jump to a page the cursor stack can already reach.
   *
   * Backwards is free — the cursor that opened page 3 is still in the stack, so
   * going back is a truncation. Forwards is only ever one step, because a
   * cursor is an opaque row id and page 73's cursor is not derivable from page
   * 1's without an `OFFSET`. `reachablePage` below tells the control exactly
   * that, so it never offers a jump it cannot honour.
   */
  const goToPage = useCallback(
    (target: number) => {
      setCursors((prev) => {
        if (target <= prev.length) return prev.slice(0, target - 1);
        if (target === prev.length + 2 && result?.nextCursor) {
          return [...prev, result.nextCursor];
        }
        return prev;
      });
      goToTop();
    },
    [result, goToTop],
  );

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
            // The anchor's resulting state drives the range, matching how
            // file managers and every mail client behave.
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
   * Statuses to offer for a bulk status change — only when the selection sits
   * in ONE project.
   *
   * Statuses are per-project (30_workflow BR-1), so a status id means nothing
   * to a selection spanning two of them. Rather than offer options the server
   * would refuse per issue, the control hides — the same reasoning that already
   * keeps the assignee and sprint pickers out of a cross-project selection.
   */
  const selectedProjectId = useMemo(() => {
    const ids = new Set(
      items.filter((i) => selected.has(i.id)).map((i) => i.projectId),
    );
    return ids.size === 1 ? [...ids][0]! : null;
  }, [items, selected]);

  const [bulkStatuses, setBulkStatuses] = useState<WorkflowStatusDto[]>([]);
  useEffect(() => {
    if (!selectedProjectId) {
      setBulkStatuses([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiRequest<{ statuses: WorkflowStatusDto[] }>(
          `/api/projects/${selectedProjectId}/statuses`,
        );
        if (!cancelled) setBulkStatuses(res.statuses);
      } catch {
        // A failed lookup hides the control rather than showing a stale list.
        if (!cancelled) setBulkStatuses([]);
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
        // The failures are the point. Naming the first few (and why) is what
        // stops someone repeating the same impossible edit.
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
      // Re-read the SAME page, not page one: a bulk edit should leave you
      // looking at the rows you just edited.
      await run(filter, sort, { cursor: cursors.at(-1), pageSize });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't apply the changes.");
    } finally {
      setApplying(false);
    }
  }

  function selectView(view: SavedViewDto) {
    setActiveView(view);
    applyFilter(view.filter);
    applySort(view.sort);
  }

  function clearView() {
    setActiveView(null);
    applyFilter({});
    applySort(DEFAULT_SORT);
  }

  async function deleteView(view: SavedViewDto) {
    try {
      await apiRequest(`/api/saved-views/${view.id}`, { method: "DELETE" });
      setViews((prev) => prev.filter((v) => v.id !== view.id));
      if (activeView?.id === view.id) clearView();
      toast.success(`Deleted "${view.name}".`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't delete the view.");
    }
  }

  // Offered when the filter has drifted from the loaded view, or when nothing
  // is loaded and the filter actually says something.
  const dirty = activeView
    ? !sameFilter(activeView.filter, filter) || activeView.sort !== sort
    : buildQuery(filter, sort).toString().length > 0;

  // Columns are memoised because `DataTable` compares them per render and a
  // fresh array every keystroke in the search box would rebuild the header.
  const columns = useMemo(() => issueColumns(), []);

  // Column sort ↔ the API's own vocabulary. The table speaks
  // (key, direction); the service speaks `UPDATED_DESC`. Translating here keeps
  // both honest and adds no new sort capability — every token below was already
  // accepted by `/api/issues`.
  const activeSortColumn =
    Object.entries(SORT_BY_COLUMN).find(
      ([, tokens]) => tokens.asc === sort || tokens.desc === sort,
    )?.[0] ?? null;
  const activeSortDirection =
    activeSortColumn && SORT_BY_COLUMN[activeSortColumn]?.desc === sort ? "desc" : "asc";

  return (
    <AppFrame>
      <WorkspaceHeader
        title="Issues"
        // The subtitle used to occupy its own line under a 26px title, costing
        // ~92px of vertical chrome. It is not deleted — it is one hover away.
        description="Every project you can see, in one list."
        actions={
          dirty && (
            <Button size="sm" onClick={() => setSaveOpen(true)}>
              <Save className="size-3.5" />
              Save view
            </Button>
          )
        }
      />

      {/* The toolbar's trailing slot says SCOPE, not size. "1–50" moved to the
          pagination bar where it belongs; what stays here is how wide the
          question is, because "no results" means something different when the
          answer is "across zero projects" (BR-3). */}
      <Toolbar
        trailing={
          result && (
            <span className="whitespace-nowrap text-meta text-muted-foreground">
              {result.projectsInScope} {result.projectsInScope === 1 ? "project" : "projects"}
            </span>
          )
        }
      >
        {/* Saved views move from a 15rem left rail into the toolbar. Same
            feature, same handlers — but the rail was a second sidebar beside
            the global one, and on a 1920px screen it cost 240px to show a list
            that is usually three items long. */}
        <ViewSwitcher
          views={views}
          activeView={activeView}
          onSelect={selectView}
          onClear={clearView}
          onDelete={deleteView}
        />
        {/* Custom-field predicates render INSIDE the filter panel rather than
            beside it. Each predicate is a three-part control (field · operator
            · value) and a toolbar cannot hold even one of them next to the
            standard facets. */}
        <IssueFilterBar
          layout="row"
          filter={filter}
          projects={projects}
          currentUserId={currentUserId}
          onChange={applyFilter}
        >
          {/* `false`, not an element that renders null: the panel draws a
              divider above its extra controls and would otherwise draw one
              above nothing in an org with no filterable fields. */}
          {filterableFields.length > 0 && (
            <CustomFieldFilters
              fields={filterableFields}
              predicates={filter.customFields ?? []}
              onChange={(customFields) =>
                applyFilter({
                  ...filter,
                  customFields: customFields.length ? customFields : undefined,
                })
              }
            />
          )}
        </IssueFilterBar>
      </Toolbar>

      {activeView?.filterCorrupt && (
        <div className="flex shrink-0 items-start gap-2 border-b border-warning/30 bg-warning/[0.07] px-4 py-2">
          <TriangleAlert className="mt-px size-3.5 shrink-0 text-warning" aria-hidden />
          <p className="text-body text-foreground">
            <span className="font-medium">This view&apos;s saved filter couldn&apos;t be read</span>
            , so it is showing everything. Set the filter you want and save the view again
            to repair it.
          </p>
        </div>
      )}

      {/* Shown only while something is ticked. A permanent "Select all 50 on
          this page" strip cost 32px of every screen to state a fact the header
          checkbox already offers — and the scope caveat only matters once a
          selection exists (ADR-0041 §3). */}
      {selected.size > 0 && (
        <div className="flex h-8 shrink-0 items-center gap-2 border-b border-border-subtle bg-accent/[0.06] px-4 text-meta text-foreground">
          <span className="font-medium">{selected.size} selected</span>
          <span className="text-muted-foreground">
            on this page ({items.length} loaded)
          </span>
        </div>
      )}

      <Workspace ref={scroller}>
        <DataTable
          rows={items}
          columns={columns}
          rowKey={(row) => row.id}
          loading={loading}
          selection={{
            selected: selected as Set<string>,
            // Shift-click range selection is preserved: the table hands back
            // the id, the workspace's own `toggleRow` still owns the anchor.
            onToggle: (id) => toggleRow(id, false),
            onToggleAll: () =>
              setSelected(allOnPageSelected ? new Set() : new Set(items.map((i) => i.id))),
            label: "Select all issues on this page",
            // The KEY, not the row id — what the old row announced, and what a
            // person would say out loud.
            rowLabel: (row) => row.key,
          }}
          sort={{
            key: activeSortColumn,
            direction: activeSortDirection,
            onChange: (key, direction) => {
              const tokens = SORT_BY_COLUMN[key];
              if (tokens) applySort(direction === "asc" ? tokens.asc : tokens.desc);
            },
          }}
          empty={
            <EmptyState
              icon={<ListFilter />}
              title={
                result?.projectsInScope === 0
                  ? "No projects in scope"
                  : "Nothing matches this filter"
              }
              // BR-3: "zero results" and "you are in none of these projects"
              // are different answers, and conflating them makes a shared view
              // look broken to the person who cannot see its projects.
              description={
                result?.projectsInScope === 0
                  ? "You're not a member of any project this view covers. Ask a project lead to add you."
                  : "Try widening the filter, or clear it to see everything."
              }
            />
          }
        />

      </Workspace>

      {/* Pagination, not "Load more". An operational list is not a feed: the
          questions are "where am I", "how many are there" and "take me back",
          and an append-only button answers none of them. Pinned below the
          scroller so it does not move as you page. */}
      <Pagination
        page={cursors.length + 1}
        pageSize={pageSize}
        count={items.length}
        // The denominator, from a bounded server-side count over the SAME
        // filter the list query uses (ADR-0040 §6). `totalCountCapped` turns
        // "of 10,000" into "of 10,000+" and withdraws the page numbers, because
        // a page count derived from a floor would name a last page that is not
        // the last page.
        total={result?.totalCount ?? null}
        totalCapped={result?.totalCountCapped ?? false}
        hasPrev={cursors.length > 0}
        hasNext={result?.nextCursor != null}
        onPrev={prevPage}
        onNext={nextPage}
        onPage={goToPage}
        // Every page already visited, plus the next one. Keyset retrieval
        // cannot seek further without an OFFSET, and pretending otherwise
        // would put a dead button on screen.
        reachablePage={cursors.length + (result?.nextCursor != null ? 2 : 1)}
        onPageSize={(size) => {
          setPageSize(size);
          resetPage();
          goToTop();
        }}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        busy={loading}
      />

      {selected.size > 0 && (
        <div className="shrink-0 border-t border-border px-4 py-2">
          <BulkActionBar
            count={selected.size}
            currentUserId={currentUserId}
            statuses={bulkStatuses}
            applying={applying}
            onApply={applyBulk}
            onClear={() => setSelected(new Set())}
          />
        </div>
      )}

      <SaveViewDialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        filter={filter}
        sort={sort}
        existing={activeView}
        onSaved={(view, replaced) => {
          setViews((prev) =>
            replaced ? prev.map((v) => (v.id === view.id ? view : v)) : [...prev, view],
          );
          setActiveView(view);
        }}
      />
    </AppFrame>
  );
}
