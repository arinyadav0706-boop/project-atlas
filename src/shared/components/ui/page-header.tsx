import * as React from "react";
import { cn } from "@/shared/lib/utils";

export function PageHeader({
  icon,
  title,
  subtitle,
  actions,
  compact = false,
  className,
}: {
  icon?: React.ReactNode;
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
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-menu bg-accent-tint text-brand [&>svg]:h-5 [&>svg]:w-5">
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
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
