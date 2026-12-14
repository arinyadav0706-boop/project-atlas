import * as React from "react";
import { cn } from "@/shared/lib/utils";

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      "min-h-[80px] w-full rounded-field border border-border bg-surface px-3 py-2 text-body text-foreground transition-colors duration-150 hover:border-border-strong",
      "placeholder:text-muted-foreground",
      "focus-visible:outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-focus/30",
      "aria-[invalid=true]:border-destructive",
      "disabled:cursor-not-allowed disabled:opacity-50",
      className,
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export { Textarea };
