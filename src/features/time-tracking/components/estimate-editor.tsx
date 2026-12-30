"use client";

import { useState, type SubmitEvent } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/lib/utils";
import { splitMinutes } from "@/features/time-tracking/lib/duration";
import {
  DurationFields,
  toMinutes,
} from "@/features/time-tracking/components/duration-fields";
import { useTimeTracking } from "@/features/time-tracking/components/time-tracking-provider";

// "Edit estimate" on both Time tracking cards. LEAD-only (BR-5): it renders
// nothing for anyone else, and the server refuses them regardless.
export function EstimateEditor({
  className,
  withIcon = false,
}: {
  className?: string;
  // Stitch 10c draws a pencil before the words; the sidebar card (11) doesn't.
  withIcon?: boolean;
}) {
  const { summary, saveEstimate, canSetEstimate } = useTimeTracking();
  const [open, setOpen] = useState(false);
  const [hours, setHours] = useState("");
  const [mins, setMins] = useState("");
  const [busy, setBusy] = useState(false);

  if (!canSetEstimate) return null;

  function onOpenChange(next: boolean) {
    if (next) {
      const parts =
        summary.estimateMinutes === null
          ? { hours: 0, minutes: 0 }
          : splitMinutes(summary.estimateMinutes);
      setHours(parts.hours ? String(parts.hours) : "");
      setMins(parts.minutes ? String(parts.minutes) : "");
    }
    setOpen(next);
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    const total = toMinutes(hours, mins);
    setBusy(true);
    // 0 clears the estimate rather than setting a budget of nothing.
    const ok = await saveEstimate(total > 0 ? total : null);
    setBusy(false);
    if (ok) setOpen(false);
  }

  const label = summary.estimateMinutes === null ? "Set estimate" : "Edit estimate";

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "flex items-center gap-1 rounded-sm text-accent transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
            className,
          )}
        >
          {withIcon && <MaterialSymbol name={ms.edit} size={14} />}
          <span>{label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto">
        <form onSubmit={submit} className="flex flex-col gap-3" aria-label="Estimate">
          <p className="text-label text-foreground">Estimate</p>
          <DurationFields
            idPrefix="estimate"
            hours={hours}
            minutes={mins}
            onHours={setHours}
            onMinutes={setMins}
          />
          <p className="text-micro text-muted-foreground">Leave both at 0 to clear.</p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={busy}>
              Save
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}
