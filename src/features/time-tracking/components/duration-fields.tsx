"use client";

import type { Ref } from "react";
import { Input } from "@/shared/components/ui/input";
import { cn } from "@/shared/lib/utils";

// Two number fields (Hours + Minutes) — structured duration entry, no free-text
// parsing, and still allows odd values like 9m (a 15-min dropdown wouldn't).
// Reused by the estimate editor and the create-issue estimate (ADR-0030); the
// Time tab's log form takes one typed duration instead (Stitch 10c).
export function DurationFields({
  hours,
  minutes,
  onHours,
  onMinutes,
  idPrefix,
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
