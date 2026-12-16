"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";

// Stitch 18's "Platform squad · 5 people ▾": a white 34px pill that opens a
// one-choice list. Stitch's own button, with a radio menu behind it.
export function PillMenu<T extends string>({
  label,
  value,
  options,
  onChange,
  placeholder = "Choose…",
}: {
  /** What is being chosen. Read out, not shown. */
  label: string;
  value: T | null;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  placeholder?: string;
}) {
  const current = options.find((o) => o.value === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${label}: ${current?.label ?? placeholder}`}
        className="flex h-[34px] max-w-[280px] items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-[13px] font-medium text-foreground shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <span className="truncate">{current?.label ?? placeholder}</span>
        <span aria-hidden className="text-[11px] text-muted-foreground">
          ▾
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[320px] overflow-y-auto">
        <DropdownMenuRadioGroup
          value={value ?? ""}
          onValueChange={(v) => {
            const picked = options.find((o) => o.value === v);
            if (picked) onChange(picked.value);
          }}
        >
          {options.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value}>
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
