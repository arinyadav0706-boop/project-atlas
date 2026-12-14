"use client";

import * as React from "react";
import { cn } from "@/shared/lib/utils";

// One of a few views or units, always visible. For a longer list use Select.
//
// A radio group, not a row of toggle buttons: exactly one option is on, and a
// screen reader should say "2 of 3". Tab reaches the group once, then the arrow
// keys move, as in a native radio group.
export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  shape = "square",
  className,
}: {
  /** What is being chosen. Read out, not shown. */
  label: string;
  value: T;
  options: readonly { value: T; label: string; count?: number }[];
  onChange: (value: T) => void;
  /** Round is for page headers, square for card headers and toolbars. */
  shape?: "square" | "round";
  className?: string;
}) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(event: React.KeyboardEvent, index: number) {
    const last = options.length - 1;
    const next =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? index === last
          ? 0
          : index + 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? index === 0
            ? last
            : index - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    onChange(options[next]!.value);
    refs.current[next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "inline-flex items-center bg-muted p-0.5",
        shape === "round" ? "rounded-full" : "rounded-control",
        className,
      )}
    >
      {options.map((option, index) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            ref={(element) => {
              refs.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 whitespace-nowrap px-3 text-control font-medium transition-colors duration-150",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
              shape === "round" ? "rounded-full" : "rounded-[6px]",
              active
                ? "bg-surface font-semibold text-foreground shadow-card dark:bg-border-strong"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
            {option.count !== undefined && (
              <span className="text-micro tabular-nums text-muted-foreground">
                {option.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
