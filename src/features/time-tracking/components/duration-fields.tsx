"use client";

import type { Ref } from "react";
import { Input } from "@/shared/components/ui/input";
import { cn } from "@/shared/lib/utils";

// Two number fields (Hours + Minutes) — structured duration entry, no free-text
// parsing, and still allows odd values like 9m (a 15-min dropdown wouldn't).
// Reused by the time-tracking cards and the create-issue estimate (ADR-0030).
//
// `stacked` puts a small label over each field. `inline` is the Time tab's
// form (Stitch 10c), where one "Duration" label sits above the pair and each
// field carries its unit inside it instead.
export function DurationFields({
  hours,
  minutes,
  onHours,
  onMinutes,
  idPrefix,
  layout = "stacked",
  hoursRef,
  inputClassName,
  invalid,
  describedBy,
}: {
  hours: string;
  minutes: string;
  onHours: (v: string) => void;
  onMinutes: (v: string) => void;
  idPrefix: string;
  layout?: "stacked" | "inline";
  hoursRef?: Ref<HTMLInputElement>;
  inputClassName?: string;
  invalid?: boolean;
  describedBy?: string;
}) {
  const shared = {
    type: "number",
    min: 0,
    inputMode: "numeric",
    placeholder: "0",
    "aria-invalid": invalid || undefined,
    "aria-describedby": describedBy,
  } as const;

  if (layout === "inline") {
    return (
      <div className="flex min-w-0 gap-2">
        {(
          [
            ["h", "Hours", hours, onHours, hoursRef, undefined],
            ["m", "Minutes", minutes, onMinutes, undefined, 59],
          ] as const
        ).map(([unit, label, value, onChange, ref, max]) => (
          <div key={unit} className="relative min-w-0 flex-1">
            <Input
              {...shared}
              ref={ref}
              id={`${idPrefix}-${unit}`}
              aria-label={label}
              max={max}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              className={cn("pr-7 tabular-nums", inputClassName)}
            />
            <span
              aria-hidden
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-control text-muted-foreground"
            >
              {unit}
            </span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="flex items-end gap-1.5">
      <label className="flex flex-col gap-1 text-meta text-muted-foreground">
        Hours
        <Input
          {...shared}
          ref={hoursRef}
          id={`${idPrefix}-h`}
          aria-label="Hours"
          value={hours}
          onChange={(e) => onHours(e.target.value)}
          inputSize="sm"
          className={cn("w-[72px] text-center tabular-nums", inputClassName)}
        />
      </label>
      <label className="flex flex-col gap-1 text-meta text-muted-foreground">
        Minutes
        <Input
          {...shared}
          id={`${idPrefix}-m`}
          aria-label="Minutes"
          max={59}
          value={minutes}
          onChange={(e) => onMinutes(e.target.value)}
          inputSize="sm"
          className={cn("w-[72px] text-center tabular-nums", inputClassName)}
        />
      </label>
    </div>
  );
}

// Combine the two fields into whole minutes (the minutes field may exceed 59; we
// normalize, e.g. 90m -> 1h 30m). Negative/junk clamps to 0.
export function toMinutes(hours: string, minutes: string): number {
  const h = Math.max(0, Math.floor(Number(hours) || 0));
  const m = Math.max(0, Math.floor(Number(minutes) || 0));
  return h * 60 + m;
}
