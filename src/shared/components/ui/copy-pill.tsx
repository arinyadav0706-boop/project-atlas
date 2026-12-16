"use client";

import { useEffect, useState } from "react";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";

/**
 * Stitch 25f/25g's "Copy" pill. It reads "Copied ✓" for 1.2s, in place, so
 * the person can see it worked without a toast covering the field.
 */
export function CopyPill({
  value,
  label,
  className,
}: {
  value: string;
  /** What is copied, for the accessible name: "Copy webhook URL". */
  label: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1200);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      aria-label={`Copy ${label}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
        } catch {
          toast.error("Couldn't copy — select the text and copy it yourself.");
        }
      }}
      className={cn(
        "shrink-0 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
        className,
      )}
    >
      <span aria-live="polite">{copied ? "Copied ✓" : "Copy"}</span>
    </button>
  );
}
