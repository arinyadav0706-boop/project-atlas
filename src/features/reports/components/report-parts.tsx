import type { ReactNode } from "react";
import Link from "next/link";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import type { MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import { cn } from "@/shared/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import type {
  BurndownData,
  CycleTimeData,
  StatusBreakdownData,
  VelocityData,
} from "@/features/reports/types/report.types";
import {
  averageVelocity,
  cycleTimeText,
  openIssues,
  sprintProgress,
  weekdayDate,
} from "@/features/reports/lib/report-kpis";

// Stitch 16 building blocks with no client state: the card shell, the empty
// state, the KPI strip and the cycle-time stat.

export const PANEL = "rounded-card border border-border bg-surface shadow-card";

export function ReportPanel({
  id,
  title,
  titleExtra,
  actions,
  children,
  footer,
  className,
}: {
  id: string;
  title: string;
  titleExtra?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <section aria-labelledby={id} className={cn(PANEL, "flex min-w-0 flex-col px-5 py-4", className)}>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-2.5">
          <h2 id={id} className="text-[15px] font-semibold text-foreground">
            {title}
          </h2>
          {titleExtra}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
      {footer}
    </section>
  );
}

/**
 * Stitch 16's "⋯" on a report card. Its one action opens the project's Issues
 * list on the card's own question (11_reports UI), through the list's existing
 * URL filters.
 */
export function CardMenu({
  card,
  items,
}: {
  card: string;
  /** Each opens the Issues list on a question the card answers. */
  items: { label: string; href: string }[];
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${card} options`}
        className="flex size-7 items-center justify-center rounded-lg text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <MaterialSymbol name={ms.more_horiz_opsz24} size={18} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((item) => (
          <DropdownMenuItem key={item.href} asChild>
            <Link href={item.href}>{item.label}</Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type Tone = "blue" | "violet" | "orange" | "green";

const TILE: Record<Tone, string> = {
  blue: "bg-cat-blue-tint text-cat-blue",
  violet: "bg-cat-violet-tint text-cat-violet",
  orange: "bg-cat-orange-tint text-cat-orange",
  green: "bg-cat-green-tint text-cat-green",
};

/** Stitch 16b: an icon tile, a title and one sentence, centred in the card. */
export function ReportEmpty({
  icon,
  tone,
  title,
  children,
}: {
  icon: MaterialSymbolName;
  tone: Tone;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center p-4 text-center">
      <span className={cn("flex size-14 items-center justify-center rounded-2xl", TILE[tone])}>
        <MaterialSymbol name={icon} size={28} />
      </span>
      <p className="mt-3 text-[14px] font-semibold text-foreground">{title}</p>
      <p className="mt-1 max-w-[320px] text-[12px] leading-[1.45] text-muted-foreground">{children}</p>
    </div>
  );
}

function Kpi({
  icon,
  tone,
  label,
  value,
  children,
}: {
  icon: MaterialSymbolName;
  tone: Tone;
  label: string;
  value: string | null;
  children: ReactNode;
}) {
  return (
    <div className={cn(PANEL, "flex min-h-[120px] items-center gap-3.5 px-4 py-3.5")}>
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", TILE[tone])}>
        <MaterialSymbol name={icon} size={20} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <span className="truncate text-xs font-medium leading-[1.2] text-muted-foreground">{label}</span>
        <span className="mb-1 mt-[3px] text-[28px] font-semibold leading-[1.15] text-foreground tabular-nums">
          {/* No data is a dash, never a zero (rule 6). */}
          {value ?? "—"}
        </span>
        {children}
      </div>
    </div>
  );
}

const SUB = "truncate text-[11px] text-muted-foreground tabular-nums";

/** 11_reports BR-7: every tile is read from a report on the page. */
export function KpiStrip({
  burndown,
  burndownIssues,
  velocity,
  cycleTime,
  status,
}: {
  burndown: BurndownData;
  burndownIssues?: BurndownData;
  velocity: VelocityData;
  cycleTime: CycleTimeData;
  status: StatusBreakdownData;
}) {
  const progress = sprintProgress(burndown, burndownIssues);
  const avg = averageVelocity(velocity);
  const open = openIssues(status);
  const unit = progress.unit === "points" ? "pts" : "issues";

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi
        icon={ms.bolt_fill1_opsz24}
        tone="blue"
        label={progress.sprintName ? `${progress.sprintName} progress` : "Sprint progress"}
        value={progress.percent === null ? null : `${progress.percent}%`}
      >
        <div className="flex items-center gap-2">
          <span className={cn(SUB, "shrink-0")}>
            {progress.percent !== null
              ? `${progress.done} of ${progress.scope} ${unit} done`
              : progress.startsOn
                ? `Starts ${weekdayDate(progress.startsOn)}`
                : progress.sprintName
                  ? "Nothing to measure yet"
                  : "No sprint yet"}
          </span>
          {progress.sprintName && (
            <span className="h-[5px] min-w-8 flex-1 overflow-hidden rounded-full bg-cat-blue-tint" aria-hidden>
              <span
                className="block h-full rounded-full bg-cat-blue"
                style={{ width: `${progress.percent ?? 0}%` }}
              />
            </span>
          )}
        </div>
      </Kpi>
      <Kpi
        icon={ms.speed_fill1_opsz24}
        tone="violet"
        label="Average velocity"
        value={avg.points === null ? null : `${avg.points} pts`}
      >
        <span className={SUB}>
          {avg.sprints === 0
            ? "after your first completed sprint"
            : avg.sprints === 1
              ? "last completed sprint"
              : `last ${avg.sprints} completed sprints`}
        </span>
      </Kpi>
      <Kpi icon={ms.timelapse_fill1_opsz24} tone="orange" label="Cycle time" value={cycleTimeText(cycleTime)}>
        <span className={SUB}>
          {cycleTime.averageDays === null
            ? cycleTime.doneCount > 0
              ? `none of ${cycleTime.doneCount} done issues went through In Progress`
              : `no issues done in the last ${cycleTime.windowDays} days`
            : `mean · median ${cycleTime.medianDays} d · 85% ≤ ${cycleTime.p85Days} d · ${cycleTime.sampleSize} ${cycleTime.sampleSize === 1 ? "issue" : "issues"}`}
        </span>
      </Kpi>
      <Kpi icon={ms.task_alt_fill1_opsz24} tone="green" label="Open issues" value={open.open.toLocaleString("en-US")}>
        <span className={SUB}>
          of {open.total.toLocaleString("en-US")} · {open.done.toLocaleString("en-US")} done
        </span>
      </Kpi>
    </div>
  );
}

const RING = 2 * Math.PI * 68;

/** A single number is not a chart (ADR-0036): an SVG ring around a stat. */
export function CycleTimeCard({
  data,
  projectId,
  className,
}: {
  data: CycleTimeData;
  projectId: string;
  className?: string;
}) {
  const empty = data.averageDays === null;
  const unmeasured = data.doneCount - data.sampleSize;
  return (
    <ReportPanel
      id="report-cycle-time"
      title="Cycle time"
      className={className}
      // The list is the window's finished issues, the same days and the same
      // "Done now" rule (RP-5); the measured sample is those with a start.
      actions={
        <CardMenu
          card="Cycle time"
          items={[
            {
              label:
                `Open the ${data.doneCount} ${data.doneCount === 1 ? "issue" : "issues"} done in the last ${data.windowDays} days` +
                (unmeasured > 0 ? ` (${data.sampleSize} measured)` : ""),
              href: `/projects/${projectId}/issues?completedFrom=${data.completedFrom}&completedTo=${data.completedTo}&sort=UPDATED_DESC&group=none`,
            },
          ]}
        />
      }
      footer={
        <p className="mt-2 text-[11px] text-muted-foreground">
          Last {data.windowDays} days · first In Progress → last Done · issues Done now
          {unmeasured > 0 &&
            ` · ${unmeasured} done ${unmeasured === 1 ? "issue" : "issues"} skipped In Progress`}
        </p>
      }
    >
      <div className="flex flex-1 flex-col items-center justify-center py-4 text-center">
        <div className="relative mb-4 size-[160px]">
          <svg viewBox="0 0 160 160" className="size-full" aria-hidden>
            {empty ? (
              <circle cx="80" cy="80" r="68" fill="none" strokeWidth="12" className="stroke-border" />
            ) : (
              <>
                {/* Stitch's tinted track under the full arc. */}
                <circle cx="80" cy="80" r="68" fill="none" strokeWidth="12" className="stroke-cat-orange/[0.14]" />
                <circle
                  cx="80"
                  cy="80"
                  r="68"
                  fill="none"
                  strokeWidth="12"
                  className="stroke-cat-orange"
                  strokeDasharray={RING}
                />
              </>
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span
              className={cn(
                "text-[36px] font-semibold leading-[1.05] tabular-nums",
                empty ? "text-muted-foreground" : "text-foreground",
              )}
            >
              {empty ? "—" : data.averageDays}
            </span>
            {!empty && (
              <span className="text-[13px] font-medium text-muted-foreground">
                {data.averageDays === 1 ? "day" : "days"}
              </span>
            )}
          </div>
        </div>
        <p className="text-[13px] font-medium text-foreground">
          {empty ? "Not enough data" : "Average In Progress → Done"}
        </p>
        {!empty && (
          <p className="mt-0.5 text-xs font-medium text-foreground-soft tabular-nums">
            Median {data.medianDays} {data.medianDays === 1 ? "day" : "days"} · 85% within {data.p85Days}{" "}
            {data.p85Days === 1 ? "day" : "days"}
          </p>
        )}
        <p className="mt-0.5 text-xs text-muted-foreground">
          {empty
            ? data.doneCount > 0
              ? // Done, but never recorded in In Progress: the honest reason
                // the ring is empty, not "nothing happened".
                `${data.doneCount} ${data.doneCount === 1 ? "issue" : "issues"} reached Done in the last ${data.windowDays} days, but none has a recorded move into In Progress — they went straight from To do, or before status history was kept.`
              : `No issues reached Done in the last ${data.windowDays} days.`
            : `based on ${data.sampleSize} ${data.sampleSize === 1 ? "issue" : "issues"} done in the last ${data.windowDays} days`}
        </p>
      </div>
    </ReportPanel>
  );
}
