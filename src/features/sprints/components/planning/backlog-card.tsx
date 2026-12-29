"use client";

import Link from "next/link";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import type { SprintWithProgressDto } from "@/features/sprints/types/sprint.types";
import { CARD } from "./sprint-card";
import { sprintRange } from "./sprint-dates";

// The Backlog card's frame (Stitch 08), the 08c epic group header, and the
// closed "Completed sprints" card that opens the history.

const NUMBERS = new Intl.NumberFormat("en-US");

export function BacklogCard({
  total,
  filtered,
  menu,
  children,
}: {
  total: number;
  filtered: boolean;
  /** Stitch 08's "⋯" at the right of the header. */
  menu?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-label="Backlog" className={CARD}>
      <div className="flex h-14 items-center gap-3 border-b border-border bg-surface px-4">
        <h2 className="text-base font-semibold text-foreground">Backlog</h2>
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
          {NUMBERS.format(total)} {filtered ? "matching" : total === 1 ? "issue" : "issues"}
        </span>
        {menu && <div className="ml-auto">{menu}</div>}
      </div>
      {children}
    </section>
  );
}

/** Stitch 08c: a chevron, the epic as a violet pill (No epic in grey), the count. */
export function EpicGroupHeader({
  epicKey,
  title,
  count,
  open,
  onToggle,
}: {
  epicKey: string | null;
  title: string;
  count: number;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="flex h-10 w-full select-none items-center gap-2.5 border-b border-border bg-surface-sunken px-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
    >
      <MaterialSymbol
        name={ms.expand_more_opsz24}
        size={16}
        className={cn("shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")}
      />
      <span
        title={epicKey ?? undefined}
        className={cn(
          "inline-flex min-w-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
          epicKey ? "bg-cat-violet-tint text-cat-violet-ink" : "bg-muted text-muted-foreground",
        )}
      >
        {epicKey && <MaterialSymbol name={ms.bolt_opsz24} size={14} className="shrink-0" />}
        <span className="truncate">{title}</span>
      </span>
      <span className="text-xs font-medium text-muted-foreground">{NUMBERS.format(count)}</span>
    </button>
  );
}

/**
 * "Show N more epics" (PERF-31): epic groups come 50 at a time, and the next
 * ones join the list above this row, each a group like the rest.
 */
export function MoreEpicsRow({
  count,
  loading,
  onShowMore,
}: {
  /** How many the next page brings, not how many are left in all. */
  count: number;
  loading: boolean;
  onShowMore: () => void;
}) {
  return (
    <div className="flex h-10 items-center border-b border-border bg-surface-sunken px-4 text-xs text-muted-foreground">
      <button
        type="button"
        disabled={loading}
        onClick={onShowMore}
        className="rounded font-medium text-accent transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60"
      >
        {loading ? "Loading…" : `Show ${NUMBERS.format(count)} more ${count === 1 ? "epic" : "epics"}`}
      </button>
    </div>
  );
}

export function CompletedSprints({
  sprints,
  open,
  onToggle,
  canManage,
  onDelete,
  reportHref,
}: {
  sprints: SprintWithProgressDto[];
  open: boolean;
  onToggle: () => void;
  canManage: boolean;
  onDelete: (sprint: SprintWithProgressDto) => void;
  /** That sprint's burndown in Reports (audit P-9). */
  reportHref: (sprintId: string) => string;
}) {
  return (
    <section aria-label="Completed sprints" className={CARD}>
      {/* Stitch 08: the whole closed card is the toggle, with a chevron at each end. */}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-label={`${open ? "Collapse" : "Expand"} completed sprints (${NUMBERS.format(sprints.length)})`}
        className="flex h-12 w-full items-center justify-between px-4 text-left transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
      >
        <span className="flex items-center gap-3">
          <MaterialSymbol
            name={ms.expand_more_opsz24}
            size={16}
            className={cn("text-muted-foreground transition-transform", !open && "-rotate-90")}
          />
          <span className="text-sm font-semibold text-foreground">Completed sprints</span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
            {NUMBERS.format(sprints.length)}
          </span>
        </span>
        <MaterialSymbol
          name={ms.chevron_right}
          size={16}
          className={cn("text-[#8C919D] transition-transform dark:text-muted-foreground", open && "rotate-90")}
        />
      </button>
      {open && (
        <ul className="border-t border-border">
          {sprints.map((s) => (
            <li
              key={s.id}
              className="flex h-12 items-center justify-between gap-3 border-b border-border-subtle px-4 text-xs last:border-b-0"
            >
              <div className="flex min-w-0 items-center gap-3">
                <Link
                  href={reportHref(s.id)}
                  title={`${s.name} in Reports`}
                  className="truncate text-sm font-medium text-foreground hover:text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  {s.name}
                </Link>
                <span className="shrink-0 rounded-[6px] bg-muted px-2 py-0.5 font-medium text-foreground-soft">
                  Completed
                </span>
                <span className="shrink-0 text-muted-foreground">{sprintRange(s.startDate, s.endDate)}</span>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                {/* Closing a sprint moves its open work out, so "12 of 12 done"
                    was true of every sprint and said nothing (audit P-8). What
                    it delivered is the number; anything left behind since is
                    named. */}
                <span className="tabular-nums text-muted-foreground">
                  {NUMBERS.format(s.progress.doneIssues)} completed
                  {s.progress.doneStoryPoints > 0 &&
                    ` · ${NUMBERS.format(s.progress.doneStoryPoints)} pts`}
                  {s.progress.totalIssues > s.progress.doneIssues &&
                    ` · ${NUMBERS.format(s.progress.totalIssues - s.progress.doneIssues)} not done`}
                </span>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => onDelete(s)}
                    aria-label={`Delete ${s.name}`}
                    className="flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-danger-tint hover:text-danger-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    <MaterialSymbol name={ms.delete} size={16} />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
