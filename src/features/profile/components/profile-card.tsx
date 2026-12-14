import * as React from "react";
import { cn } from "@/shared/lib/utils";

const TONES = {
  blue: "bg-cat-blue-tint text-cat-blue",
  orange: "bg-cat-orange-tint text-cat-orange",
  violet: "bg-cat-violet-tint text-cat-violet",
} as const;

// Written out because Tailwind can't see a built class name.
const ENTER = ["", "motion-safe:delay-75", "motion-safe:delay-150"] as const;

/** One of the three cards on Profile. */
export function ProfileCard({
  title,
  icon,
  tone,
  order,
  action,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  tone: keyof typeof TONES;
  /** Its place on the page, so the cards arrive one after the other. */
  order: 0 | 1 | 2;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={cn(
        "rounded-card border border-border bg-surface p-5 shadow-card",
        "motion-safe:duration-200 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:fill-mode-backwards motion-safe:slide-in-from-bottom-2",
        ENTER[order],
      )}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span
          aria-hidden
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-menu [&>svg]:size-5",
            TONES[tone],
          )}
        >
          {icon}
        </span>
        <h2 className="text-section text-foreground">{title}</h2>
        {action && <div className="ml-auto">{action}</div>}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}
