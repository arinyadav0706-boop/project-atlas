"use client";

import { useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  Chart,
  burndownDayLabel,
  cycleTrendOption,
  cycleTrendSummary,
  formatDays,
  formatPerWeek,
  throughputOption,
  throughputSummary,
  type ChartTheme,
} from "@/shared/components/charts";
import {
  OPEN_STATUSES,
  deliveryIssuesHref,
  type DeliveryLinkScope,
  type DeliveryRowScope,
  type RollupCounts,
  type TeamKey,
} from "@/features/reports/lib/delivery";
import type { DeliveryTeamRowDto } from "@/features/reports/types/delivery.types";
import { deliveryPageHref } from "@/features/dashboards/lib/delivery-widget";
import type { DashboardWidgetDto, DeliveryWidgetDataDto } from "@/features/dashboards/types/dashboard.types";

// A delivery card's body (25_dashboards BR-15, ADR-0097): the Delivery page's
// charts and rollup at card size, from the page's own figures. Loaded only
// when a dashboard has one of these cards, so the chart code and the delivery
// arithmetic stay out of the Dashboards page's first load.
//
// Every number links where the Delivery page links it (`deliveryIssuesHref`
// with the report's own filters). Canvas bars aren't focusable, so each chart
// is one tab stop whose arrow keys walk its weeks and whose Enter opens one
// (`selectLabels`, DSH-3); the headline number opens the whole range and
// "Delivery" the page with its weeks table (05_UI/03 rules 10 and 11).

const CHART_HEIGHT = 150;

function weekHref(scope: DeliveryLinkScope, week: { start: string; end: string }): string {
  // Never null: only the rollup's "No team" row has no list.
  return deliveryIssuesHref(scope, { kind: "completed", from: week.start, to: week.end })!;
}

function Headline({
  value,
  href,
  label,
  children,
  pageHref,
}: {
  value: string | null;
  href: string;
  label: string;
  children: React.ReactNode;
  pageHref: string;
}) {
  return (
    <div className="flex items-end justify-between gap-3">
      <p className="flex min-w-0 items-baseline gap-2">
        {value === null ? (
          <span className="text-[28px] font-semibold leading-none tabular-nums text-foreground">—</span>
        ) : (
          <Link
            href={href}
            aria-label={`${value} ${label} — open these issues`}
            className="rounded text-[28px] font-semibold leading-none tabular-nums text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {value}
          </Link>
        )}
        <span className="truncate text-[12px] text-muted-foreground tabular-nums">{children}</span>
      </p>
      <Link
        href={pageHref}
        aria-label="Open the Delivery page with these filters"
        className="inline-flex shrink-0 items-center gap-0.5 rounded text-[12px] font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        Delivery
        <MaterialSymbol name={ms.chevron_right} size={16} />
      </Link>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-6 text-center text-[13px] text-muted-foreground">{children}</p>;
}

export default function DeliveryWidgetBody({
  widget,
  data,
}: {
  widget: DashboardWidgetDto;
  data: DeliveryWidgetDataDto;
}) {
  const scope: DeliveryLinkScope = useMemo(() => ({ ...data.filters }), [data.filters]);
  const pageHref = deliveryPageHref({ weeks: data.range.weeks, ...data.filters });
  return (
    <>
      {data.kind === "throughput" ? (
        <Throughput data={data} scope={scope} pageHref={pageHref} compact={widget.width === "SMALL"} />
      ) : data.kind === "cycleTime" ? (
        <CycleTime data={data} scope={scope} pageHref={pageHref} />
      ) : (
        <Rollup data={data} scope={scope} compact={widget.width === "SMALL"} />
      )}
    </>
  );
}

function Throughput({
  data,
  scope,
  pageHref,
  compact,
}: {
  data: Extract<DeliveryWidgetDataDto, { kind: "throughput" }>;
  scope: DeliveryLinkScope;
  pageHref: string;
  compact: boolean;
}) {
  const router = useRouter();
  const weeks = useMemo(
    () => data.weeks.map((w) => ({ label: burndownDayLabel(w.start), completed: w.completed, partial: w.partial })),
    [data.weeks],
  );
  const buildOption = useCallback((theme: ChartTheme) => throughputOption(weeks, theme, { compact }), [weeks, compact]);
  const open = useCallback(
    (index: number) => {
      const week = data.weeks[index];
      if (week) router.push(weekHref(scope, week));
    },
    [data.weeks, router, scope],
  );
  const labels = useMemo(
    () => weeks.map((w) => `Week of ${w.label}: ${w.completed.toLocaleString("en-US")} finished${w.partial ? " so far" : ""}`),
    [weeks],
  );
  const { total, averagePerWeek } = data.throughput;
  return (
    <div className="flex flex-col gap-2 self-stretch">
      <Headline
        value={total.toLocaleString("en-US")}
        label={`finished in the last ${data.range.weeks} weeks`}
        href={weekHref(scope, { start: data.range.from, end: data.range.to })}
        pageHref={pageHref}
      >
        finished{averagePerWeek !== null && ` · avg ${formatPerWeek(averagePerWeek)}`}
      </Headline>
      {total === 0 ? (
        <Empty>No issue reached Done in these {data.range.weeks} weeks.</Empty>
      ) : (
        <Chart buildOption={buildOption} height={CHART_HEIGHT} summary={throughputSummary(weeks)} onSelect={open} selectBy="column" selectLabels={labels} />
      )}
    </div>
  );
}

function CycleTime({
  data,
  scope,
  pageHref,
}: {
  data: Extract<DeliveryWidgetDataDto, { kind: "cycleTime" }>;
  scope: DeliveryLinkScope;
  pageHref: string;
}) {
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
  const labels = useMemo(
    () =>
      weeks.map((w) =>
        w.medianDays === null
          ? `Week of ${w.label}: nothing measured`
          : `Week of ${w.label}: median ${formatDays(w.medianDays)}, ${w.sampleSize} measured`,
      ),
    [weeks],
  );
  const { cycleTime } = data;
  const median = cycleTime.medianDays;
  return (
    <div className="flex flex-col gap-2 self-stretch">
      <Headline
        value={median === null ? null : `${median} ${median === 1 ? "day" : "days"}`}
        label="median cycle time"
        // As the Delivery page's Cycle time figure: the range's finished issues.
        href={weekHref(scope, { start: data.range.from, end: data.range.to })}
        pageHref={pageHref}
      >
        {median === null ? "median" : `median · 85% within ${cycleTime.p85Days} d`}
      </Headline>
      {cycleTime.sampleSize === 0 ? (
        <Empty>
          {cycleTime.doneCount > 0
            ? `${cycleTime.doneCount} ${cycleTime.doneCount === 1 ? "issue" : "issues"} finished, but none went through In Progress.`
            : `No issue reached Done in these ${data.range.weeks} weeks.`}
        </Empty>
      ) : (
        <>
          <span className="flex items-center gap-3 text-[11px] text-muted-foreground" aria-hidden>
            <span className="flex items-center gap-1">
              <span className="h-0.5 w-3.5 rounded-full bg-cat-blue" /> Median
            </span>
            <span className="flex items-center gap-1">
              <span className="w-3.5 border-t-2 border-dashed border-cat-violet" /> 85th percentile
            </span>
            <span className="tabular-nums">{cycleTime.sampleSize} measured</span>
          </span>
          <Chart buildOption={buildOption} height={CHART_HEIGHT - 18} summary={cycleTrendSummary(weeks)} onSelect={open} selectBy="column" selectLabels={labels} />
        </>
      )}
    </div>
  );
}

const STATUS_LABEL = { TODO: "To do", IN_PROGRESS: "In progress", IN_REVIEW: "In review" } as const;
const TH = "px-2 py-1.5 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground";
const TD = "px-2 py-1.5 text-right tabular-nums";

function Count({ value, href, strong }: { value: number; href: string | null; strong?: boolean }) {
  if (value === 0) return <span className="text-muted-foreground">0</span>;
  const text = value.toLocaleString("en-US");
  if (!href) return <span className={strong ? "font-semibold" : undefined}>{text}</span>;
  return (
    <Link
      href={href}
      className={cn(
        "rounded text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
        strong ? "font-semibold" : "font-medium",
      )}
    >
      {text}
    </Link>
  );
}

/** One row's counts, linked exactly as the Delivery page's rollup links them. */
function Cells({
  counts,
  scope,
  row,
  range,
  compact,
  strong,
}: {
  counts: RollupCounts;
  scope: DeliveryLinkScope;
  row: DeliveryRowScope;
  range: { from: string; to: string };
  compact: boolean;
  strong?: boolean;
}) {
  return (
    <>
      {!compact &&
        OPEN_STATUSES.map((status) => (
          <td key={status} className={TD}>
            <Count value={counts[status]} href={deliveryIssuesHref(scope, { kind: "status", status }, row)} strong={strong} />
          </td>
        ))}
      <td className={cn(TD, "bg-muted/40")}>
        <Count value={counts.open} href={deliveryIssuesHref(scope, { kind: "open" }, row)} strong />
      </td>
      <td className={TD}>
        <Count value={counts.done} href={deliveryIssuesHref(scope, { kind: "completed", ...range }, row)} strong={strong} />
      </td>
    </>
  );
}

function teamKey(row: DeliveryTeamRowDto): TeamKey {
  if (row.kind === "TEAM") return { kind: "TEAM", teamId: row.id! };
  return { kind: row.kind };
}

function Rollup({
  data,
  scope,
  compact,
}: {
  data: Extract<DeliveryWidgetDataDto, { kind: "rollup" }>;
  scope: DeliveryLinkScope;
  compact: boolean;
}) {
  const range = { from: data.range.from, to: data.range.to };
  if (data.rows.length === 0) return <Empty>No open or recently finished work in this scope.</Empty>;
  const byTeam = data.groupBy === "TEAM";
  return (
    <table className="w-full self-stretch text-[12px]">
      <caption className="sr-only">
        Open issues by status and issues finished in the last {data.range.weeks} weeks, {byTeam ? "per team" : "per project"}
      </caption>
      <thead className="border-b border-border">
        <tr>
          <th scope="col" className={cn(TH, "pl-0 text-left")}>{byTeam ? "Team" : "Project"}</th>
          {!compact &&
            OPEN_STATUSES.map((s) => (
              <th key={s} scope="col" className={TH}>{STATUS_LABEL[s]}</th>
            ))}
          <th scope="col" className={cn(TH, "bg-muted/40")}>Open</th>
          <th scope="col" className={TH}>Done</th>
        </tr>
      </thead>
      <tbody>
        {data.groupBy === "PROJECT"
          ? data.rows.map((p) => (
              <tr key={p.id} className="border-b border-border">
                <th scope="row" className="max-w-[220px] py-1.5 pr-2 text-left font-medium text-foreground">
                  <Link
                    href={`/projects/${p.id}/reports`}
                    className="flex min-w-0 items-center gap-1.5 rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-foreground-soft">{p.key}</span>
                    {!compact && <span className="truncate">{p.name}</span>}
                  </Link>
                </th>
                <Cells counts={p} scope={scope} row={{ projectId: p.id }} range={range} compact={compact} />
              </tr>
            ))
          : data.rows.map((t) => (
              <tr key={t.id ?? t.kind} className="border-b border-border">
                <th scope="row" className="max-w-[220px] py-1.5 pr-2 text-left font-medium text-foreground">
                  <span
                    className={cn("block truncate", t.kind !== "TEAM" && "italic text-foreground-soft")}
                    style={{ paddingLeft: t.depth * 12 }}
                  >
                    {t.depth > 0 && <span aria-hidden className="mr-1 text-muted-foreground">└</span>}
                    {t.name}
                  </span>
                </th>
                <Cells counts={t} scope={scope} row={{ team: teamKey(t) }} range={range} compact={compact} />
              </tr>
            ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row" className="py-1.5 pr-2 text-left font-semibold text-foreground">Total</th>
          <Cells counts={data.totals} scope={scope} row={{}} range={range} compact={compact} strong />
        </tr>
      </tfoot>
    </table>
  );
}
