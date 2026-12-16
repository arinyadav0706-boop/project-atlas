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
  look = "default",
  className,
}: {
  /** What is being chosen. Read out, not shown. */
  label: string;
  value: T;
  /** With an icon, the label is read out and shown on hover instead. */
  options: readonly { value: T; label: string; count?: number; icon?: React.ReactNode }[];
  onChange: (value: T) => void;
  /** Round is for page headers, square for card headers and toolbars. */
  shape?: "square" | "round";
  /** `stitch`: the 32px pills of the ported Stitch screens (05). Always round.
   *  `toolbar`: Stitch 14/15's Day · Week · Month — square, the choice tinted.
   *  `pill`: Stitch 18's By person · By week — bordered track, 3px inset. */
  look?: "default" | "stitch" | "toolbar" | "pill";
  className?: string;
}) {
  const stitch = look === "stitch";
  const toolbar = look === "toolbar";
  const pill = look === "pill";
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
        "inline-flex items-center bg-muted",
        pill ? "rounded-full border border-border p-[3px] text-[12px] font-medium" : "p-0.5",
        pill
          ? null
          : toolbar
          ? "rounded-lg border border-border text-[12px] font-medium text-muted-foreground"
          : stitch
            ? "h-8 rounded-full text-xs"
            : shape === "round"
              ? "rounded-full"
              : "rounded-control",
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
            aria-label={option.icon ? option.label : undefined}
            title={option.icon ? option.label : undefined}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
              pill
                ? cn(
                    "whitespace-nowrap rounded-full px-3.5 py-[5px] transition-colors",
                    active
                      ? "bg-surface font-semibold text-foreground shadow-[0_1px_2px_rgba(16,24,40,0.06)] dark:bg-border-strong"
                      : "text-muted-foreground hover:text-foreground",
                  )
                : toolbar
                ? cn(
                    "rounded-md px-3 py-1 transition-colors",
                    active
                      ? "bg-accent-tint font-semibold text-accent"
                      : "hover:text-foreground",
                  )
                : stitch
                  ? cn(
                      "rounded-full font-medium transition-colors",
                      option.icon
                        ? "flex size-7 items-center justify-center [&>svg]:size-3.5"
                        : "whitespace-nowrap px-3 py-1",
                      active
                        ? "bg-surface text-foreground shadow-sm dark:bg-border-strong"
                        : "text-muted-foreground hover:text-foreground",
                    )
                  : cn(
                      "inline-flex h-7 items-center gap-1.5 whitespace-nowrap text-control font-medium transition-colors duration-150",
                      option.icon ? "px-2 [&>svg]:size-4" : "px-3",
                      shape === "round" ? "rounded-full" : "rounded-[6px]",
                      active
                        ? "bg-surface font-semibold text-foreground shadow-card dark:bg-border-strong"
                        : "text-muted-foreground hover:text-foreground",
                    ),
            )}
          >
            {option.icon ?? option.label}
            {option.count !== undefined && (
              <>
                {/* Stitch 05 puts the space before the count's span; screen
                    readers need it too, or they run the two together. */}{" "}
                <span
                  className={cn(
                    "tabular-nums",
                    stitch ? cn("ml-0.5", active && "text-muted-foreground dark:text-foreground-soft") : cn("text-micro", active && "text-foreground-soft"),
                  )}
                >
                  {option.count.toLocaleString()}
                </span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
