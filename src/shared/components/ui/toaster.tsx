"use client";

import { Check, Info, TriangleAlert, X } from "lucide-react";
import { Toaster as Sonner } from "sonner";

// White cards at the bottom right with a status bar on the left (DESIGN.md).
// How long each stays is set in shared/lib/toast.ts.

const ICON = "[&_[data-icon]]";

export function Toaster() {
  return (
    <Sonner
      position="bottom-right"
      closeButton
      gap={10}
      icons={{
        success: <Check className="size-4" strokeWidth={2.5} />,
        warning: <TriangleAlert className="size-4" />,
        error: <X className="size-4" strokeWidth={2.5} />,
        info: <Info className="size-4" />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast: `flex w-full items-start gap-3 overflow-hidden rounded-card border border-border bg-popover py-3.5 pl-4 pr-10 font-sans text-control text-foreground shadow-pop before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-neutral ${ICON}:flex ${ICON}:size-7 ${ICON}:shrink-0 ${ICON}:items-center ${ICON}:justify-center ${ICON}:rounded-full`,
          content: "min-w-0 flex-1 self-center",
          title: "break-words font-medium",
          description: "mt-0.5 whitespace-pre-line break-words text-muted-foreground",
          actionButton:
            "shrink-0 self-center rounded-control px-1 font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
          closeButton:
            "!left-auto !right-2.5 !top-3 !transform-none !border-0 !bg-transparent !text-muted-foreground hover:!text-foreground",
          success: `before:!bg-success ${ICON}:bg-success-tint ${ICON}:text-success-ink`,
          warning: `before:!bg-warning ${ICON}:bg-warning-tint ${ICON}:text-warning-ink`,
          error: `before:!bg-danger ${ICON}:bg-danger-tint ${ICON}:text-danger-ink`,
          info: `before:!bg-brand ${ICON}:bg-accent-tint ${ICON}:text-accent`,
        },
      }}
    />
  );
}
