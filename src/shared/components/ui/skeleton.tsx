import * as React from "react";
import { cn } from "@/shared/lib/utils";

// Loading shapes (DESIGN.md, screen 28d). Each mirrors the real thing, so the
// page doesn't jump when the data arrives.

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("skeleton rounded-full", className)} {...props} />;
}

/** Says "Loading" once to a screen reader; the shapes themselves are silent. */
function LoadingRegion({
  label = "Loading",
  className,
  children,
}: {
  label?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div role="status" aria-label={label}>
      <div aria-hidden className={className}>
        {children}
      </div>
    </div>
  );
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
// Uneven on purpose: a column of equal bars reads as a broken table.
const WIDTHS = ["w-3/5", "w-4/5", "w-1/2", "w-2/3"];

const FRAME = "rounded-card border border-border bg-surface shadow-card";

function PageHeaderSkeleton() {
  return (
    <div className="flex items-center justify-between pb-5">
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 rounded-menu" />
        <div className="space-y-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-3 w-64" />
        </div>
      </div>
      <Skeleton className="h-9 w-32" />
    </div>
  );
}

function StatTilesSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {range(count).map((i) => (
        <div key={i} className={cn(FRAME, "h-[120px] p-5")}>
          <div className="flex items-center justify-between">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="size-10 rounded-menu" />
          </div>
          <Skeleton className="mt-2 h-6 w-16" />
        </div>
      ))}
    </div>
  );
}

function CardsSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {range(count).map((i) => (
        <div key={i} className={cn(FRAME, "p-5")}>
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 rounded-menu" />
            <Skeleton className={cn("h-4", WIDTHS[i % WIDTHS.length])} />
          </div>
          <Skeleton className="mt-4 h-3 w-full" />
          <Skeleton className="mt-2 h-3 w-2/3" />
        </div>
      ))}
    </div>
  );
}

function TableSkeleton({ rows = 8, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn(FRAME, "overflow-hidden", className)}>
      <div className="flex h-col-head items-center gap-4 border-b border-border bg-surface-sunken px-5">
        <Skeleton className="h-2.5 w-16" />
        <Skeleton className="h-2.5 w-24" />
        <Skeleton className="ml-auto h-2.5 w-20" />
      </div>
      {range(rows).map((i) => (
        <div
          key={i}
          className="flex h-row-comfy items-center gap-4 border-b border-border-subtle px-5 last:border-0"
        >
          <Skeleton className="h-3 w-14 shrink-0" />
          <div className="flex-1">
            <Skeleton className={cn("h-3", WIDTHS[i % WIDTHS.length])} />
          </div>
          <Skeleton className="h-5 w-20 shrink-0" />
          <Skeleton className="size-6 shrink-0" />
        </div>
      ))}
    </div>
  );
}

function ChartSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn(FRAME, "p-5", className)}>
      <Skeleton className="h-4 w-40" />
      <div className="mt-6 flex h-44 items-end gap-4">
        {["h-2/5", "h-3/5", "h-1/2", "h-4/5", "h-2/3", "h-full", "h-3/4"].map((height, i) => (
          <Skeleton key={i} className={cn("flex-1 rounded-b-none rounded-t-control", height)} />
        ))}
      </div>
    </div>
  );
}

function BoardSkeleton({ columns = 4, cards = 3 }: { columns?: number; cards?: number }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {range(columns).map((column) => (
        <div key={column} className="rounded-card bg-surface-sunken p-3">
          <Skeleton className="mb-3 h-3.5 w-24" />
          <div className="space-y-3">
            {range(cards).map((card) => (
              <div key={card} className={cn(FRAME, "p-3.5")}>
                <Skeleton className="h-3 w-full" />
                <Skeleton className={cn("mt-2 h-3", WIDTHS[(column + card) % WIDTHS.length])} />
                <div className="mt-4 flex items-center justify-between">
                  <Skeleton className="h-3 w-14" />
                  <Skeleton className="size-6" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export {
  Skeleton,
  LoadingRegion,
  PageHeaderSkeleton,
  StatTilesSkeleton,
  CardsSkeleton,
  TableSkeleton,
  ChartSkeleton,
  BoardSkeleton,
};
