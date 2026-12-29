"use client";

import type { ComponentProps } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";

// The bell's face. One for the plain button the page draws first and the
// Radix trigger that replaces it (PERF-19), so the swap can't be seen.
export function NotificationBellButton({ unread, ...props }: ComponentProps<"button"> & { unread: number }) {
  return (
    <button
      aria-label={`Notifications${unread > 0 ? ` (${unread} unread)` : ""}`}
      className="relative flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-sunken hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      {...props}
    >
      <MaterialSymbol name={ms.notifications} size={20} />
      {/* A dot, as Stitch draws it; the number is in the label. */}
      {unread > 0 && <span className="absolute right-2 top-2 size-1.5 rounded-full bg-brand" />}
    </button>
  );
}
