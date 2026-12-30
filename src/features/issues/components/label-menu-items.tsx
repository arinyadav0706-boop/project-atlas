"use client";

import { useRef, useState } from "react";
import { DropdownMenuCheckboxItem } from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";
import { searchIsCurrent } from "@/shared/lib/paged-search";
import { useLabelSearch, type LabelOption } from "@/features/labels/hooks/use-label-search";
import { TypeToFindMore } from "./epic-menu-items";

/**
 * The organization's labels as checkbox items, for the Label filter menus.
 * Up to a first page it is the list it always was; past one, a search field
 * appears above it and asks the server (17_labels BR-9, FILT-29).
 */
export function LabelMenuItems({
  initial,
  selectedIds,
  onToggle,
  listClassName,
  emptyText,
}: {
  /** The page the server rendered, the filter's labels after it; read on open without one. */
  initial?: { items: LabelOption[]; hasMore: boolean };
  selectedIds: readonly string[];
  onToggle: (label: LabelOption) => void;
  listClassName?: string;
  /** Said when the organization has no labels at all. */
  emptyText?: string;
}) {
  const [query, setQuery] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const search = useLabelSearch(query, { enabled: true, initial, selectedIds });
  const current = searchIsCurrent(search, query);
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
            if (!current || search.items.length === 0) return;
            list.current?.querySelector<HTMLElement>("[role=menuitemcheckbox]")?.click();
          }}
          maxLength={50}
          placeholder="Find a label"
          aria-label="Find a label"
          className="mb-1 h-8 w-full rounded-md border border-border bg-background px-2 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
      )}
      <div ref={list} className={cn(listClassName, stale && "opacity-60")} aria-busy={stale || undefined}>
        {search.status === "loading" && search.items.length === 0 && (
          <p className="px-2 py-1.5 text-[12px] text-muted-foreground">Loading…</p>
        )}
        {search.status === "error" && (
          <button
            type="button"
            onClick={search.retry}
            className="w-full px-2 py-1.5 text-left text-[12px] text-muted-foreground hover:text-foreground"
          >
            Couldn&apos;t load labels. Try again
          </button>
        )}
        {emptyText && search.status === "ready" && search.items.length === 0 && !search.settledQuery && (
          <p className="px-2 py-1.5 text-[12px] text-muted-foreground">{emptyText}</p>
        )}
        {search.status === "ready" && search.items.length === 0 && search.settledQuery && (
          <p className="px-2 py-1.5 text-[12px] text-muted-foreground">
            No labels match &ldquo;{search.settledQuery}&rdquo;.
          </p>
        )}
        {search.items.map((l) => (
          <DropdownMenuCheckboxItem
            key={l.id}
            checked={selectedIds.includes(l.id)}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={() => onToggle(l)}
          >
            {l.name}
          </DropdownMenuCheckboxItem>
        ))}
        {search.hasMore && <TypeToFindMore />}
      </div>
    </>
  );
}
