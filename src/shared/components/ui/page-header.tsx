import * as React from "react";
import { cn } from "@/shared/lib/utils";

// The header chip carries its area's colour and nothing else on the page does
// (DESIGN.md, Header chip).
const TONES = {
  accent: "bg-accent-tint text-brand",
  personal: "bg-muted text-foreground-soft",
} as const;

export function PageHeader({
  icon,
  tone = "accent",
  title,
  subtitle,
  actions,
  compact = false,
  className,
}: {
  icon?: React.ReactNode;
  tone?: keyof typeof TONES;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3",
        !compact ? "pb-4" : "pb-2",
        className
      )}
    >
      <div className="flex items-center gap-3 min-w-0">
        {icon && (
          <span
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-menu [&>svg]:h-5 [&>svg]:w-5",
              TONES[tone],
            )}
          >
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <h1
            className={cn(
              "text-foreground",
              compact ? "text-section" : "text-page-title"
            )}
          >
            {title}
          </h1>
          {subtitle && (
            <p className="mt-0.5 truncate text-control text-muted-foreground">{subtitle}</p>
          )}
        </div>
      </div>
      {actions && (
        <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{actions}</div>
      )}
    </div>
  );
}
