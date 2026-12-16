"use client";

import { createContext, useContext } from "react";
import { cn } from "@/shared/lib/utils";

// The page's Details card puts each label beside its value (Stitch 11); the
// drawer's narrow meta column puts it above (Stitch 10). The rows are the same
// components in both, so the layout comes from where they are placed.
const StackedContext = createContext(false);

export function StackedDetailRows({ children }: { children: React.ReactNode }) {
  return <StackedContext.Provider value>{children}</StackedContext.Provider>;
}

/** A Details row: a 110px label then the value, or the label above it when stacked. */
export function DetailRow({
  label,
  children,
  align = "center",
  stackGap = "tight",
}: {
  label: string;
  children: React.ReactNode;
  /** `start` for values that can wrap onto a second line (labels). */
  align?: "center" | "start";
  /** Stitch 10 leaves 6px under "LABELS", above its chips; 4px elsewhere. */
  stackGap?: "tight" | "loose";
}) {
  const stacked = useContext(StackedContext);
  if (stacked) {
    return (
      <div
        className={cn("flex min-w-0 flex-col", stackGap === "loose" ? "gap-1.5" : "gap-1")}
      >
        <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
          {label}
        </span>
        <div className="min-w-0">{children}</div>
      </div>
    );
  }
  return (
    <div
      className={cn(
        "flex gap-0",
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
