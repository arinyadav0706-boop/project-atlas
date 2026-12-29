"use client";

import { Loader2 } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { PRIORITY_META } from "@/features/issues/components/issue-list-parts";
import type { BoardGroupDto, BoardLaneDto } from "@/features/board/types/board.types";
import type { IssuePriorityDto } from "@/features/issues/types/issue.types";

const NUMBERS = new Intl.NumberFormat("en-US");

/**
 * A swimlane's header row (05_board BR-11): what the lane holds and how many,
 * as a disclosure button. The lane's columns are drawn by the board under it,
 * at the same widths as the header row, so the columns line up down the page.
 */
export function BoardLaneHeader({
  lane,
  group,
  open,
  loading,
  dimmed,
  onToggle,
  onlyStatusId = null,
}: {
  lane: Omit<BoardLaneDto, "columns">;
  /** The Status filter's one column: count only what the lane shows (audit P-12). */
  onlyStatusId?: string | null;
  group: Exclude<BoardGroupDto, "NONE">;
  open: boolean;
  loading: boolean;
  /** Another lane's card is being dragged; this lane won't take it. */
  dimmed: boolean;
  onToggle: () => void;
}) {
  const priority = group === "PRIORITY" ? PRIORITY_META[lane.key as IssuePriorityDto] : null;
  const count = onlyStatusId ? (lane.counts[onlyStatusId] ?? 0) : lane.count;
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className={cn(
        "sticky left-0 flex h-10 max-w-full items-center gap-2 rounded-lg px-2 text-left transition-[background-color,opacity] hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
        dimmed && "opacity-50",
      )}
    >
      <span className={cn("text-muted-foreground transition-transform", !open && "-rotate-90")}>
        <MaterialSymbol name={ms.expand_more_opsz24} size={18} />
      </span>
      {group === "ASSIGNEE" &&
        (lane.key === "none" ? (
          <span className="flex size-6 items-center justify-center rounded-full border border-dashed border-outline-variant text-muted-foreground">
            <MaterialSymbol name={ms.person} size={14} />
          </span>
        ) : (
          <UserAvatar name={lane.label} src={lane.avatarUrl} className="size-6 text-[10px]" />
        ))}
      {group === "EPIC" && lane.issueKey && (
        <span className="flex items-center gap-1 text-cat-violet-ink">
          <MaterialSymbol name={ms.bolt_opsz24} size={16} />
          <span className="font-mono text-xs font-semibold">{lane.issueKey}</span>
        </span>
      )}
      {priority && (
        <span className={priority.tone}>
          <MaterialSymbol name={priority.icon} size={16} />
        </span>
      )}
      <span className="truncate text-sm font-semibold text-foreground">{lane.label}</span>
      <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
        {NUMBERS.format(count)}
      </span>
      {loading && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
    </button>
  );
}
