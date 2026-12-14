import * as React from "react";
import { cn } from "@/shared/lib/utils";

// A headline number with its label and a tinted icon tile.
//
// The colour belongs to the icon tile only (DESIGN.md): the number stays ink,
// so a row of tiles reads as numbers rather than as a paint chart.
const TONES = {
  neutral: "bg-muted text-muted-foreground",
  accent: "bg-cat-blue-tint text-cat-blue",
  success: "bg-success-tint text-success-ink",
  warning: "bg-warning-tint text-warning-ink",
  danger: "bg-danger-tint text-danger-ink",
  blue: "bg-cat-blue-tint text-cat-blue",
  orange: "bg-cat-orange-tint text-cat-orange",
  violet: "bg-cat-violet-tint text-cat-violet",
  green: "bg-cat-green-tint text-cat-green-ink",
  rose: "bg-cat-pink-tint text-cat-pink",
  cyan: "bg-cat-cyan-tint text-cat-cyan-ink",
} as const;

export type StatTone = keyof typeof TONES;

export function StatTile({
  label,
  value,
  icon,
  tone = "neutral",
  delta,
  hint,
  className,
}: {
  label: string;
  /** Pre-formatted. The tile does not know whether this is hours or people. */
  value: React.ReactNode;
  icon?: React.ReactNode;
  tone?: StatTone;
  /**
   * Change against an earlier period. Omit it entirely when there is nothing
   * truthful to show — a tile with no delta is honest, a tile showing "↑0" or
   * an invented baseline is not.
   */
  delta?: { value: string; direction: "up" | "down" | "flat"; label: string };
  /** One line of context under the number ("+2 in review"). Not a trend. */
  hint?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-h-[120px] flex-col rounded-card border border-border bg-surface px-5 py-4 shadow-card",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="pt-1 text-control font-medium text-foreground-soft">{label}</p>
        {icon && (
          <span
            aria-hidden
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-menu [&>svg]:size-5",
              TONES[tone],
            )}
          >
            {icon}
          </span>
        )}
      </div>

      <p className="mt-auto text-kpi tabular-nums text-foreground">{value}</p>

      {hint && <p className="text-meta text-muted-foreground">{hint}</p>}

      {delta && (
        <p className="flex items-center gap-1 text-meta text-muted-foreground">
          {/* Not coloured: more open issues is not automatically bad. */}
          <span className="font-medium text-foreground">
            {delta.direction === "up" ? "↑" : delta.direction === "down" ? "↓" : "→"} {delta.value}
          </span>
          {delta.label}
        </p>
      )}
    </div>
  );
}
