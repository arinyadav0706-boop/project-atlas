"use client";

import type { ComponentProps } from "react";
import { UserAvatar } from "@/shared/components/ui/avatar";

// The top bar's avatar button. One face for the plain button the page draws
// first and the Radix trigger that replaces it (PERF-19), so the swap can't
// be seen.
export function AccountButton({
  name,
  image,
  ...props
}: ComponentProps<"button"> & { name: string; image?: string | null }) {
  return (
    <button
      aria-label={`Account, ${name}`}
      className="rounded-full transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      {...props}
    >
      <UserAvatar
        name={name}
        src={image}
        own
        // Stitch 05 sets no tracking on the initials.
        className="size-8 text-xs font-semibold [&>*]:tracking-normal"
      />
    </button>
  );
}
