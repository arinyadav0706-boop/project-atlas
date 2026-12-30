import { Activity, Coffee, Scale, Smile } from "lucide-react";
import { formatDuration } from "@/features/time-tracking/lib/duration";
import { LIGHT_WEEKS, OVERLOADED_WEEKS } from "@/features/workload/lib/capacity";
import type { ChartTone } from "@/shared/components/charts";
import { cn } from "@/shared/lib/utils";
import type { IssueStatusDto } from "@/features/issues/types/issue.types";
import type { WorkloadRowDto, WorkloadStatus } from "@/features/workload/types/workload.types";

// The page's vocabulary, defined once.
//
// Status is carried by a label AND a colour, never colour alone (21_workload.md
// §5). `tone` is the same meaning expressed for a canvas, so a band is never
// one colour in a chart and a different one in a row — that agreement is the
// reason this table exists instead of each card picking its own classes.
//
// `band` is the threshold in words. The four bands are how the whole page
// talks, so they are written on screen rather than left to a legend a reader
// has to hunt for.
export const STATUS_META: Record<
  WorkloadStatus,
  {
    label: string;
    band: string;
    tone: ChartTone;
    /** Legend/heading dot. */
    dot: string;
    /** The weeks pill in the Overloaded / Has room lists. */
    chip: string;
    /** Tinted icon chip on the People-at-a-glance tiles. */
    tile: string;
    /** Stitch 18's band fill — chart bars, project segments, the donut. */
    fill: string;
    /** Words drawn inside `fill`: white where it passes 4.5:1, else dark. */
    onFill: string;
    /** The same colour as an SVG stroke. */
    stroke: string;
    /** "2.6 wk" when it sits beside a short bar rather than inside it. */
    ink: string;
    /** The initials disc in the Overloaded / Has room lists. */
    avatar: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  // Values are Stitch 18/19's own (UI-48, revised 2026-12-16). Small words on
  // a tint take the nearest shade that passes: #BF4040 is Stitch 19's coral
  // ink #C94A48 moved just enough. Fills stay exact; where white words fail on
  // one, the words turn dark instead (`onFill`).
  OVERLOADED: {
    label: "Overloaded",
    band: `> ${OVERLOADED_WEEKS} wk`,
    tone: "danger",
    dot: "bg-[#E8706E]",
    chip: "bg-[rgba(232,112,110,0.14)] text-[#BF4040] dark:text-[#F08C8A]",
    tile: "bg-destructive/10 text-destructive",
    fill: "bg-[#E8706E]",
    onFill: "text-[#0B0D12]",
    stroke: "stroke-[#E8706E]",
    ink: "text-[#BF4040] dark:text-[#F08C8A]",
    avatar:
      "bg-[#FDECEC] text-[#BF4040] dark:bg-[rgba(232,112,110,0.18)] dark:text-[#F08C8A]",
    icon: Activity,
  },
  BALANCED: {
    label: "Balanced",
    band: `${LIGHT_WEEKS} – ${OVERLOADED_WEEKS} wk`,
    tone: "accent",
    dot: "bg-cat-blue",
    chip: "bg-cat-blue/[0.14] text-cat-blue-ink",
    tile: "bg-accent/10 text-accent",
    // White "1.2 wk" sits on it: Stitch's #2F7EDA moved just enough (UI-48).
    fill: "bg-solid-blue",
    onFill: "text-white",
    stroke: "stroke-cat-blue",
    ink: "text-cat-blue-ink",
    avatar: "bg-cat-blue-tint text-cat-blue-ink",
    icon: Scale,
  },
  LIGHT: {
    label: "Has room",
    band: `< ${LIGHT_WEEKS} wk`,
    tone: "success",
    dot: "bg-cat-green",
    chip: "bg-cat-green/[0.14] text-success-ink",
    tile: "bg-success-tint text-success-ink",
    fill: "bg-cat-green",
    onFill: "text-[#0B0D12]",
    stroke: "stroke-cat-green",
    ink: "text-success-ink",
    avatar: "bg-success-tint text-success-ink",
    icon: Smile,
  },
  IDLE: {
    label: "No open work",
    band: "0 issues",
    tone: "neutral",
    dot: "bg-[#C9CDD3] dark:bg-border-strong",
    chip: "bg-muted text-muted-foreground",
    tile: "bg-muted text-muted-foreground",
    fill: "bg-[#C9CDD3] dark:bg-border-strong",
    onFill: "text-[#0B0D12] dark:text-foreground",
    stroke: "stroke-[#C9CDD3] dark:stroke-border-strong",
    ink: "text-muted-foreground",
    avatar: "bg-muted text-muted-foreground",
    icon: Coffee,
  },
};

// Most urgent first — the whole point of the page is spotting the top group.
/** Stitch 18's card: white, 14px corners, a hairline and the faintest shadow. */
export const CARD = "rounded-[14px] border border-border bg-surface shadow-card";

export const SECTION_ORDER: WorkloadStatus[] = ["OVERLOADED", "BALANCED", "LIGHT", "IDLE"];

/** Zero remaining effort is a dash, not "0m": there is nothing queued to read. */
export function hours(minutes: number): string {
  return minutes === 0 ? "—" : formatDuration(minutes);
}

export function rowCaption(row: WorkloadRowDto): string {
  if (row.openIssues === 0) return "no open work";
  return `${hours(row.remainingMinutes)} · ${row.openIssues} ${
    row.openIssues === 1 ? "issue" : "issues"
  }`;
}

/** "2.6 wk", or a dash when the person has nothing open at all. */
export function weeksLabel(row: WorkloadRowDto): string {
  return row.openIssues === 0 ? "—" : `${row.weeksOfWork} wk`;
}

export function countByStatus(rows: WorkloadRowDto[], status: WorkloadStatus): number {
  return rows.reduce((n, r) => n + (r.status === status ? 1 : 0), 0);
}

// Stitch 19's own status pills. Blue and violet words on their tints take
// the -ink shade at 11px (UI-48); Stitch draws no Done, so it follows suit.
export const STATUS_PILL: Record<IssueStatusDto, { label: string; tone: string }> = {
  TODO: { label: "To do", tone: "bg-muted text-muted-foreground" },
  IN_PROGRESS: { label: "In progress", tone: "bg-cat-blue-tint text-cat-blue-ink" },
  IN_REVIEW: { label: "In review", tone: "bg-[#F1EDFB] text-cat-violet-ink dark:bg-cat-violet-tint" },
  DONE: { label: "Done", tone: "bg-success-tint text-success-ink" },
};

// Jira's provenance mark: effort placed from sprint dates, not the issue's own
// (BR-15). Shared by the grid and a cell's issue list.
export function SprintBadge({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-3.5 items-center justify-center rounded border border-[#CBD5E1] bg-surface text-[9px] font-bold text-foreground-soft dark:border-border-strong",
        className,
      )}
    >
      S
    </span>
  );
}
