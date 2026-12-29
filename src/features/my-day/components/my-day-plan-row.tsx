"use client";

import Link from "next/link";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { dueLabel } from "@/features/my-day/lib/my-day-display";
import type { MyDayItemDto } from "@/features/my-day/types/my-day.types";

// One row of the plan, shared by the list Home draws first and the sortable
// list that replaces it once drag and drop has loaded (PERF-26), so the swap
// changes nothing on screen.

export interface PlanListProps {
  items: MyDayItemDto[];
  today: string;
  busy: boolean;
  onReorder: (ids: string[]) => void;
  onTick: (item: MyDayItemDto, done: boolean) => void;
  onRemove: (item: MyDayItemDto) => void;
}

export type PlanRowProps = Pick<PlanListProps, "today" | "busy" | "onTick" | "onRemove"> & { item: MyDayItemDto };

export const PLAN_LIST_LABEL = "Today's plan";
export const PLAN_LIST_CLASS =
  "-mx-1 max-h-[420px] min-h-0 flex-1 divide-y divide-border-subtle overflow-y-auto lg:max-h-none";
export const PLAN_HANDLE_CLASS =
  "flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus active:cursor-grabbing";

export function planRowClass(isDragging = false): string {
  return cn(
    "group relative flex h-11 items-center gap-1.5 bg-surface px-1 text-[13px]",
    isDragging && "z-10 rounded-lg shadow-card",
  );
}

/**
 * Everything in a row after its drag handle. `data-focus-key` lets the list
 * put focus back on the same control when the sortable list takes over.
 */
export function PlanRowContent({ item, today, busy, onTick, onRemove }: PlanRowProps) {
  const { issue } = item;
  // BR-6: an issue done in its project stays done here, whether or not the
  // tick came first (e.g. tick, then "Move to Done"), so no untick is offered.
  const lockedDone = issue.statusCategory === "DONE";
  const tickLabel = lockedDone
    ? `${issue.key} is done in its project (${issue.statusName})`
    : item.done
      ? `Mark ${issue.key} not done`
      : `Mark ${issue.key} done`;
  return (
    <>
      <button
        type="button"
        role="checkbox"
        aria-checked={item.done}
        aria-label={tickLabel}
        title={tickLabel}
        disabled={busy || lockedDone}
        onClick={() => onTick(item, !item.done)}
        data-focus-key={`tick:${item.id}`}
        className="flex size-7 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-default"
      >
        {item.done ? (
          <MaterialSymbol name={ms.check_circle_fill1} size={20} className="text-cat-green-ink" />
        ) : (
          <span aria-hidden className="size-[18px] rounded-full border-2 border-border-strong transition-colors group-hover:border-cat-green" />
        )}
      </button>
      <Link
        href={issue.href}
        data-focus-key={`link:${item.id}`}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <span className="shrink-0 font-mono text-[12px] font-semibold text-accent">{issue.key}</span>
        <span className={cn("truncate font-medium", item.done ? "text-muted-foreground line-through" : "text-foreground")}>
          {issue.title}
        </span>
      </Link>
      <span className="hidden max-w-[9rem] shrink-0 truncate text-[12px] text-muted-foreground sm:inline">{issue.projectName}</span>
      {issue.dueDate && (
        <span
          className={cn(
            "w-12 shrink-0 text-right text-[12px] tabular-nums",
            issue.overdue ? "font-semibold text-danger-ink" : "text-muted-foreground",
          )}
        >
          {dueLabel(issue.dueDate, today)}
          {issue.overdue && <span className="sr-only"> (overdue)</span>}
        </span>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => onRemove(item)}
        aria-label={`Remove ${issue.key} from My Day`}
        title="Remove from My Day"
        data-focus-key={`remove:${item.id}`}
        className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-opacity hover:bg-surface-sunken focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100"
      >
        <MaterialSymbol name={ms.close} size={16} />
      </button>
    </>
  );
}

/**
 * The plan before drag and drop has loaded, and when there is nothing to
 * reorder. The grip is drawn but isn't a control yet: the "Reorder" button
 * arrives with the sortable list, so a key press can't fall on a handle that
 * does nothing.
 */
export function StaticPlanList({ items, today, busy, onTick, onRemove }: PlanListProps) {
  return (
    <ol aria-label={PLAN_LIST_LABEL} className={PLAN_LIST_CLASS}>
      {items.map((item) => (
        <li key={item.id} className={planRowClass()}>
          <span aria-hidden className={cn(PLAN_HANDLE_CLASS, "cursor-default hover:bg-transparent")}>
            <MaterialSymbol name={ms.drag_indicator} size={18} />
          </span>
          <PlanRowContent item={item} today={today} busy={busy} onTick={onTick} onRemove={onRemove} />
        </li>
      ))}
    </ol>
  );
}
