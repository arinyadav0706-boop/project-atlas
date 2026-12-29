import {
  Bookmark,
  Bug,
  CornerDownRight,
  SquareCheck,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/shared/lib/utils";
import {
  MaterialSymbol,
  type MaterialSymbolName,
} from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import type { IssueTypeDto } from "@/features/issues/types/issue.types";

// The small pieces Stitch 11 (the issue page) and 10 (the drawer) share, so a
// section reads the same in both (04_issues BR-15).

/** "DESCRIPTION", "SUBTASKS 2/5": 11px, uppercase, wide-tracked. */
export const SECTION_LABEL =
  "text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground";

export function SectionLabel({
  children,
  className,
  as: Tag = "h2",
}: {
  children: React.ReactNode;
  className?: string;
  as?: "h2" | "h3" | "span";
}) {
  return <Tag className={cn(SECTION_LABEL, className)}>{children}</Tag>;
}

/**
 * Stitch 10's drawer sets its section labels a size up and tighter than the
 * page's: "SUBTASKS", "LINKED ISSUES", "DEVELOPMENT" are 12px at 0.04em.
 * Merged over SECTION_LABEL.
 */
export const DRAWER_SECTION_LABEL = "text-[12px] tracking-[0.04em]";

/**
 * The drawer's issue-type icons: Material Symbols at Stitch 10's optical size
 * (20), where the Issues list's TYPE_META carries the 24 of Stitch 06.
 */
export const DRAWER_TYPE_ICON: Record<IssueTypeDto, MaterialSymbolName> = {
  BUG: ms.bug_report,
  STORY: ms.bookmark,
  TASK: ms.check_box,
  EPIC: ms.bolt,
  SUBTASK: ms.subdirectory_arrow_right,
};

/** A text action in a section header ("+ Link issue", "View all"). */
export const SECTION_ACTION =
  "rounded text-[12px] font-semibold text-accent transition-colors hover:text-accent/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50";

/** A sidebar card: white, hairline, 14px corners, 20px in. */
export function SidebarCard({
  title,
  action,
  children,
  className,
}: {
  title?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-label={title}
      className={cn(
        "flex flex-col gap-3.5 rounded-[14px] border border-border bg-surface p-5",
        className,
      )}
    >
      {(title || action) && (
        <div className="-mb-0.5 flex items-center justify-between gap-2">
          {title && (
            <h2 className="text-[12px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
              {title}
            </h2>
          )}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** The value text of a Details row. */
export const DETAIL_VALUE = "text-[13px] font-medium text-foreground";
/** Stitch 10's meta column sets its values in #2E3440, a step softer. */
export const DRAWER_DETAIL_VALUE = "text-[13px] font-medium text-foreground-soft";

/**
 * A value that opens a picker. Looks like the value until hovered, so the card
 * reads as a record, not a form.
 */
// The hover ground reaches past the value on every side without making the
// row taller than Stitch 11's, so the margins cancel the padding.
export const DETAIL_TRIGGER =
  "-mx-1.5 -my-0.5 inline-flex max-w-full items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:pointer-events-none data-[state=open]:bg-surface-sunken";

/**
 * The title tile: the type's colour at a tint, the icon in its ink. The page
 * (Stitch 11) draws a lucide glyph on a bare tile; the drawer (Stitch 10) a
 * Material Symbol on a tile with a hairline of the same hue.
 */
const TITLE_TILE: Record<IssueTypeDto, { icon: LucideIcon; tile: string; line: string }> = {
  BUG: {
    icon: Bug,
    tile: "bg-[#FFF0F6] text-cat-pink dark:bg-cat-pink-tint",
    line: "border-[#FFDEEB] dark:border-transparent",
  },
  STORY: {
    icon: Bookmark,
    tile: "bg-cat-green-tint text-cat-green-ink",
    line: "border-[#D3F9D8] dark:border-transparent",
  },
  TASK: {
    icon: SquareCheck,
    tile: "bg-accent-tint text-brand",
    line: "border-[#D2E4F9] dark:border-transparent",
  },
  EPIC: {
    icon: Zap,
    tile: "bg-cat-violet-tint text-cat-violet",
    line: "border-[#E5DBFF] dark:border-transparent",
  },
  SUBTASK: {
    icon: CornerDownRight,
    tile: "bg-cat-cyan-tint text-cat-cyan-ink",
    line: "border-[#C5F6FA] dark:border-transparent",
  },
};

export function TypeTile({
  type,
  surface = "page",
}: {
  type: IssueTypeDto;
  surface?: "page" | "drawer";
}) {
  const { icon: Icon, tile, line } = TITLE_TILE[type];
  if (surface === "drawer") {
    return (
      <span
        className={cn(
          "mt-px flex size-8 min-w-8 items-center justify-center rounded-lg border",
          tile,
          line,
        )}
      >
        <MaterialSymbol name={DRAWER_TYPE_ICON[type]} size={20} />
      </span>
    );
  }
  return (
    <span
      className={cn("flex size-9 min-w-9 items-center justify-center rounded-lg", tile)}
    >
      <Icon className="size-5" strokeWidth={2} aria-hidden />
    </span>
  );
}

/** "1.8 MB": decimal steps, as the upload limit is quoted. */
export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}
