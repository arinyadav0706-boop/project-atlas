"use client";

import { Fragment } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Loader2 } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { statusPillClass } from "@/features/issues/components/issue-list-parts";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";
import { BoardCard } from "./board-card";

// One status column, from Stitch 07: a grey well, the status pill and count
// (no actions on the header), the cards, "+ Create issue", and a footer that
// says how many of the column are loaded.
//
// A droppable, so a card can land on an empty column, and a SortableContext,
// so cards reorder inside it. The well hugs its cards, as Stitch 07's
// `items-start` grid draws it, and the board scrolls as a whole. The drop
// target is the full height of the board's row, not just the well, so a card
// can still land under a short column. In a swimlane the well grows to a cap
// and then scrolls.

const NUMBERS = new Intl.NumberFormat("en-US");

/** Why a dragged card can't land here (05_board BR-12). */
export interface BlockedDrop {
  from: string;
  to: string;
  allowed: string[];
}

export function BoardColumn({
  droppableId,
  label,
  status,
  items,
  count,
  canWrite,
  pageSize,
  hasMore,
  loadingMore = false,
  onLoadMore,
  onCreate,
  showHeader = true,
  inLane = false,
  blocked = null,
  dropping = false,
  dropBefore = null,
  hideEpic = false,
  tall = false,
  thisYear,
}: {
  droppableId: string;
  /** The region's name: "To Do column", plus the lane in a swimlane. */
  label: string;
  status: WorkflowStatusDto;
  items: IssueListItemDto[];
  /** Live total under the filter; may exceed what is loaded. */
  count: number;
  canWrite: boolean;
  pageSize: number;
  hasMore: boolean;
  loadingMore?: boolean;
  onLoadMore: () => void;
  onCreate?: () => void;
  showHeader?: boolean;
  inLane?: boolean;
  blocked?: BlockedDrop | null;
  /** The dragged card is over this column, which accepts it. */
  dropping?: boolean;
  /** The card the drop would land before; the slot is drawn there. */
  dropBefore?: string | null;
  /** In an epic's lane every card has that epic; the chip says nothing. */
  hideEpic?: boolean;
  /** Stitch 07c: an empty board's wells stand 480px tall under the message. */
  tall?: boolean;
  thisYear: number;
}) {
  const { setNodeRef } = useDroppable({ id: droppableId });
  const remaining = Math.max(count - items.length, 0);

  return (
    <div ref={setNodeRef} className={cn("min-w-0", !inLane && "h-full")}>
      <section
        aria-label={label}
        className={cn(
          "relative flex min-h-0 min-w-0 flex-col gap-2 overflow-hidden rounded-[12px] border border-border bg-surface-sunken p-2",
          inLane && "max-h-[560px]",
          tall && "min-h-[480px]",
        )}
      >
        {showHeader && (
          <header className="flex h-10 shrink-0 items-center gap-2 px-2">
            <h2 className={cn("truncate rounded-[6px] px-2 py-0.5 text-xs font-semibold", statusPillClass(status.color))}>
              {status.name}
            </h2>
            <span className="text-xs font-medium tabular-nums text-muted-foreground">
              {NUMBERS.format(count)}
            </span>
          </header>
        )}

        <div className={cn("flex flex-col gap-2", inLane && "min-h-12 overflow-y-auto")}>
          <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
            {items.map((item) => (
              <Fragment key={item.id}>
                {dropping && dropBefore === item.id && <DropSlot />}
                <BoardCard item={item} canWrite={canWrite} thisYear={thisYear} hideEpic={hideEpic} />
              </Fragment>
            ))}
          </SortableContext>

          {dropping && !items.some((i) => i.id === dropBefore) && <DropSlot />}

          {onCreate && (
            <button
              type="button"
              onClick={onCreate}
              className="mt-1 flex h-8 w-full shrink-0 items-center gap-1.5 rounded-[8px] px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <MaterialSymbol name={ms.add_wght450} size={16} />
              Create issue
            </button>
          )}
        </div>

        {count > 0 && (
          <div className="flex shrink-0 items-center justify-between border-t border-border/60 px-2 py-1 text-[11px] text-muted-foreground">
            <span className="tabular-nums">
              Showing {NUMBERS.format(items.length)} of {NUMBERS.format(count)}
            </span>
            {hasMore && (
              <button
                type="button"
                onClick={onLoadMore}
                disabled={loadingMore}
                className="flex items-center gap-1 rounded font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60"
              >
                {loadingMore && <Loader2 className="size-3 animate-spin" />}
                Load {NUMBERS.format(Math.min(pageSize, remaining))} more
              </button>
            )}
          </div>
        )}

        {blocked && (
          // Stitch 07's restriction veil. Only drawn for a project that enforces
          // its transitions; the server refuses the move either way.
          <div className="absolute inset-0 z-10 flex select-none flex-col items-center justify-center bg-surface/70 p-6 text-center backdrop-blur-[1px]">
            <div className="mb-2 flex size-10 items-center justify-center rounded-full bg-surface text-muted-foreground shadow-card">
              <MaterialSymbol name={ms.lock_wght450} size={20} />
            </div>
            <p className="text-sm font-semibold text-foreground">
              Can&apos;t move {blocked.from} → {blocked.to}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {blocked.allowed.length > 0
                ? `Move to ${blocked.allowed.join(" or ")} first`
                : `Nothing can follow ${blocked.from} in this project`}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}

/** Stitch 07's slot: where the dragged card will land. */
function DropSlot() {
  return (
    // #2F7EDA reaches 3:1 on the tint, enough for a border and an icon.
    <div className="flex h-[108px] shrink-0 flex-col items-center justify-center gap-1 rounded-[10px] border-2 border-dashed border-brand bg-accent-tint text-accent">
      <MaterialSymbol name={ms.arrow_downward_wght450} size={20} className="text-brand" />
      <span className="text-[11px] font-semibold tracking-wide">Drop issue here</span>
    </div>
  );
}

// Droppable ids are namespaced so they never collide with card ids.
export const COLUMN_DROP_PREFIX = "col:";
