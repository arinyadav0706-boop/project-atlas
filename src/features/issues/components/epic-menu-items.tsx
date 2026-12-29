"use client";

import { useRef, useState } from "react";
import { DropdownMenuItem } from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";
import { useEpicSearch } from "@/features/issues/hooks/use-epic-search";
import { epicListIsCurrent } from "@/features/issues/lib/epic-search";
import type { EpicListDto, EpicSummaryDto } from "@/features/issues/types/issue.types";

/** Under a capped list: the rest is found by typing (PERF-30). */
export function TypeToFindMore({ className }: { className?: string }) {
  return <p className={cn("px-2 py-1.5 text-[12px] text-muted-foreground", className)}>Type to find more</p>;
}

/**
 * A project's epics as menu items, for the epic menus inside a DropdownMenu
 * (the issue page's Epic, the Epic filters). Up to a first page it is the
 * list it always was; past one, a search field appears above it and asks the
 * server (PERF-30, 04_issues BR-4c).
 */
export function EpicMenuItems({
  projectId,
  initial,
  selectedId,
  onPick,
  renderItem,
  empty,
  listClassName,
}: {
  /** Null when `initial` holds every epic: nothing is read. */
  projectId: string | null;
  /** A page the server already rendered; otherwise it is read on open. */
  initial?: EpicListDto;
  selectedId?: string | null;
  onPick: (epic: EpicSummaryDto) => void;
  renderItem: (epic: EpicSummaryDto) => React.ReactNode;
  empty: string;
  listClassName?: string;
}) {
  const [query, setQuery] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const search = useEpicSearch(projectId, query, { enabled: true, initial, selectedIds: [selectedId] });
  const current = epicListIsCurrent(search, query);
  const stale = query.trim() !== "" && !current;

  return (
    <>
      {search.capped && (
        <input
          autoFocus
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            // The menu's own keys move between items; letters belong to the field.
            if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Escape" || e.key === "Tab") return;
            e.stopPropagation();
            if (e.key !== "Enter") return;
            e.preventDefault();
            // Only an answer to these words may be picked from.
            if (!current || search.epics.length === 0) return;
            list.current?.querySelector<HTMLElement>("[role=menuitem]")?.click();
          }}
          placeholder="Find an epic"
          aria-label="Find an epic"
          className="mb-1 h-8 w-full rounded-md border border-border bg-background px-2 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
      )}
      <div ref={list} className={cn(listClassName, stale && "opacity-60")} aria-busy={stale || undefined}>
        {search.status === "loading" && search.epics.length === 0 && (
          <p className="px-2 py-1.5 text-[12px] text-muted-foreground">Loading…</p>
        )}
        {search.status === "error" && (
          <button
            type="button"
            onClick={search.retry}
            className="w-full px-2 py-1.5 text-left text-[12px] text-muted-foreground hover:text-foreground"
          >
            Couldn&apos;t load epics. Try again
          </button>
        )}
        {search.status === "ready" && search.epics.length === 0 && (
          <p className="px-2 py-1.5 text-[12px] text-muted-foreground">
            {search.settledQuery ? <>No epics match &ldquo;{search.settledQuery}&rdquo;.</> : empty}
          </p>
        )}
        {search.epics.map((e) => (
          <DropdownMenuItem key={e.id} onSelect={() => onPick(e)} className="gap-2">
            {renderItem(e)}
          </DropdownMenuItem>
        ))}
        {search.hasMore && <TypeToFindMore />}
      </div>
    </>
  );
}
