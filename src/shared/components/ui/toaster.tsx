"use client";

import { Check, CircleAlert, Info, TriangleAlert } from "lucide-react";
import { Toaster as Sonner } from "sonner";
import { cn } from "@/shared/lib/utils";

// White cards at the bottom right with a status bar on the left (DESIGN.md).
// How long each stays is set in shared/lib/toast.ts.

function Icon({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full [&>svg]:size-4",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Toaster() {
  return (
    <Sonner
      position="bottom-right"
      closeButton
      gap={10}
      icons={{
        success: (
          <Icon className="bg-success-tint text-success-ink">
            <Check strokeWidth={2.5} />
          </Icon>
        ),
        warning: (
          <Icon className="bg-warning-tint text-warning-ink">
            <TriangleAlert />
          </Icon>
        ),
        error: (
          <Icon className="bg-danger-tint text-danger-ink">
            <CircleAlert />
          </Icon>
        ),
        info: (
          <Icon className="bg-accent-tint text-accent">
            <Info />
          </Icon>
        ),
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex w-full items-start gap-3 overflow-hidden rounded-card border border-border bg-popover py-3.5 pl-4 pr-10 font-sans text-control text-foreground shadow-pop before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-neutral",
          content: "min-w-0 flex-1 self-center",
          title: "break-words font-medium",
          description: "mt-0.5 whitespace-pre-line break-words text-muted-foreground",
          actionButton:
            "shrink-0 self-center rounded-control px-1 font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
          closeButton:
            "!left-auto !right-2.5 !top-3.5 !transform-none !border-0 !bg-transparent !text-muted-foreground hover:!text-foreground",
          success: "before:!bg-success",
          warning: "before:!bg-warning",
          error: "before:!bg-danger",
          info: "before:!bg-brand",
        },
      }}
    />
  );
}
