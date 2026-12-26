"use client";

import { cn } from "@/shared/lib/utils";
import type { DueWindow, IssueFilter } from "@/features/issues/types/issue-filter.types";

// One-click due windows (04_issues BR-16): the three a manager asks every
// morning, without opening a menu. They write the same `due=` keyword the
// menus do, so the server decides what "today" is (12_Metrics §1) and a
// saved view or a shared link keeps meaning today, not the day it was saved.

export const QUICK_DUE: readonly { value: Exclude<DueWindow, "NONE">; label: string }[] = [
  { value: "TODAY", label: "Due today" },
  { value: "OVERDUE", label: "Overdue" },
  { value: "THIS_WEEK", label: "Due this week" },
];

/** True when the filter's due constraint is one of the quick windows. */
export function hasQuickDue(filter: IssueFilter): boolean {
  return QUICK_DUE.some((q) => q.value === filter.due);
}

/** Pressing the window that is on turns it off; any other replaces the due constraint. */
export function toggleQuickDue(filter: IssueFilter, value: Exclude<DueWindow, "NONE">): IssueFilter {
  const next = { ...filter };
  delete next.due;
  delete next.dueFrom;
  delete next.dueTo;
  if (filter.due !== value) next.due = value;
  return next;
}

export function QuickDueFilters({
  filter,
  onChange,
  pill,
  on,
  className,
}: {
  filter: IssueFilter;
  onChange: (next: IssueFilter) => void;
  /** The row's own idle pill and active chip, so each page keeps its Stitch look. */
  pill: string;
  on: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label="Due" className={cn("flex shrink-0 items-center gap-1.5", className)}>
      {QUICK_DUE.map((q) => {
        const pressed = filter.due === q.value;
        return (
          <button
            key={q.value}
            type="button"
            aria-pressed={pressed}
            onClick={() => onChange(toggleQuickDue(filter, q.value))}
            className={cn(
              pressed ? on : pill,
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
            )}
          >
            {q.label}
          </button>
        );
      })}
    </div>
  );
}
