import * as React from "react";
import { cn } from "@/shared/lib/utils";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  inputSize?: "sm" | "default" | "lg";
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, inputSize = "default", ...props }, ref) => (
    <input
      type={type}
      ref={ref}
      className={cn(
        "w-full rounded-field border border-border bg-surface text-foreground transition-colors duration-150 hover:border-border-strong",
        "placeholder:text-muted-foreground",
        "focus-visible:outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-focus/30",
        "aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:ring-destructive/25",
        "disabled:cursor-not-allowed disabled:opacity-50",
        inputSize === "sm" && "h-8 px-2.5 text-control",
        inputSize === "default" && "h-9 px-3 text-control",
        inputSize === "lg" && "h-10 px-3 text-body",
        className
      )}
      {...props}
    />
  )
);
Input.displayName = "Input";

export { Input };
