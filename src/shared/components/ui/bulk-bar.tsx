import * as React from "react";
import { X } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/lib/utils";

/**
 * The bar that floats at the bottom while rows are selected.
 *
 * Sticky, so a selection made at the top of a long list can still be acted on
 * after scrolling. What it can do comes from the caller.
 */
export function BulkBar({
  count,
  onClear,
  busy = false,
  children,
  trailing,
  className,
}: {
  count: number;
  onClear: () => void;
  busy?: boolean;
  children: React.ReactNode;
  /** The action that applies the choices. */
  trailing?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role="region"
      aria-label="Bulk actions"
      className={cn(
        "sticky bottom-4 z-20 mx-auto mt-4 flex w-fit max-w-full flex-wrap items-center gap-2 rounded-card border border-border bg-popover px-4 py-2.5 shadow-pop",
        "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2",
        className,
      )}
    >
      <span
        className="text-control font-semibold tabular-nums text-foreground"
        aria-live="polite"
      >
        {count} selected
      </span>
      <span className="mx-1 h-5 w-px bg-border" aria-hidden />
      {children}
      <div className="ml-2 flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onClear} disabled={busy}>
          <X className="size-3.5" aria-hidden />
          Clear
        </Button>
        {trailing}
      </div>
    </div>
  );
}
