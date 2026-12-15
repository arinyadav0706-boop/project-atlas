"use client";

import * as React from "react";
import { cn } from "@/shared/lib/utils";

// A minimal, accessible toggle — a native button with role="switch" and
// aria-checked, so it works with keyboards and screen readers without pulling in
// another Radix dependency. Controlled: pass `checked` + `onCheckedChange`.
export interface SwitchProps extends Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  "onChange"
> {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** `sm` is Stitch 12's 36×20 toggle; the default is 44×24. */
  size?: "default" | "sm";
}

export const Switch = React.forwardRef<HTMLButtonElement, SwitchProps>(
  ({ checked, onCheckedChange, className, disabled, size = "default", ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative inline-flex shrink-0 items-center rounded-full transition-colors duration-150",
        size === "sm" ? "h-5 w-9" : "h-6 w-11",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-50",
        // The off track is 3:1 against the card, so the control can be seen (UI-48).
        checked ? "bg-brand" : "bg-control-off",
        className,
      )}
      {...props}
    >
      <span
        className={cn(
          "inline-block transform rounded-full bg-white shadow-sm transition-transform duration-150",
          size === "sm" ? "size-4" : "size-5",
          checked ? (size === "sm" ? "translate-x-[18px]" : "translate-x-[22px]") : "translate-x-0.5",
        )}
      />
    </button>
  ),
);
Switch.displayName = "Switch";
