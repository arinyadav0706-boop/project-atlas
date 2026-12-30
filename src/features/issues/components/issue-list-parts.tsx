import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import type { MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import { cn } from "@/shared/lib/utils";
import type {
  IssuePriorityDto,
  IssueTypeDto,
} from "@/features/issues/types/issue.types";
import type { ProjectIssueSortDto } from "@/features/issues/types/issue-sort.types";

// The small pieces of a Stitch 06 row, shared by the list, the filter chips
// and the bulk bar so a type or a priority looks the same in all three.
//
// Colours are Stitch's, except where they fail contrast (backlog UI-48): the
// story and subtask icons take the nearest shade that passes 3:1 (type-*
// tokens), and the High and Medium words the nearest that pass 4.5:1.

// `icon20` is the same glyph at optical size 20, which Stitch 13 sets for
// every icon; 06 and 08 load the font without that axis, so they draw at 24.
export const TYPE_META: Record<
  IssueTypeDto,
  { label: string; icon: MaterialSymbolName; icon20: MaterialSymbolName; tone: string }
> = {
  EPIC: { label: "Epic", icon: ms.bolt_opsz24, icon20: ms.bolt, tone: "text-cat-violet" },
  STORY: { label: "Story", icon: ms.bookmark_opsz24, icon20: ms.bookmark, tone: "text-type-story" },
  TASK: { label: "Task", icon: ms.check_box_opsz24, icon20: ms.check_box, tone: "text-brand" },
  BUG: { label: "Bug", icon: ms.bug_report_opsz24, icon20: ms.bug_report, tone: "text-cat-pink" },
  SUBTASK: {
    label: "Subtask",
    icon: ms.subdirectory_arrow_right_opsz24,
    icon20: ms.subdirectory_arrow_right,
    tone: "text-type-subtask",
  },
};

export const ISSUE_TYPES: IssueTypeDto[] = ["EPIC", "STORY", "TASK", "BUG", "SUBTASK"];

export function TypeIcon({
  type,
  size = 16,
  opsz = 24,
}: {
  type: IssueTypeDto;
  size?: number;
  opsz?: 20 | 24;
}) {
  const meta = TYPE_META[type];
  return (
    <span title={meta.label} className={cn("inline-flex shrink-0", meta.tone)}>
      <MaterialSymbol name={opsz === 20 ? meta.icon20 : meta.icon} size={size} />
      <span className="sr-only">{meta.label}</span>
    </span>
  );
}

export const PRIORITY_META: Record<
  IssuePriorityDto,
  { label: string; icon: MaterialSymbolName; icon20: MaterialSymbolName; tone: string }
> = {
  HIGHEST: {
    label: "Highest",
    icon: ms.keyboard_double_arrow_up_opsz24,
    icon20: ms.keyboard_double_arrow_up,
    tone: "text-danger-ink",
  },
  HIGH: {
    label: "High",
    icon: ms.keyboard_arrow_up_opsz24,
    icon20: ms.keyboard_arrow_up,
    tone: "text-cat-orange-ink",
  },
  MEDIUM: { label: "Medium", icon: ms.drag_handle_opsz24, icon20: ms.drag_handle, tone: "text-eagle" },
  LOW: {
    label: "Low",
    icon: ms.keyboard_arrow_down_opsz24,
    icon20: ms.keyboard_arrow_down,
    tone: "text-muted-foreground",
  },
  LOWEST: {
    label: "Lowest",
    icon: ms.keyboard_double_arrow_down_opsz24,
    icon20: ms.keyboard_double_arrow_down,
    tone: "text-muted-foreground",
  },
};

export const PRIORITIES: IssuePriorityDto[] = ["HIGHEST", "HIGH", "MEDIUM", "LOW", "LOWEST"];

/**
 * `backlog` is Stitch 08's mark: 14px chevrons, a bold "=" for Medium, and
 * Highest in #C2413F, which passes contrast as drawn.
 */
export function PriorityMark({
  priority,
  size = 16,
  opsz = 24,
  look = "issues",
}: {
  priority: IssuePriorityDto;
  size?: number;
  opsz?: 20 | 24;
  look?: "issues" | "backlog";
}) {
  const meta = PRIORITY_META[priority];
  if (look === "backlog") {
    return (
      <span
        className={cn(
          "flex items-center gap-1 font-medium",
          priority === "HIGHEST" ? "text-danger-text" : meta.tone,
        )}
      >
        {priority === "MEDIUM" ? (
          <span aria-hidden className="text-sm font-bold leading-none">
            =
          </span>
        ) : (
          <MaterialSymbol name={meta.icon} size={14} />
        )}
        <span>{meta.label}</span>
      </span>
    );
  }
  return (
    <span className={cn("flex items-center gap-1 font-medium", meta.tone)}>
      <MaterialSymbol name={opsz === 20 ? meta.icon20 : meta.icon} size={size} />
      <span>{meta.label}</span>
    </span>
  );
}

/**
 * A status pill's colours, from the status's own colour token
 * (30_workflow BR-1). Stitch draws the four defaults; the other tokens follow
 * the same tint-and-ink pattern.
 */
const STATUS_PILL: Record<string, string> = {
  slate: "bg-muted text-foreground-soft",
  sky: "bg-cat-blue-tint text-cat-blue-ink",
  amber: "bg-warning-tint text-warning-ink",
  emerald: "bg-cat-green-tint text-cat-green-ink",
  violet: "bg-cat-violet-tint text-cat-violet-ink",
  rose: "bg-cat-pink-tint text-cat-pink-ink",
  orange: "bg-cat-orange-tint text-cat-orange-ink",
  teal: "bg-cat-cyan-tint text-cat-cyan-ink",
};

export function statusPillClass(color: string): string {
  return STATUS_PILL[color] ?? STATUS_PILL.slate!;
}

export const SORT_LABEL: Record<ProjectIssueSortDto, { short: string; long: string }> = {
  RANK: { short: "Rank", long: "Rank (the team's order)" },
  UPDATED_DESC: { short: "Updated", long: "Recently updated" },
  UPDATED_ASC: { short: "Updated ↑", long: "Least recently updated" },
  CREATED_DESC: { short: "Newest", long: "Newest first" },
  CREATED_ASC: { short: "Oldest", long: "Oldest first" },
  DUE_DATE_ASC: { short: "Due date", long: "Due soonest" },
  DUE_DATE_DESC: { short: "Due date ↓", long: "Due latest" },
  PRIORITY_DESC: { short: "Priority", long: "Highest priority first" },
  PRIORITY_ASC: { short: "Priority ↑", long: "Lowest priority first" },
  KEY_ASC: { short: "Key ↑", long: "Key, A to Z" },
  KEY_DESC: { short: "Key ↓", long: "Key, Z to A" },
  RESOLVED_DESC: { short: "Resolved", long: "Recently resolved" },
};

const SAME_YEAR = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const OTHER_YEAR = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * "Nov 12", or "Nov 12, 2027" outside this year. UTC because a due date is a
 * day, stored at midnight UTC — a local zone west of it would show the day
 * before.
 */
export function formatDue(iso: string, thisYear: number): string {
  const date = new Date(iso);
  return (date.getUTCFullYear() === thisYear ? SAME_YEAR : OTHER_YEAR).format(date);
}

/**
 * Which Stitch screen a shared list part follows: 06 (the Issues page, and the
 * default), 07 (the Board's filter row) or 08 (the Backlog's rows and filters).
 */
export type IssueListLook = "issues" | "board" | "backlog";

/** A pill in the filter row (Stitch 06): 32px, round, hairline border. */
export const PILL =
  "flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-border bg-surface px-3 text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus data-[state=open]:bg-surface-sunken";

/** An active filter (Stitch 06's "Sprint 24 ×"). */
export const CHIP =
  "flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-accent/30 bg-accent-tint pl-3 pr-2 font-medium text-accent transition-colors hover:bg-accent-line";
