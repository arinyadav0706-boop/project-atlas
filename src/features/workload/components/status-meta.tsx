import { Activity, Coffee, Scale, Smile } from "lucide-react";
import { formatDuration } from "@/features/time-tracking/lib/duration";
import { LIGHT_WEEKS, OVERLOADED_WEEKS } from "@/features/workload/lib/capacity";
import type { ChartTone } from "@/shared/components/charts";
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
    /** The same colour as an SVG stroke. */
    stroke: string;
    /** "2.6 wk" when it sits beside a short bar rather than inside it. */
    ink: string;
    /** The initials disc in the Overloaded / Has room lists. */
    avatar: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  OVERLOADED: {
    label: "Overloaded",
    band: `> ${OVERLOADED_WEEKS} wk`,
    tone: "danger",
    dot: "bg-[#E8706E]",
    chip: "bg-[color-mix(in_srgb,#E8706E_14%,transparent)] text-danger-ink",
    tile: "bg-destructive/10 text-destructive",
    fill: "bg-[#E8706E]",
    stroke: "stroke-[#E8706E]",
    ink: "text-danger-ink",
    avatar: "bg-[color-mix(in_srgb,#E8706E_16%,transparent)] text-danger-ink",
    icon: Activity,
  },
  BALANCED: {
    label: "Balanced",
    band: `${LIGHT_WEEKS} – ${OVERLOADED_WEEKS} wk`,
    tone: "accent",
    dot: "bg-solid-blue",
    chip: "bg-cat-blue-tint text-cat-blue-ink",
    tile: "bg-accent/10 text-accent",
    fill: "bg-solid-blue",
    stroke: "stroke-solid-blue",
    ink: "text-cat-blue-ink",
    avatar: "bg-cat-blue-tint text-cat-blue-ink",
    icon: Scale,
  },
  LIGHT: {
    label: "Has room",
    band: `< ${LIGHT_WEEKS} wk`,
    tone: "success",
    dot: "bg-solid-green",
    chip: "bg-success-tint text-success-ink",
    tile: "bg-success-tint text-success-ink",
    fill: "bg-solid-green",
    stroke: "stroke-solid-green",
    ink: "text-success-ink",
    avatar: "bg-success-tint text-success-ink",
    icon: Smile,
  },
  IDLE: {
    label: "No open work",
    band: "0 issues",
    tone: "neutral",
    dot: "bg-border-strong",
    chip: "bg-muted text-muted-foreground",
    tile: "bg-muted text-muted-foreground",
    fill: "bg-border-strong",
    stroke: "stroke-border-strong",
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
