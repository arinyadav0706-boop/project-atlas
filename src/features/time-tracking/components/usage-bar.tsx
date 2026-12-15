import { cn } from "@/shared/lib/utils";
import type { SummaryView } from "@/features/time-tracking/lib/summary";

// The 8px estimate bar of both Time tracking cards (Stitch 10c, 11). Over the
// estimate it fills red, so the overrun reads without the caption.
export function UsageBar({
  view,
  className,
  fillClassName,
}: {
  view: SummaryView;
  className?: string;
  fillClassName?: string;
}) {
  return (
    <div
      role="progressbar"
      aria-label="Share of the estimate used"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={view.barPercent}
      aria-valuetext={
        view.hasEstimate ? `${view.usedPercent}% of estimate used` : "No estimate set"
      }
      className={cn("flex h-2 w-full overflow-hidden bg-accent-tint", className)}
    >
      <div
        className={cn(
          "h-full transition-all duration-300",
          view.over ? "bg-destructive" : "bg-brand",
          fillClassName,
        )}
        style={{ width: `${view.barPercent}%` }}
      />
    </div>
  );
}
