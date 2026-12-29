"use client";

import { useCallback, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { PAGE_SIZE_OPTIONS } from "@/shared/lib/pagination";
import { cn } from "@/shared/lib/utils";
import { VIEW_ICON, viewIcon } from "@/features/saved-views/lib/view-icon";
import { apiRequest } from "@/shared/lib/api-client";
import { matchByName, searchIsCurrent, searchParams, type SearchPage } from "@/shared/lib/paged-search";
import { usePagedSearch } from "@/shared/hooks/use-paged-search";
import {
  MAX_VIEW_NAME_LENGTH,
  SAVED_VIEW_PAGE_SIZE,
  type FilterNamesDto,
  type SavedViewDto,
  type SavedViewListDto,
} from "@/features/saved-views/types/saved-view.types";

/** `/api/saved-views?…` for the View all dialog (BR-16a). */
export function savedViewsUrl(params: { q?: string; take?: number } = {}): string {
  return `/api/saved-views${searchParams(params, SAVED_VIEW_PAGE_SIZE)}`;
}

// The smaller pieces of Stitch 13: the header, the table footer, the 13c
// empty result and warnings, and the two dialogs a view needs.

const NUMBER = new Intl.NumberFormat("en-US");

const GHOST_PILL =
  "inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";

const OUTLINE_PILL =
  "inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-[13px] font-medium text-foreground shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50";

export function WorkspaceHeader({
  view,
  dirty,
  saving,
  onDiscard,
  onSave,
  onSaveAsNew,
  onEditFilters,
  onEditView,
  onDelete,
}: {
  view: SavedViewDto | null;
  dirty: boolean;
  saving: boolean;
  onDiscard: () => void;
  onSave: () => void;
  onSaveAsNew: () => void;
  onEditFilters: () => void;
  onEditView: () => void;
  onDelete: () => void;
}) {
  const broken = Boolean(view?.filterCorrupt) && !dirty;
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <h1 className="truncate text-[22px] font-semibold leading-7 text-foreground">
          {view?.name ?? "All issues"}
        </h1>
        {view && (
          <span className="inline-flex h-6 items-center gap-1 rounded-full bg-muted px-2.5 text-xs font-medium text-muted-foreground">
            <MaterialSymbol name={view.visibility === "SHARED" ? ms.group : ms.lock} size={14} />
            {view.visibility === "SHARED" ? "Shared" : "Private"}
          </span>
        )}
        {view && view.visibility === "SHARED" && !view.canEdit && (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <UserAvatar name={view.owner.name} src={view.owner.avatarUrl} className="size-4 text-[8px]" />
            by {view.owner.name}
          </span>
        )}
        {dirty && (
          <span className="inline-flex h-6 items-center rounded-full bg-warning-tint px-2.5 text-xs font-medium text-warning-ink">
            Unsaved changes
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        {dirty && view && (
          <button type="button" onClick={onDiscard} disabled={saving} className={GHOST_PILL}>
            Discard
          </button>
        )}
        {broken && view?.canEdit && (
          <button type="button" onClick={onEditFilters} className={OUTLINE_PILL}>
            <MaterialSymbol name={ms.tune} size={16} className="text-muted-foreground" />
            Edit filters
          </button>
        )}
        {dirty && (
          <button type="button" onClick={onSaveAsNew} disabled={saving} className={OUTLINE_PILL}>
            {view ? "Save as new" : "Save view"}
          </button>
        )}
        {dirty && view?.canEdit && (
          <Button
            variant="gradient"
            className="h-9 rounded-full bg-action-stitch-diagonal px-5 font-semibold shadow-[0_1px_3px_rgba(37,105,201,0.25)]"
            loading={saving}
            onClick={onSave}
          >
            Save
          </Button>
        )}
        {/* Stitch 13 swaps the ⋯ for Save while there are changes to save. */}
        {view?.canEdit && !dirty && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="View options"
                className="flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <MaterialSymbol name={ms.more_horiz} size={20} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onEditView}>Rename or share…</DropdownMenuItem>
              <DropdownMenuItem onSelect={onDelete} className="text-danger-ink focus:text-danger-ink">
                Delete view…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
}

/** "5 projects", or "up to 40 projects" when only the scope is known (PERF-28). */
export function projectsLabel(projects: number | null, projectsInScope: number): string {
  const n = projects ?? projectsInScope;
  return `${projects === null ? "up to " : ""}${NUMBER.format(n)} ${n === 1 ? "project" : "projects"}`;
}

/** "312 issues · 5 projects" (ADR-0069 §7). */
export function CountLine({
  total,
  capped,
  projects,
  projectsInScope,
  loading,
}: {
  total: number | null;
  capped: boolean;
  /** `null` past the count cap: not counted, so bounded by the scope (PERF-28). */
  projects: number | null;
  projectsInScope: number;
  loading: boolean;
}) {
  if (total === null) {
    return <div className="mx-0.5 mb-3.5 mt-2.5 h-[18px] text-xs leading-[18px] text-muted-foreground">{loading ? "Loading…" : ""}</div>;
  }
  const count = `${NUMBER.format(total)}${capped ? "+" : ""} ${total === 1 && !capped ? "issue" : "issues"}`;
  return (
    <div className="mx-0.5 mb-3.5 mt-2.5 text-xs leading-[18px] tabular-nums text-muted-foreground" aria-live="polite">
      {count}
      {total > 0 && ` · ${projectsLabel(projects, projectsInScope)}`}
    </div>
  );
}

export function TableFooter({
  from,
  to,
  total,
  capped,
  pageSize,
  hasPrev,
  hasNext,
  busy,
  onPrev,
  onNext,
  onPageSize,
}: {
  from: number;
  to: number;
  total: number;
  capped: boolean;
  pageSize: number;
  hasPrev: boolean;
  hasNext: boolean;
  busy: boolean;
  onPrev: () => void;
  onNext: () => void;
  onPageSize: (size: number) => void;
}) {
  const nav =
    "h-[30px] rounded-md border border-border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-[#C6D1D7] dark:disabled:text-outline-variant";
  return (
    <nav
      aria-label="Pagination"
      className="flex h-12 items-center justify-between border-t border-border bg-surface px-5 text-xs text-muted-foreground"
    >
      <div className="tabular-nums">
        Showing {NUMBER.format(from)}–{NUMBER.format(to)} of {NUMBER.format(total)}
        {capped ? "+" : ""}
      </div>
      <div className="flex items-center gap-4">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Rows per page"
              className="flex items-center gap-1 rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <span>Rows: {pageSize} / page</span>
              <MaterialSymbol name={ms.arrow_drop_down} size={16} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {PAGE_SIZE_OPTIONS.map((size) => (
              <DropdownMenuItem
                key={size}
                onSelect={() => onPageSize(size)}
                className={cn(size === pageSize && "font-semibold")}
              >
                {size} per page
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="flex items-center gap-2">
          <button type="button" disabled={!hasPrev || busy} onClick={onPrev} className={cn(nav, "bg-surface text-foreground hover:bg-surface-sunken")}>
            ← Previous
          </button>
          <button type="button" disabled={!hasNext || busy} onClick={onNext} className={cn(nav, "bg-surface text-foreground hover:bg-surface-sunken")}>
            Next →
          </button>
        </div>
      </div>
    </nav>
  );
}

/** Stitch 13c's empty result, and the two other reasons a list is empty. */
export function EmptyResult({
  search,
  narrowed,
  noProjects,
  onClearSearch,
  onClearAll,
}: {
  search?: string;
  narrowed: boolean;
  noProjects: boolean;
  onClearSearch: () => void;
  onClearAll: () => void;
}) {
  const [title, body] = noProjects
    ? [
        "No projects in scope",
        "You're not a member of any project this view covers. Ask a project lead to add you.",
      ]
    : search
      ? [
          `No issues match “${search}”`,
          "Try a different word, or clear the search to see all issues you can access.",
        ]
      : narrowed
        ? ["Nothing matches these filters", "Remove a filter, or clear them all to see every issue you can access."]
        : ["No issues yet", "Issues in the projects you belong to will be listed here."];
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-4 flex size-[60px] items-center justify-center rounded-full bg-accent-tint">
        <MaterialSymbol name={ms.search} size={30} className="text-brand" />
      </div>
      <h2 className="mb-2 text-base font-semibold leading-[22px] text-foreground">{title}</h2>
      <p className="mb-6 max-w-[420px] text-[13px] leading-5 text-muted-foreground">{body}</p>
      {!noProjects && (search || narrowed) && (
        <div className="flex items-center justify-center gap-3">
          {search && (
            <button type="button" onClick={onClearSearch} className={cn(OUTLINE_PILL, "px-[18px]")}>
              Clear search
            </button>
          )}
          {narrowed && (
            <button type="button" onClick={onClearAll} className={GHOST_PILL}>
              Clear all filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Amber notice above the filters: a broken view (BR-8) or a part-read link (BR-19). */
export function Notice({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div
      role="status"
      className="mb-4 flex items-center justify-between gap-3 rounded-[10px] border border-[#FFD8A8] bg-warning-tint px-4 py-3 dark:border-[color-mix(in_srgb,hsl(var(--warning))_45%,transparent)]"
    >
      <div className="flex items-center gap-2.5">
        <MaterialSymbol name={ms.warning} size={20} className="shrink-0 text-warning-ink" />
        <div className="text-[13px] leading-[18px] text-[#7F4000] dark:text-warning-ink">
          <span className="font-semibold">{title}</span> {children}
        </div>
      </div>
      {action}
    </div>
  );
}

export function AllViewsDialog({
  open,
  onOpenChange,
  reloadKey,
  currentUserId,
  activeViewId,
  onSelect,
  onDelete,
  onNames,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Changes when the views may have: a save or a delete re-reads the list. */
  reloadKey: number;
  currentUserId: string;
  activeViewId: string | null;
  onSelect: (view: SavedViewDto) => void;
  onDelete: (view: SavedViewDto) => void;
  /** The names a page's filters need, so a view opened from here names its chips. */
  onNames: (names: FilterNamesDto) => void;
}) {
  const [query, setQuery] = useState("");
  const [total, setTotal] = useState<number | null>(null);
  const load = useCallback(
    async (params: { q?: string }): Promise<SearchPage<SavedViewDto>> => {
      const page = await apiRequest<SavedViewListDto>(savedViewsUrl({ q: params.q }));
      onNames(page.names);
      if (!params.q) setTotal(page.total);
      return { items: page.views, hasMore: page.hasMore };
    },
    [onNames],
  );
  // Read on opening, again after a save or a delete (BR-16a).
  const search = usePagedSearch<SavedViewDto>(`saved-views:${reloadKey}`, query, {
    enabled: open,
    load,
    match: matchByName,
  });
  const stale = query.trim() !== "" && !searchIsCurrent(search, query);
  const mine = search.items.filter((v) => v.owner.id === currentUserId);
  const shared = search.items.filter((v) => v.owner.id !== currentUserId);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setQuery("");
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[80vh] max-w-[480px] overflow-y-auto rounded-2xl">
        <DialogTitle>All views</DialogTitle>
        <DialogDescription>
          Every view you can open: your own, and the ones shared with everyone.
          {total !== null && ` ${NUMBER.format(total)} ${total === 1 ? "view" : "views"}.`}
        </DialogDescription>
        {search.capped && (
          <label className="relative mt-4 flex items-center">
            <MaterialSymbol name={ms.search} size={18} className="pointer-events-none absolute left-3 text-muted-foreground" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              maxLength={MAX_VIEW_NAME_LENGTH}
              placeholder="Find a view"
              aria-label="Find a view"
              className="h-9 w-full rounded-full border border-border bg-surface pl-9 pr-3 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            />
          </label>
        )}
        <div className={cn(stale && "opacity-60")} aria-busy={stale || search.status === "loading" || undefined}>
          {search.status === "loading" && search.items.length === 0 && (
            <p className="mt-4 text-[13px] text-muted-foreground">Loading views…</p>
          )}
          {search.status === "error" && (
            <p className="mt-4 text-[13px] text-muted-foreground">
              Couldn&apos;t load views.{" "}
              <button type="button" onClick={search.retry} className="font-medium text-accent hover:underline">
                Try again
              </button>
            </p>
          )}
          {search.status === "ready" && search.items.length === 0 && (
            <p className="mt-4 text-[13px] text-muted-foreground">
              {search.settledQuery ? `No views match “${search.settledQuery}”.` : "No saved views yet."}
            </p>
          )}
          {(
            [
              ["My views", mine],
              ["Shared with me", shared],
            ] as const
          ).map(([title, list]) =>
            list.length === 0 ? null : (
              <section key={title} className="mt-4">
                <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
                  {title}
                </h3>
                <ul className="flex flex-col">
                  {list.map((view) => (
                    <li key={view.id} className="group flex items-center gap-2 rounded-lg pr-1 hover:bg-surface-sunken">
                      <button
                        type="button"
                        onClick={() => {
                          onSelect(view);
                          onOpenChange(false);
                        }}
                        aria-current={view.id === activeViewId ? "true" : undefined}
                        className={cn(
                          "flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                          view.id === activeViewId ? "text-accent" : "text-foreground-soft",
                        )}
                      >
                        {view.owner.id === currentUserId ? (
                          <MaterialSymbol name={VIEW_ICON[viewIcon(view.filter, currentUserId)]} size={18} className="shrink-0 text-muted-foreground" />
                        ) : (
                          <UserAvatar name={view.owner.name} src={view.owner.avatarUrl} className="size-[18px] text-[8px]" />
                        )}
                        <span className="truncate">{view.name}</span>
                        {view.owner.id !== currentUserId && (
                          <span className="shrink-0 text-xs font-normal text-muted-foreground">by {view.owner.name}</span>
                        )}
                      </button>
                      {view.canEdit && (
                        <button
                          type="button"
                          aria-label={`Delete ${view.name}`}
                          onClick={() => onDelete(view)}
                          className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-danger-ink focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus group-hover:opacity-100"
                        >
                          <MaterialSymbol name={ms.delete} size={16} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ),
          )}
          {search.hasMore && <p className="mt-3 px-2.5 text-xs text-muted-foreground">Type to find more</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteViewDialog({
  view,
  busy,
  onCancel,
  onConfirm,
}: {
  view: SavedViewDto | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={view !== null} onOpenChange={(open) => !open && !busy && onCancel()}>
      <DialogContent className="max-w-[420px] rounded-2xl">
        <DialogTitle>Delete “{view?.name}”?</DialogTitle>
        <DialogDescription>
          {view?.visibility === "SHARED"
            ? "Everyone it is shared with loses it too. The issues are not touched."
            : "The issues are not touched; only the saved filter goes."}
        </DialogDescription>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button variant="destructive" loading={busy} onClick={onConfirm}>
            Delete view
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
