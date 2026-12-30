"use client";

import { useState } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import { searchIsCurrent } from "@/shared/lib/paged-search";
import { cn } from "@/shared/lib/utils";
import { useSavedViewSearch } from "@/features/saved-views/hooks/use-saved-view-search";
import type { SavedViewDto } from "@/features/saved-views/types/saved-view.types";

/**
 * One saved view, picked from a searched list (22_saved_views BR-16a,
 * FILT-32): the first page of the views the caller may open, the chosen one
 * named after it, the server searched once the page was cut. Dashboards'
 * "Use a saved view" field.
 */
export function SavedViewPicker({
  value,
  onChange,
  triggerClassName,
  empty,
}: {
  value: string | null;
  onChange: (viewId: string) => void;
  triggerClassName?: string;
  /** Shown instead of the field when the caller has no views at all. */
  empty: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [picked, setPicked] = useState<SavedViewDto | null>(null);
  const search = useSavedViewSearch(query, { enabled: true, selectedIds: [value] });
  const current = searchIsCurrent(search, query);
  const stale = query.trim() !== "" && !current;

  // What it picked itself, else the first page (which names the value).
  const selected =
    value === null ? null : picked?.id === value ? picked : (search.firstPage.find((v) => v.id === value) ?? null);

  if (!open && search.capped === false && search.status === "ready" && search.firstPage.length === 0) {
    return <>{empty}</>;
  }

  function choose(index: number) {
    const view = search.items[index];
    if (!view) return;
    setPicked(view);
    onChange(view.id);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, search.items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      // Only an answer to these words may be picked from (ADR-0101 §2).
      if (current) choose(active);
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Each opening starts from the whole list.
        setQuery("");
        setActive(0);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Saved view"
          aria-haspopup="listbox"
          className={cn("flex items-center justify-between gap-2 text-left", triggerClassName)}
        >
          <span className={cn("truncate", !selected && "text-muted-foreground")}>
            {selected ? selected.name : value ? "Loading…" : "Choose a view…"}
          </span>
          <MaterialSymbol name={ms.expand_more} size={18} className="shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] min-w-[280px] rounded-2xl p-2">
        <input
          autoFocus
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          maxLength={80}
          placeholder="Search views…"
          aria-label="Search views"
          className="h-9 w-full rounded-full border border-border bg-surface px-3.5 text-[13px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-focus"
        />
        <ul
          role="listbox"
          aria-label="Saved views"
          aria-busy={stale || undefined}
          className={cn("mt-1.5 max-h-64 overflow-y-auto", stale && "opacity-60")}
        >
          {search.items.map((view, i) => (
            <li
              key={view.id}
              role="option"
              aria-selected={view.id === value}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(i)}
              className={cn(
                "flex h-9 cursor-pointer items-center justify-between gap-2 rounded-xl px-3 text-[13px] text-foreground",
                active === i && "bg-muted",
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate">{view.name}</span>
                {view.visibility === "SHARED" && (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    Shared
                  </span>
                )}
              </span>
              {view.id === value && <MaterialSymbol name={ms.check} size={16} className="shrink-0 text-primary-ink" />}
            </li>
          ))}
        </ul>
        {search.status === "loading" && search.items.length === 0 && (
          <p className="px-3 py-2 text-xs text-muted-foreground">Loading…</p>
        )}
        {search.status === "error" && (
          <p className="px-3 py-2 text-xs text-muted-foreground">
            Couldn&apos;t load your views.{" "}
            <button type="button" onClick={search.retry} className="font-semibold underline">
              Try again
            </button>
          </p>
        )}
        {search.status === "ready" && search.items.length === 0 && search.settledQuery && (
          <p className="px-3 py-2 text-xs text-muted-foreground">
            No views match &ldquo;{search.settledQuery}&rdquo;.
          </p>
        )}
        {search.hasMore && <p className="px-3 py-2 text-xs text-muted-foreground">Type to find more</p>}
      </PopoverContent>
    </Popover>
  );
}
