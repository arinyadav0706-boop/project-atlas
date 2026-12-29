"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { useEpicSearch } from "@/features/issues/hooks/use-epic-search";
import { epicListIsCurrent } from "@/features/issues/lib/epic-search";
import { TypeToFindMore } from "./epic-menu-items";
import type { EpicSummaryDto } from "@/features/issues/types/issue.types";

// Searchable Epic combobox (ADR-0026). Hand-rolled (no combobox lib, consistent
// with the ⌘K palette): a trigger + a filterable panel with a "No epic" option,
// keyboard navigation (↑/↓/Enter/Escape), and an empty state. Reads the first
// page of the project's epics, naming the chosen one, and searches the server
// past it (PERF-30).
export function EpicSelect({
  projectId,
  value,
  onChange,
  disabled,
  excludeId,
}: {
  projectId: string;
  value: string | null;
  onChange: (epicId: string | null) => void;
  disabled?: boolean;
  // Prevent choosing a specific epic as its own parent (the epic being edited).
  excludeId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [picked, setPicked] = useState<EpicSummaryDto | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Read on open, or at once when there is an epic to name on the trigger.
  const search = useEpicSearch(projectId, query, {
    enabled: open || value !== null,
    selectedIds: [value],
  });
  const loading = search.status === "loading" && search.epics.length === 0;
  const current = epicListIsCurrent(search, query);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // Closing forgets the search, during render rather than in an effect, so
  // nothing is committed with the old query once closed (UPG-1).
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) {
      setQuery("");
      setActive(0);
    }
  }

  useEffect(() => {
    if (open) requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  // What it picked itself, else the first page (which names the value).
  const selected =
    value === null
      ? null
      : picked?.id === value
        ? picked
        : (search.firstPage.find((e) => e.id === value) ?? null);

  const filtered = useMemo(
    () => search.epics.filter((e) => e.id !== excludeId),
    [search.epics, excludeId],
  );

  // Flat option list: index 0 is always "No epic", then the filtered epics.
  const options = [null, ...filtered];

  function choose(index: number) {
    const opt = options[index];
    if (opt) setPicked(opt);
    onChange(opt ? opt.id : null);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, options.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      // Only an answer to these words may be picked from.
      if (current) choose(active);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-sm",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50",
        )}
      >
        <span className={cn("truncate", !selected && "text-muted-foreground")}>
          {selected ? (
            <>
              <span className="font-mono text-xs text-muted-foreground">{selected.key}</span>{" "}
              {selected.title}
            </>
          ) : (
            "No epic"
          )}
        </span>
        <span className="flex items-center gap-1">
          {selected && !disabled && (
            <X
              className="h-3.5 w-3.5 text-muted-foreground hover:text-foreground"
              onClick={(e) => {
                e.stopPropagation();
                onChange(null);
              }}
            />
          )}
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </span>
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-md border border-border bg-background shadow-lg">
          <div className="flex items-center gap-2 border-b border-border px-2.5">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              placeholder="Search epics…"
              aria-label="Search epics"
              className="h-9 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <ul
            className={cn("max-h-56 overflow-y-auto py-1", query.trim() && !current && "opacity-60")}
            aria-busy={(query.trim() !== "" && !current) || undefined}
          >
            {options.map((opt, i) => (
              <li key={opt?.id ?? "__none__"}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(i)}
                  className={cn(
                    "flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm",
                    active === i ? "bg-muted" : "hover:bg-muted/50",
                  )}
                >
                  {opt ? (
                    <>
                      <span className="font-mono text-xs text-muted-foreground">{opt.key}</span>
                      <span className="min-w-0 flex-1 truncate">{opt.title}</span>
                    </>
                  ) : (
                    <span className="text-muted-foreground">No epic</span>
                  )}
                  {(opt ? opt.id === value : value === null) && (
                    <span className="text-xs text-accent">✓</span>
                  )}
                </button>
              </li>
            ))}
            {search.status === "ready" && filtered.length === 0 && search.settledQuery && (
              <li className="px-3 py-2 text-center text-xs text-muted-foreground">
                No epics match “{search.settledQuery}”.
              </li>
            )}
            {search.status === "ready" && filtered.length === 0 && !search.settledQuery && (
              <li className="px-3 py-2 text-center text-xs text-muted-foreground">
                No epics in this project yet.
              </li>
            )}
            {search.status === "error" && (
              <li className="px-3 py-2 text-center text-xs text-muted-foreground">
                Couldn&apos;t load epics.{" "}
                <button type="button" onClick={search.retry} className="underline">
                  Try again
                </button>
              </li>
            )}
            {loading && (
              <li className="px-3 py-2 text-center text-xs text-muted-foreground">Loading…</li>
            )}
            {search.hasMore && (
              <li>
                <TypeToFindMore className="px-3 text-center text-xs" />
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
