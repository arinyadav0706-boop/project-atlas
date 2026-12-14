import * as React from "react";
import { cn } from "@/shared/lib/utils";

// The "nothing here" state, as one component so every surface says it the same
// way: an icon, one sentence on the situation, one line on what will fill it,
// and at most one action.
//
// The icon sits in a tinted rounded square rather than being a large grey
// glyph: an oversized outline icon reads as a broken image.
const TILES = {
  blue: "bg-cat-blue-tint text-cat-blue",
  orange: "bg-cat-orange-tint text-cat-orange",
  violet: "bg-cat-violet-tint text-cat-violet",
  green: "bg-cat-green-tint text-cat-green-ink",
  pink: "bg-cat-pink-tint text-cat-pink",
  cyan: "bg-cat-cyan-tint text-cat-cyan-ink",
  danger: "bg-danger-tint text-danger",
} as const;

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  tone = "blue",
  compact = false,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  tone?: keyof typeof TILES;
  /** For empty states inside a small card, where the full version would dominate. */
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        compact ? "gap-2 py-8" : "gap-4 py-14",
        className,
      )}
    >
      {icon && (
        <span
          aria-hidden
          className={cn(
            "flex items-center justify-center rounded-card",
            TILES[tone],
            compact ? "size-10 [&>svg]:size-5" : "size-14 [&>svg]:size-7",
          )}
        >
          {icon}
        </span>
      )}
      <div className="space-y-1.5">
        <p className={cn("font-semibold text-foreground", compact ? "text-body" : "text-base")}>
          {title}
        </p>
        {description && (
          <p className="mx-auto max-w-[42ch] text-control text-muted-foreground">{description}</p>
        )}
      </div>
      {action && <div>{action}</div>}
    </div>
  );
}
