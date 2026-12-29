"use client";

import { Suspense, use } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { cn } from "@/shared/lib/utils";
import { VIEW_ICON, viewIcon } from "@/features/saved-views/lib/view-icon";
import { ALL_ISSUES, panelLists } from "@/features/saved-views/lib/panel-lists";
import type { SavedViewDto } from "@/features/saved-views/types/saved-view.types";

// Stitch 13's view panel (22_saved_views §5, ADR-0069 §1). The lists are
// bounded; the rest are one click away in the "View all" dialog.

/** A capped count, or null for a view whose filter is broken (BR-8, BR-16). */
export type PanelCount = { count: number; capped: boolean } | null;

/** Counts keyed by view id, plus `ALL` for All issues. Resolved on the server. */
export type PanelCounts = Promise<Record<string, PanelCount>>;

const NUMBER = new Intl.NumberFormat("en-US");

export function countText(value: PanelCount | undefined): string {
  if (value === undefined) return "";
  if (value === null) return "—";
  return value.capped ? `${NUMBER.format(value.count)}+` : NUMBER.format(value.count);
}

function Count({ counts, id, active }: { counts: PanelCounts; id: string; active: boolean }) {
  const value = use(counts)[id];
  return (
    <span
      className={cn(
        "ml-1.5 shrink-0 text-xs tabular-nums",
        active ? "font-semibold text-accent" : "text-muted-foreground",
      )}
    >
      {countText(value)}
    </span>
  );
}

function CountSlot(props: { counts: PanelCounts; id: string; active: boolean }) {
  return (
    <Suspense fallback={<span className="ml-1.5 h-3 w-5 shrink-0 animate-pulse rounded bg-muted" />}>
      <Count {...props} />
    </Suspense>
  );
}

const ROW =
  "flex w-full items-center justify-between rounded-lg px-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";

export function ViewPanel({
  views,
  totals,
  activeViewId,
  currentUserId,
  counts,
  onSelect,
  onNew,
  onViewAll,
}: {
  views: SavedViewDto[];
  /** How many views each list holds; `views` is only their first pages (BR-16a). */
  totals: { mine: number; shared: number };
  activeViewId: string | null;
  currentUserId: string;
  counts: PanelCounts;
  onSelect: (view: SavedViewDto | null) => void;
  onNew: () => void;
  onViewAll: () => void;
}) {
  const { mineShown, sharedShown, mineTotal, sharedTotal } = panelLists(views, currentUserId, totals);
  const allActive = activeViewId === null;

  return (
    <aside
      aria-label="Views"
      className="hidden w-[232px] shrink-0 flex-col justify-between overflow-y-auto border-r border-border bg-surface px-3.5 py-5 xl:flex"
    >
      <div>
        <div className="mb-5">
          <div className="text-base font-semibold leading-5 text-foreground">Issues</div>
          <div className="mt-0.5 text-xs leading-[18px] text-muted-foreground">All projects you can see</div>
        </div>

        <button
          type="button"
          onClick={() => onSelect(null)}
          aria-current={allActive ? "true" : undefined}
          className={cn(
            ROW,
            "mb-5 h-9",
            allActive ? "bg-accent-tint text-accent" : "text-foreground-soft hover:bg-surface-sunken",
          )}
        >
          <span className="flex items-center gap-2.5">
            <MaterialSymbol
              name={ms.list}
              size={18}
              className={allActive ? "text-accent" : "text-muted-foreground"}
            />
            <span className={cn("text-[13px]", allActive ? "font-semibold" : "font-medium")}>
              All issues
            </span>
          </span>
          <CountSlot counts={counts} id={ALL_ISSUES} active={allActive} />
        </button>

        <Section title="My views">
          {mineTotal === 0 && (
            <p className="px-2.5 text-xs text-muted-foreground">
              Views you save appear here.
            </p>
          )}
          {mineShown.map((view) => {
            const active = view.id === activeViewId;
            return (
              <button
                key={view.id}
                type="button"
                onClick={() => onSelect(view)}
                aria-current={active ? "true" : undefined}
                className={cn(
                  ROW,
                  "h-9",
                  active ? "bg-accent-tint text-accent" : "text-foreground-soft hover:bg-surface-sunken",
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <MaterialSymbol
                    name={VIEW_ICON[viewIcon(view.filter, currentUserId)]}
                    size={18}
                    className={cn("shrink-0", active ? "text-accent" : "text-muted-foreground")}
                  />
                  <span className={cn("truncate text-[13px]", active ? "font-semibold" : "font-medium")}>
                    {view.name}
                  </span>
                </span>
                {view.filterCorrupt ? (
                  <span className="ml-1.5 shrink-0 text-xs text-muted-foreground">—</span>
                ) : (
                  <CountSlot counts={counts} id={view.id} active={active} />
                )}
              </button>
            );
          })}
          {mineTotal > mineShown.length && (
            <ViewAllLink onClick={onViewAll}>View all {mineTotal} views →</ViewAllLink>
          )}
        </Section>

        {sharedTotal > 0 && (
          <Section title="Shared with me" last>
            {sharedShown.map((view) => {
              const active = view.id === activeViewId;
              return (
                <button
                  key={view.id}
                  type="button"
                  onClick={() => onSelect(view)}
                  aria-current={active ? "true" : undefined}
                  className={cn(
                    ROW,
                    "h-[38px]",
                    active ? "bg-accent-tint text-accent" : "text-foreground-soft hover:bg-surface-sunken",
                  )}
                >
                  <span className="flex min-w-0 flex-col justify-center">
                    <span className={cn("truncate text-[13px]", active ? "font-semibold" : "font-medium")}>
                      {view.name}
                    </span>
                    <span className="mt-px flex items-center gap-1">
                      <UserAvatar
                        name={view.owner.name}
                        src={view.owner.avatarUrl}
                        className="size-3.5 text-[8px]"
                      />
                      <span className="truncate text-[11px] text-muted-foreground">
                        by {view.owner.name.split(" ")[0]}
                      </span>
                    </span>
                  </span>
                  {view.filterCorrupt ? (
                    <span className="ml-1.5 shrink-0 text-xs text-muted-foreground">—</span>
                  ) : (
                    <CountSlot counts={counts} id={view.id} active={active} />
                  )}
                </button>
              );
            })}
            {sharedTotal > sharedShown.length && (
              <ViewAllLink onClick={onViewAll}>View all {sharedTotal} →</ViewAllLink>
            )}
          </Section>
        )}
      </div>

      <div className="mt-4 border-t border-border pt-4">
        <button
          type="button"
          onClick={onNew}
          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border-strong text-[13px] font-medium text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <MaterialSymbol name={ms.add} size={18} className="text-muted-foreground" />
          New view
        </button>
      </div>
    </aside>
  );
}

function Section({
  title,
  last = false,
  children,
}: {
  title: string;
  last?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={last ? undefined : "mb-6"}>
      <div className="mb-2 pl-2.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
        {title}
      </div>
      <div className="flex flex-col gap-0.5">{children}</div>
    </div>
  );
}

function ViewAllLink({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="self-start rounded px-2.5 pt-1.5 text-xs font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      {children}
    </button>
  );
}
