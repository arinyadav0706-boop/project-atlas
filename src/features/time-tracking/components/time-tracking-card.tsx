"use client";

import { useId } from "react";
import { cn } from "@/shared/lib/utils";
import { formatDuration } from "@/features/time-tracking/lib/duration";
import { summaryView } from "@/features/time-tracking/lib/summary";
import { useTimeTracking } from "@/features/time-tracking/components/time-tracking-provider";
import { EstimateEditor } from "@/features/time-tracking/components/estimate-editor";
import { UsageBar } from "@/features/time-tracking/components/usage-bar";

// The issue page's sidebar card (Stitch 11, "Card 2: Time tracking"). Needs a
// <TimeTrackingProvider>. "+ Log time" asks the Time tab to focus its form, then
// calls `onLogTime` so the page can switch to that tab.
export function TimeTrackingCard({
  onLogTime,
  className,
}: {
  onLogTime: () => void;
  className?: string;
}) {
  const { summary, canLog, requestLogFormFocus } = useTimeTracking();
  const titleId = useId();
  const view = summaryView(summary);
  const { estimateMinutes, loggedMinutes, remainingMinutes } = summary;

  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        "flex flex-col gap-3.5 rounded-card border border-border bg-surface p-5",
        className,
      )}
    >
      <div className="flex items-center justify-between">
        <h2
          id={titleId}
          className="text-[12px] font-bold uppercase leading-4 tracking-[0.06em] text-muted-foreground"
        >
          Time tracking
        </h2>
        <EstimateEditor className="text-[12px] font-semibold" />
      </div>

      <dl className="flex items-center justify-between gap-3">
        <Stat
          label="Estimate"
          value={estimateMinutes === null ? "—" : formatDuration(estimateMinutes)}
        />
        <Stat label="Logged" value={formatDuration(loggedMinutes)} tone="logged" />
        <Stat
          label={view.over ? "Over by" : "Remaining"}
          value={
            remainingMinutes === null ? "—" : formatDuration(Math.abs(remainingMinutes))
          }
          tone={view.over ? "over" : "plain"}
        />
      </dl>

      <UsageBar view={view} className="rounded-full" fillClassName="rounded-full" />

      <div className="flex items-center justify-between text-micro text-muted-foreground">
        <Caption view={view} />
      </div>

      {canLog && (
        <button
          type="button"
          onClick={() => {
            requestLogFormFocus();
            onLogTime();
          }}
          className="mt-1 flex h-9 w-full items-center justify-center gap-1.5 rounded-control border border-border bg-surface text-[13px] font-semibold text-accent transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {/* Stitch 11 writes the plus; the accessible name stays "Log time". */}
          <span aria-hidden>+</span>
          Log time
        </button>
      )}
    </section>
  );
}

function Stat({
  label,
  value,
  tone = "plain",
}: {
  label: string;
  value: string;
  tone?: "plain" | "logged" | "over";
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-[12px] leading-4 text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "whitespace-nowrap text-[18px] font-semibold leading-[27px]",
          tone === "plain" && "text-foreground",
          tone === "logged" && "text-accent",
          tone === "over" && "text-danger-ink",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

function Caption({ view }: { view: ReturnType<typeof summaryView> }) {
  if (!view.hasEstimate) return <span>No estimate set</span>;
  return (
    <>
      <span className={cn(view.over && "font-medium text-danger-ink")}>
        {view.usedPercent}% of estimate used
      </span>
      <span>{view.over ? "Over estimate" : `${view.leftPercent}% left`}</span>
    </>
  );
}
