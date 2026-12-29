"use client";

import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { StatusBar } from "./status-bar";
import { sprintRange, timeLeft } from "./sprint-dates";
import type { SprintWithProgressDto } from "@/features/sprints/types/sprint.types";

// A Stitch 08 card's frame: the 56px header and the body under it. The sprint
// cards, the backlog card and the closed history card all share it.

// No shadow: Stitch's `shadow-2xs` doesn't exist in the Tailwind it rendered with.
export const CARD = "overflow-hidden rounded-[14px] border border-border bg-surface";

const NUMBERS = new Intl.NumberFormat("en-US");

export function Chevron({
  open,
  onToggle,
  label,
}: {
  open: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={`${open ? "Collapse" : "Expand"} ${label}`}
      className="rounded p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      <MaterialSymbol
        name={ms.expand_more_opsz24}
        size={16}
        className={cn("transition-transform", !open && "-rotate-90")}
      />
    </button>
  );
}

export function MoreButton({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label}
        className="flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-sunken hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus data-[state=open]:bg-surface-sunken"
      >
        <MaterialSymbol name={ms.more_horiz_opsz24} size={16} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function SprintCard({
  sprint,
  open,
  onToggle,
  canManage,
  onStart,
  onComplete,
  onEdit,
  onDelete,
  queue,
  children,
}: {
  sprint: SprintWithProgressDto;
  open: boolean;
  onToggle: () => void;
  canManage: boolean;
  onStart: () => void;
  onComplete: () => void;
  onEdit: () => void;
  onDelete: () => void;
  /** Planned sprints only: their place in the queue (BR-11). */
  queue: { up: (() => void) | null; down: (() => void) | null } | null;
  children: React.ReactNode;
}) {
  const active = sprint.status === "ACTIVE";
  const { totalIssues, doneIssues, totalStoryPoints, doneStoryPoints } = sprint.progress;
  const clock = active && sprint.endDate ? timeLeft(sprint.endDate) : null;
  const range = sprintRange(sprint.startDate, sprint.endDate);

  return (
    <section id={`sprint-${sprint.id}`} aria-label={sprint.name} className={cn(CARD, "scroll-mt-4")}>
      <div
        className={cn(
          "flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-surface px-4 py-2.5",
          open && "border-b border-border",
        )}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <Chevron open={open} onToggle={onToggle} label={sprint.name} />
          <h2 className="text-base font-semibold text-foreground">{sprint.name}</h2>
          <span
            className={cn(
              "rounded-[6px] px-2 py-0.5 text-xs font-medium",
              active ? "bg-cat-green-tint text-cat-green-ink" : "bg-muted text-foreground-soft",
            )}
          >
            {active ? "Active" : "Planned"}
          </span>
          <span className="text-xs text-muted-foreground">
            {range}
            {clock && (
              <>
                {" · "}
                <span className={cn(clock.over && "font-medium text-danger-ink")}>{clock.text}</span>
              </>
            )}
          </span>
          {sprint.goal && (
            <>
              <span aria-hidden className="text-xs text-hint">
                ·
              </span>
              <span className="flex min-w-0 max-w-[420px] items-center gap-1 text-xs font-medium text-foreground-soft">
                <span className="shrink-0 text-muted-foreground">Goal:</span>
                <span className="truncate" title={sprint.goal}>
                  {sprint.goal}
                </span>
              </span>
            </>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-3.5">
          <div className="flex items-center gap-2">
            <span className={cn("text-xs font-medium", active ? "text-foreground-soft" : "text-muted-foreground")}>
              {NUMBERS.format(doneIssues)} of {NUMBERS.format(totalIssues)} done
              {/* Velocity and the burndown count points, so the card says
                  them too (audit P-10); omitted when nothing is estimated. */}
              {totalStoryPoints > 0 && (
                <span className="tabular-nums">
                  {" · "}
                  {NUMBERS.format(doneStoryPoints)} of {NUMBERS.format(totalStoryPoints)} pts
                </span>
              )}
            </span>
            {active && <StatusBar progress={sprint.progress} className="w-40" />}
          </div>
          {canManage && active && (
            <button
              type="button"
              onClick={onComplete}
              className="h-7 rounded-full border border-border px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Complete sprint
            </button>
          )}
          {canManage && !active && (
            <button
              type="button"
              onClick={onStart}
              // Jira's rule: an empty sprint has nothing to start (07_sprint BR-14).
              disabled={totalIssues === 0}
              title={totalIssues === 0 ? `Drag issues into ${sprint.name} before starting` : undefined}
              className="h-7 rounded-full bg-brand px-3.5 text-xs font-semibold text-white transition-colors hover:bg-eagle-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:bg-muted disabled:text-[#8C919D] dark:disabled:text-hint"
            >
              Start sprint
            </button>
          )}
          {canManage && (
            <MoreButton label={`${sprint.name} actions`}>
              <DropdownMenuItem onSelect={onEdit}>Edit sprint</DropdownMenuItem>
              {queue && (
                <>
                  <DropdownMenuItem disabled={!queue.up} onSelect={() => queue.up?.()}>
                    Move up
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={!queue.down} onSelect={() => queue.down?.()}>
                    Move down
                  </DropdownMenuItem>
                </>
              )}
              {!active && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={onDelete} className="text-danger-ink focus:text-danger-ink">
                    Delete sprint
                  </DropdownMenuItem>
                </>
              )}
            </MoreButton>
          )}
        </div>
      </div>
      {open && children}
    </section>
  );
}
