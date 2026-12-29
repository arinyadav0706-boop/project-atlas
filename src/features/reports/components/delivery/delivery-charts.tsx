"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "@/shared/lib/utils";
import { useOrgTimeZone } from "@/shared/hooks/use-org-today";
import {
  Chart,
  burndownDayLabel,
  cycleTrendOption,
  cycleTrendSummary,
  formatPerWeek,
  throughputOption,
  throughputSummary,
  type ChartTheme,
} from "@/shared/components/charts";
import { deliveryIssuesHref, type DeliveryLinkScope } from "@/features/reports/lib/delivery";
import type { DeliveryDto } from "@/features/reports/types/delivery.types";
import { CardMenu, ReportEmpty, ReportPanel } from "@/features/reports/components/report-parts";
import * as ms from "@/shared/components/icons/material-symbols.generated";

// The Delivery page's two trends (11_reports BR-10): throughput and cycle
// time per week, from the same finished issues. A bar or a point opens the
// week's finished issues; the table under them holds the same links for the
// keyboard, and every value for touch (05_UI/03 rules 3 and 11).

function weekHref(scope: DeliveryLinkScope, week: { start: string; end: string }): string {
  return deliveryIssuesHref(scope, { kind: "completed", from: week.start, to: week.end });
}

export function ThroughputCard({ data, scope, className }: { data: DeliveryDto; scope: DeliveryLinkScope; className?: string }) {
  const router = useRouter();
  // Weeks are cut on the organization's clock (ADR-0095), so the footer names
  // that zone, as the recurrence picker does, rather than a fixed UTC.
  const timeZone = useOrgTimeZone();
  const weeks = useMemo(
    () => data.weeks.map((w) => ({ label: burndownDayLabel(w.start), completed: w.completed, partial: w.partial })),
    [data.weeks],
  );
  const buildOption = useCallback((theme: ChartTheme) => throughputOption(weeks, theme), [weeks]);
  const open = useCallback(
    (index: number) => {
      const week = data.weeks[index];
      if (week) router.push(weekHref(scope, week));
    },
    [data.weeks, router, scope],
  );
  const { total, averagePerWeek } = data.throughput;
  return (
    <ReportPanel
      id="delivery-throughput"
      title="Throughput"
      className={className}
      actions={
        <CardMenu
          card="Throughput"
          items={[
            {
              label: `Open the ${total} ${total === 1 ? "issue" : "issues"} finished in these ${data.range.weeks} weeks`,
              href: weekHref(scope, { start: data.range.from, end: data.range.to }),
            },
          ]}
        />
      }
      footer={
        <p className="mt-2 text-[11px] text-muted-foreground">
          Issues reaching Done per week (Mon–Sun, {timeZone}), counted once on their latest finish
          {averagePerWeek !== null && ` · avg ${formatPerWeek(averagePerWeek)} over whole weeks`}
        </p>
      }
    >
      {total === 0 ? (
        <ReportEmpty icon={ms.bar_chart_opsz24} tone="blue" title="Nothing finished yet">
          No issue reached Done in these {data.range.weeks} weeks.
        </ReportEmpty>
      ) : (
        <div className="mt-2 flex-1">
          <Chart buildOption={buildOption} height={260} summary={throughputSummary(weeks)} onSelect={open} selectBy="column" />
        </div>
      )}
    </ReportPanel>
  );
}

export function CycleTrendCard({ data, scope, className }: { data: DeliveryDto; scope: DeliveryLinkScope; className?: string }) {
  const router = useRouter();
  const weeks = useMemo(
    () =>
      data.weeks.map((w) => ({
        label: burndownDayLabel(w.start),
        medianDays: w.medianDays,
        p85Days: w.p85Days,
        sampleSize: w.sampleSize,
        partial: w.partial,
      })),
    [data.weeks],
  );
  const buildOption = useCallback((theme: ChartTheme) => cycleTrendOption(weeks, theme), [weeks]);
  const open = useCallback(
    (index: number) => {
      const week = data.weeks[index];
      if (week) router.push(weekHref(scope, week));
    },
    [data.weeks, router, scope],
  );
  const { cycleTime } = data;
  const unmeasured = cycleTime.doneCount - cycleTime.sampleSize;
  return (
    <ReportPanel
      id="delivery-cycle-time"
      title="Cycle time"
      className={className}
      titleExtra={
        <span className="flex items-center gap-3 text-[11px] text-muted-foreground" aria-hidden>
          <span className="flex items-center gap-1">
            <span className="h-0.5 w-3.5 rounded-full bg-cat-blue" /> Median
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3.5 border-t-2 border-dashed border-cat-violet" /> 85th percentile
          </span>
        </span>
      }
      footer={
        <p className="mt-2 text-[11px] text-muted-foreground">
          First move into In Progress → last move into Done, for issues Done now, by the week they finished
          {unmeasured > 0 && ` · ${unmeasured} finished ${unmeasured === 1 ? "issue" : "issues"} never went through In Progress`}
        </p>
      }
    >
      {cycleTime.sampleSize === 0 ? (
        <ReportEmpty icon={ms.timelapse_fill1_opsz24} tone="orange" title="Not enough data">
          {cycleTime.doneCount > 0
            ? `${cycleTime.doneCount} ${cycleTime.doneCount === 1 ? "issue" : "issues"} finished, but none has a recorded move into In Progress.`
            : `No issue reached Done in these ${data.range.weeks} weeks.`}
        </ReportEmpty>
      ) : (
        <div className="mt-2 flex-1">
          <Chart buildOption={buildOption} height={260} summary={cycleTrendSummary(weeks)} onSelect={open} selectBy="column" />
        </div>
      )}
    </ReportPanel>
  );
}

const TH = "px-3 py-2 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground";
const TD = "px-3 py-2 text-right tabular-nums";

/** Every week's figures as text, with the week's list one click away. */
export function WeeksTable({ data, scope }: { data: DeliveryDto; scope: DeliveryLinkScope }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="delivery-weeks"
        className="text-[12px] font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        {open ? "Hide the weeks table" : "Show the weeks as a table"}
      </button>
      {open && (
        <div id="delivery-weeks" className="mt-2 overflow-x-auto rounded-card border border-border bg-surface">
          <table className="w-full min-w-[560px] text-[13px]">
            <caption className="sr-only">Throughput and cycle time per week</caption>
            <thead className="border-b border-border">
              <tr>
                <th scope="col" className={cn(TH, "text-left")}>Week of</th>
                <th scope="col" className={TH}>Finished</th>
                <th scope="col" className={TH}>Measured</th>
                <th scope="col" className={TH}>Median</th>
                <th scope="col" className={TH}>85th percentile</th>
                <th scope="col" className={TH}>Mean</th>
              </tr>
            </thead>
            <tbody>
              {[...data.weeks].reverse().map((w) => (
                <tr key={w.start} className="border-b border-border last:border-0">
                  <th scope="row" className="px-3 py-2 text-left font-medium text-foreground">
                    {burndownDayLabel(w.start)}
                    {w.partial && <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">so far</span>}
                  </th>
                  <td className={TD}>
                    {w.completed > 0 ? (
                      <Link href={weekHref(scope, w)} className="font-medium text-accent hover:underline">
                        {w.completed}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">0</span>
                    )}
                  </td>
                  <td className={TD}>{w.sampleSize}</td>
                  <td className={TD}>{w.medianDays === null ? "—" : `${w.medianDays} d`}</td>
                  <td className={TD}>{w.p85Days === null ? "—" : `${w.p85Days} d`}</td>
                  <td className={TD}>{w.meanDays === null ? "—" : `${w.meanDays} d`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
