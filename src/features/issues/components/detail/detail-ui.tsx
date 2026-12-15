import {
  Bookmark,
  Bug,
  CornerDownRight,
  SquareCheck,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/shared/lib/utils";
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

/** A Details row: a 110px label, then the value. */
export function DetailRow({
  label,
  children,
  align = "center",
}: {
  label: string;
  children: React.ReactNode;
  /** `start` for values that can wrap onto a second line (labels). */
  align?: "center" | "start";
}) {
  return (
    <div
      className={cn(
        "flex min-h-[26px] gap-0",
        align === "center" ? "items-center" : "items-start",
      )}
    >
      <span
        className={cn(
          "w-[110px] min-w-[110px] text-[12px] text-muted-foreground",
          align === "start" && "pt-1",
        )}
      >
        {label}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** The value text of a Details row. */
export const DETAIL_VALUE = "text-[13px] font-medium text-foreground";

/**
 * A value that opens a picker. Looks like the value until hovered, so the card
 * reads as a record, not a form.
 */
export const DETAIL_TRIGGER =
  "-mx-1.5 inline-flex max-w-full items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:pointer-events-none data-[state=open]:bg-surface-sunken";

/** The title tile: the type's colour at a tint, the icon in its ink (Stitch 11). */
const TITLE_TILE: Record<IssueTypeDto, { icon: LucideIcon; tile: string }> = {
  BUG: { icon: Bug, tile: "bg-cat-pink-tint text-cat-pink" },
  STORY: { icon: Bookmark, tile: "bg-cat-green-tint text-cat-green-ink" },
  TASK: { icon: SquareCheck, tile: "bg-accent-tint text-brand" },
  EPIC: { icon: Zap, tile: "bg-cat-violet-tint text-cat-violet" },
  SUBTASK: { icon: CornerDownRight, tile: "bg-cat-cyan-tint text-cat-cyan-ink" },
};

export function TypeTile({
  type,
  className,
}: {
  type: IssueTypeDto;
  className?: string;
}) {
  const { icon: Icon, tile } = TITLE_TILE[type];
  return (
    <span
      className={cn(
        "flex size-9 min-w-9 items-center justify-center rounded-lg",
        tile,
        className,
      )}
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
