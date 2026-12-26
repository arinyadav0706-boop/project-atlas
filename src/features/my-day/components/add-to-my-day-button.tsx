"use client";

import { useCallback, useEffect, useState } from "react";
import { Sun } from "lucide-react";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";
import { myDayApi } from "@/features/my-day/api/my-day-api";
import { announceMyDay, useMyDayChanged } from "@/features/my-day/lib/my-day-events";
import type { MyDayDto } from "@/features/my-day/types/my-day.types";

// "Add to My Day" (40_my_day UI): the issue page and drawer's sun button, and
// the small one at the end of Home's My work and Upcoming rows. Pressing it
// again takes the issue out of today's plan. It always means today, in the
// organization's day (BR-2), so it sends "today" rather than a date.

/** Whether the issue is in today's plan; undefined while unknown. */
function useInMyDay(issueId: string, initial: boolean | undefined) {
  const [planned, setPlanned] = useState<boolean | undefined>(initial);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initial !== undefined) return;
    let cancelled = false;
    myDayApi
      .issueState("today", issueId)
      .then((s) => !cancelled && setPlanned(s.item !== null))
      // A side feature: without the state the button still adds.
      .catch(() => !cancelled && setPlanned(false));
    return () => {
      cancelled = true;
    };
  }, [issueId, initial]);

  useMyDayChanged(
    useCallback(
      (day: MyDayDto) => {
        if (day.date === day.today) setPlanned(day.items.some((i) => i.issue.id === issueId));
      },
      [issueId],
    ),
  );

  async function toggle() {
    setBusy(true);
    try {
      if (planned) {
        const { item } = await myDayApi.issueState("today", issueId);
        if (item) {
          announceMyDay(await myDayApi.remove("today", item.id));
          toast.success("Removed from My Day");
        } else {
          setPlanned(false);
        }
      } else {
        announceMyDay(await myDayApi.add("today", issueId));
        toast.success("Added to My Day");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't change My Day.");
    } finally {
      setBusy(false);
    }
  }

  return { planned, busy, toggle };
}

/** The 32px bar button beside Watch (issue page and drawer). */
export function AddToMyDayButton({ issueId, className }: { issueId: string; className: string }) {
  const { planned, busy, toggle } = useInMyDay(issueId, undefined);
  const label = planned ? "In My Day: remove from today's plan" : "Add to My Day";
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy || planned === undefined}
      aria-pressed={planned ?? false}
      aria-label={label}
      title={label}
      className={className}
    >
      <Sun
        aria-hidden
        className={cn("size-4", planned ? "fill-cat-orange-tint text-cat-orange-ink" : "text-muted-foreground")}
      />
    </button>
  );
}

/** The row-end button on Home lists; `planned` comes with the page. */
export function AddToMyDayRowButton({
  issueId,
  issueKey,
  planned: initial,
}: {
  issueId: string;
  issueKey: string;
  planned: boolean;
}) {
  const { planned, busy, toggle } = useInMyDay(issueId, initial);
  const label = planned ? `Remove ${issueKey} from My Day` : `Add ${issueKey} to My Day`;
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={planned ?? false}
      aria-label={label}
      title={label}
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-md transition-[colors,opacity] hover:bg-surface-sunken",
        "focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50",
        // Touch widths always show it; from sm up it appears on hover and focus,
        // and stays when the issue is planned so the row says so.
        !planned && "sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100",
      )}
    >
      <Sun
        aria-hidden
        className={cn("size-3.5", planned ? "fill-cat-orange-tint text-cat-orange-ink" : "text-muted-foreground")}
      />
    </button>
  );
}
