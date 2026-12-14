import * as React from "react";
import { CircleAlert } from "lucide-react";
import { cn } from "@/shared/lib/utils";

/**
 * What is wrong with the field above it. Point the field's `aria-describedby`
 * at `id`. Renders nothing without a message.
 */
export function FieldError({
  id,
  className,
  children,
}: {
  id: string;
  className?: string;
  children?: React.ReactNode;
}) {
  if (!children) return null;
  return (
    <p
      id={id}
      role="alert"
      className={cn("mt-1.5 flex items-start gap-1.5 text-meta text-danger-ink", className)}
    >
      <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
      {children}
    </p>
  );
}
