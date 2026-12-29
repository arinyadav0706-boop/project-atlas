"use client";

import { cn } from "@/shared/lib/utils";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";

// Stitch 14's and 15's date field: a pale pill with "Pick date" and a calendar
// icon on the right. It stays a native date input underneath, so the keyboard,
// the browser's picker and `fill()` in tests behave as before; only the look is
// Stitch's. While empty and unfocused the native "dd/mm/yyyy" is made
// transparent and the placeholder drawn over it. The browser's own picker icon
// is stretched invisibly over the field, so a click anywhere opens the picker.

export function DateField({
  value,
  onChange,
  placeholder,
  icon,
  label,
  min,
  invalid,
  describedBy,
  tight = false,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  icon: MaterialSymbolName;
  label: string;
  min?: string;
  invalid?: boolean;
  describedBy?: string;
  /** Stitch 15's panel starts the text at 10px; Stitch 14's table at 12px. */
  tight?: boolean;
}) {
  return (
    <div className="relative flex items-center">
      <input
        type="date"
        value={value}
        min={min}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "peer relative h-8 w-full rounded-full border border-border bg-surface-sunken pr-7 text-[11px] text-foreground focus:border-brand focus:bg-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-focus",
          "[&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-auto [&::-webkit-calendar-picker-indicator]:w-auto [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0",
          !value && "[&:not(:focus)]:text-transparent",
          tight ? "pl-2.5" : "pl-3",
        )}
      />
      {!value && (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute text-[11px] text-muted-foreground peer-focus:hidden",
            tight ? "left-[11px]" : "left-[13px]",
          )}
        >
          {placeholder}
        </span>
      )}
      <MaterialSymbol
        name={icon}
        size={14}
        className="pointer-events-none absolute right-2.5 text-muted-foreground"
      />
    </div>
  );
}
