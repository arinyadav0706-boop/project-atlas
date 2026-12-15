import * as React from "react";
import { cn } from "@/shared/lib/utils";

// Stitch 27's tiles: the colour's tint behind its bright, filled icon.
const TONES = {
  blue: "bg-accent-tint text-brand",
  orange: "bg-warning-tint text-cat-orange",
  violet: "bg-cat-violet-tint text-cat-violet",
} as const;

// Written out because Tailwind can't see a built class name.
const ENTER = ["", "motion-safe:delay-75", "motion-safe:delay-150"] as const;

/** One of the three cards on Profile, as Stitch 27 draws them. */
export function ProfileCard({
  title,
  icon,
  tone,
  order,
  action,
  gap = "gap-4",
  children,
}: {
  title: string;
  icon: React.ReactNode;
  tone: keyof typeof TONES;
  /** Its place on the page, so the cards arrive one after the other. */
  order: 0 | 1 | 2;
  action?: React.ReactNode;
  /** Identity is looser than the other two. */
  gap?: "gap-4" | "gap-5";
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={cn(
        "flex flex-col rounded-[14px] border border-border bg-surface p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]",
        "motion-safe:duration-200 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:fill-mode-backwards motion-safe:slide-in-from-bottom-2",
        gap,
        ENTER[order],
      )}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div
            aria-hidden
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-xl",
              TONES[tone],
            )}
          >
            {icon}
          </div>
          <h2 className="m-0 text-base font-semibold text-foreground">{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
