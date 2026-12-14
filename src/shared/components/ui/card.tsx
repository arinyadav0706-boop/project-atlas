import * as React from "react";
import { cn } from "@/shared/lib/utils";

// The white surface everything sits on: 14px corners, 1px border (DESIGN.md).

export const Card = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean; flush?: boolean }
>(({ className, interactive = false, flush = false, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      "rounded-card border border-border bg-surface shadow-card transition-all duration-150",
      flush && "overflow-hidden p-0",
      interactive &&
        "hover:border-border-strong hover:shadow-card-hover focus-within:ring-2 focus-within:ring-focus/30",
      className
    )}
    {...props}
  />
));
Card.displayName = "Card";

export function CardHeader({
  icon,
  title,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2.5 border-b border-border-subtle px-5 py-3", className)}>
      {icon && <span className="text-muted-foreground [&>svg]:h-4 [&>svg]:w-4">{icon}</span>}
      <h2 className="text-section text-foreground">{title}</h2>
      {action && <div className="ml-auto flex items-center gap-2">{action}</div>}
    </div>
  );
}

export function CardContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-5 py-4", className)} {...props} />;
}

export function CardRows({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("divide-y divide-border-subtle", className)} {...props} />;
}
