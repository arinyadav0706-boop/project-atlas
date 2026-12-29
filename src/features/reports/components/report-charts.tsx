"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import {
  Chart,
  burndownLineOption,
  burndownSummary,
  formatBurndownValue,
  statusDonutOption,
  statusDonutSummary,
  velocityOption,
  velocitySummary,
  percentOf,
  type BurndownAxisUnit,
  type ChartTheme,
  type ChartTone,
  type StatusSegment,
} from "@/shared/components/charts";
import type {
  BurndownData,
  ReportResultDto,
  StatusBreakdownData,
  VelocityData,
} from "@/features/reports/types/report.types";
import { useOrgTodayIso } from "@/shared/hooks/use-org-today";
import {
  averageVelocity,
  overdueText,
  sprintProgress,
  sprintRange,
  velocityCommitment,
  weekdayDate,
} from "@/features/reports/lib/report-kpis";
import { CardMenu, ReportEmpty, ReportPanel } from "./report-parts";
import * as ms from "@/shared/components/icons/material-symbols.generated";

// The Stitch 16 chart cards. Each draws through the shared ECharts wrapper
// (ADR-0036); only the burndown fetches, because its sprint and unit are the
// viewer's choice (BR-4).

const CHIP = "rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums";

const UNITS: { value: BurndownAxisUnit; label: string }[] = [
  { value: "points", label: "Points" },
  { value: "issues", label: "Issues" },
  { value: "hours", label: "Hours" },
];

// A flat line reads as a broken chart. It usually isn't, so the cause is named.
const FLAT_REASON: Record<NonNullable<BurndownData["flatReason"]>, string> = {
  NOTHING_COMPLETED:
    "The line is flat because nothing in this sprint reached Done inside its dates — not because the chart failed.",
  ALL_DONE_BEFORE:
    "The line is flat at zero: every issue was already Done before the sprint started, or was completed before status history was kept.",
  NO_SIZE: "The line is flat because no issue in this sprint carries a value for this unit. Try another unit.",
};

function amount(value: number, unit: BurndownAxisUnit): string {
  if (unit === "issues") return `${value} ${value === 1 ? "issue" : "issues"}`;
  return formatBurndownValue(value, unit);
}

/** How the sprint's scope is known (ADR-0091), said whenever a line is drawn. */
function scopeNote(data: BurndownData): string | null {
  if (!data.series) return null;
  if (data.scopeTracking === "LATE") {
    const on = data.scopeRecordedOn ? `, on ${weekdayDate(data.scopeRecordedOn)}` : "";
    return `Scope recorded late${on}, when scope tracking began — changes before then are not shown.`;
  }
  if (data.scopeTracking === "AT_START") {
    return "Starts from the scope committed at sprint start; scope added or removed mid-sprint shows as steps.";
  }
  return "Started before scope tracking; shows current contents.";
}

/** "Sprint 5 · Dec 7–18 · 13 pts committed · +5 added · 10 pts carried over". */
/** `today`: the organization's (ADR-0095), for "overdue by N days". */
function burndownBasis(data: BurndownData, today: Date): string | null {
  if (!data.sprintName) return null;
  const range = data.startDate && data.endDate ? sprintRange(data.startDate, data.endDate) : null;
  const series = data.series;
  if (!series) {
    return [data.sprintName, data.sprintStatus === "PLANNED" ? "planned" : range, amount(data.issueCount, "issues")]
      .filter(Boolean)
      .join(" · ");
  }
  const scope =
    series.committed === null
      ? [`${amount(series.scope, data.unit)} in the sprint now`]
      : [
          `${amount(series.committed, data.unit)} committed`,
          series.added ? `+${amount(series.added, data.unit)} added` : null,
          series.removed ? `−${amount(series.removed, data.unit)} removed` : null,
          series.carriedOver !== null ? `${amount(series.carriedOver, data.unit)} carried over` : null,
        ];
  return [data.sprintName, range, overdueText(data, today), ...scope].filter(Boolean).join(" · ");
}

/** Stitch 16: a 36px ring by the card title. */
function ProgressRing({ percent }: { percent: number }) {
  const c = 2 * Math.PI * 14;
  return (
    <span className="relative flex size-9 items-center justify-center" aria-label={`${percent}% done`} role="img">
      <svg viewBox="0 0 36 36" className="size-9 -rotate-90" aria-hidden>
        <circle cx="18" cy="18" r="14" fill="none" strokeWidth="3.5" className="stroke-cat-blue-tint" />
        <circle
          cx="18"
          cy="18"
          r="14"
          fill="none"
          strokeWidth="3.5"
          strokeLinecap="round"
          className="stroke-cat-blue"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(percent, 100) / 100)}
        />
      </svg>
      <span className="absolute text-[9px] font-semibold text-foreground tabular-nums">{percent}%</span>
    </span>
  );
}

function UnitSwitch({ value, onChange }: { value: BurndownAxisUnit; onChange: (u: BurndownAxisUnit) => void }) {
  return (
    <div role="group" aria-label="Unit" className="flex items-center rounded-lg border border-border bg-muted p-0.5 text-[11px] font-medium">
      {UNITS.map((u) => (
        <button
          key={u.value}
          type="button"
          aria-pressed={value === u.value}
          onClick={() => onChange(u.value)}
          className={cn(
            "rounded-md px-2.5 py-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
            value === u.value
              ? "bg-surface font-semibold text-foreground shadow-card"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {u.label}
        </button>
      ))}
    </div>
  );
}

export function BurndownCard({
  initial,
  projectId,
  className,
}: {
  initial: BurndownData;
  projectId: string;
  className?: string;
}) {
  const [data, setData] = useState<BurndownData>(initial);
  const [loading, setLoading] = useState(false);

  const reload = useCallback(
    async (next: { sprintId?: string | null; unit?: BurndownAxisUnit }) => {
      const sprintId = next.sprintId ?? data.selectedSprintId;
      const unit = next.unit ?? data.unit;
      setLoading(true);
      try {
        const query = new URLSearchParams({ unit });
        if (sprintId) query.set("sprintId", sprintId);
        const result = await apiRequest<ReportResultDto>(
          `/api/projects/${projectId}/reports/burndown?${query.toString()}`,
        );
        setData(result.data as BurndownData);
      } finally {
        setLoading(false);
      }
    },
    [data.selectedSprintId, data.unit, projectId],
  );

  // Memoised: a fresh `[]` on every render would rebuild the canvas each time.
  const points = useMemo(() => data.series?.points ?? [], [data.series]);
  // Today on the organization's clock (ADR-0095), as the replay counts days.
  const today = useOrgTodayIso();
  const buildOption = useCallback(
    (theme: ChartTheme) => burndownLineOption(points, data.unit, theme, today),
    [points, data.unit, today],
  );
  const progress = sprintProgress(data);
  const selected = data.sprints.find((s) => s.id === data.selectedSprintId);
  const basis = burndownBasis(data, new Date(`${today}T00:00:00.000Z`));
  const scopeMoved = points.some((p) => (p.added ?? 0) > 0 || (p.removed ?? 0) > 0);

  return (
    <ReportPanel
      id="report-burndown"
      title="Sprint burndown"
      className={className}
      titleExtra={progress.percent !== null ? <ProgressRing percent={progress.percent} /> : null}
      actions={
        <>
          {data.sprints.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={`Sprint: ${selected?.name ?? "none"}`}
                  className="flex h-7 items-center gap-1 rounded-full border border-border bg-surface px-2.5 text-xs font-medium text-foreground-soft hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  {/* Stitch writes the caret into the label at the label's size. */}
                  {selected?.name ?? "Sprint"} <span aria-hidden>▾</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {data.sprints.map((s) => (
                  <DropdownMenuItem
                    key={s.id}
                    onSelect={() => reload({ sprintId: s.id })}
                    className={cn(s.id === data.selectedSprintId && "font-semibold")}
                  >
                    {s.name}
                    {s.status === "ACTIVE" ? " · active" : s.status === "PLANNED" ? " · planned" : ""}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <UnitSwitch value={data.unit} onChange={(unit) => reload({ unit })} />
          {data.selectedSprintId && (
            <CardMenu
              card="Sprint burndown"
              items={[
                {
                  label: "Open sprint in Issues",
                  href: `/projects/${projectId}/issues?sprintId=${encodeURIComponent(data.selectedSprintId)}`,
                },
              ]}
            />
          )}
        </>
      }
      footer={
        <div className="mt-2 flex flex-col gap-1.5 border-t border-border-subtle pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* How the scope is known (ADR-0037 §1, ADR-0091), every time. */}
            <span className="text-[11px] text-muted-foreground">{scopeNote(data)}</span>
            {data.series && (data.unsized > 0 || data.untrackedDone > 0) && (
              <span className="flex flex-wrap gap-1.5">
                {data.unsized > 0 && <span className={CHIP}>{data.unsized} unsized</span>}
                {data.untrackedDone > 0 && (
                  <span className={CHIP}>{data.untrackedDone} Done without a recorded transition</span>
                )}
              </span>
            )}
          </div>
          {data.series && data.flatReason && (
            <p className="text-[11px] text-foreground">{FLAT_REASON[data.flatReason]}</p>
          )}
          {basis && <p className="text-[11px] text-muted-foreground tabular-nums">{basis}</p>}
        </div>
      }
    >
      <div className={cn("relative mt-2.5 flex min-h-[260px] flex-1 flex-col transition-opacity", loading && "opacity-60")}>
        {data.series && points.length > 0 ? (
          <>
            <div className="mb-1 flex items-center gap-2 pl-8" aria-hidden>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-cat-blue-tint px-2 py-0.5 text-[11px] font-medium text-cat-blue-ink">
                <span className="h-[2.5px] w-2 rounded-sm bg-cat-blue" />
                Remaining
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                <span className="w-2.5 border-t-2 border-dashed border-neutral" />
                Ideal
              </span>
              {scopeMoved && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-cat-violet-tint px-2 py-0.5 text-[11px] font-medium text-cat-violet-ink">
                  <span className="h-[1.5px] w-2.5 bg-cat-violet" />
                  Scope
                </span>
              )}
            </div>
            <Chart buildOption={buildOption} height={260} summary={burndownSummary(points, data.unit)} />
          </>
        ) : data.reasonCode === "NOT_STARTED" && data.startDate ? (
          <ReportEmpty icon={ms.show_chart_opsz24} tone="blue" title={`${data.sprintName} hasn't started`}>
            The burndown begins on the sprint&apos;s start date, {weekdayDate(data.startDate)}.
          </ReportEmpty>
        ) : data.reasonCode === "NO_DATES" ? (
          <ReportEmpty icon={ms.show_chart_opsz24} tone="blue" title={`${data.sprintName} has no dates yet`}>
            The burndown begins once the sprint has a start and an end date.
          </ReportEmpty>
        ) : (
          <ReportEmpty icon={ms.show_chart_opsz24} tone="blue" title="No sprint yet">
            {data.reason ?? "Plan a sprint on the Backlog to see its burndown here."}
          </ReportEmpty>
        )}
      </div>
    </ReportPanel>
  );
}

// Workflow order, sentence case as Stitch 16 writes it.
const STATUS_ROWS: { status: string; label: string; tone: ChartTone; dot: string }[] = [
  { status: "TODO", label: "To do", tone: "neutral", dot: "bg-neutral" },
  { status: "IN_PROGRESS", label: "In progress", tone: "accent", dot: "bg-cat-blue" },
  { status: "IN_REVIEW", label: "In review", tone: "review", dot: "bg-cat-violet" },
  { status: "DONE", label: "Done", tone: "success", dot: "bg-cat-green" },
];

export function StatusCard({
  data,
  projectId,
  className,
}: {
  data: StatusBreakdownData;
  projectId: string;
  className?: string;
}) {
  const rows = useMemo(
    () =>
      STATUS_ROWS.map((r) => ({
        ...r,
        count: data.segments.find((s) => s.status === r.status)?.count ?? 0,
      })),
    [data.segments],
  );
  const segments: StatusSegment[] = useMemo(
    () => rows.map((r) => ({ status: r.status, label: r.label, count: r.count, tone: r.tone })),
    [rows],
  );
  const buildOption = useCallback(
    (theme: ChartTheme) => statusDonutOption(segments, data.total, theme),
    [segments, data.total],
  );
  // A slice or a legend row opens that status's issues (audit A-11).
  const router = useRouter();
  const statusHref = (status: string) => `/projects/${projectId}/issues?status=${status}&group=none`;
  const openSlice = useCallback(
    (index: number) => {
      const status = segments[index]?.status;
      if (status) router.push(`/projects/${projectId}/issues?status=${status}&group=none`);
    },
    [segments, router, projectId],
  );

  return (
    <ReportPanel
      id="report-status"
      title="Status breakdown"
      className={className}
      actions={
        <CardMenu card="Status breakdown" items={[{ label: "Open in Issues", href: `/projects/${projectId}/issues` }]} />
      }
      footer={<p className="mt-2 text-[11px] text-muted-foreground">All live issues, Done included</p>}
    >
      {data.total === 0 ? (
        <ReportEmpty icon={ms.task_alt_opsz24} tone="green" title="No issues yet">
          The breakdown appears once the project has issues.
        </ReportEmpty>
      ) : (
        <div className="flex flex-1 flex-col justify-center gap-3">
          <div className="relative mx-auto my-1.5 size-[172px]">
            <Chart
              buildOption={buildOption}
              height={172}
              summary={statusDonutSummary(segments, data.total)}
              onSelect={openSlice}
            />
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center" aria-hidden>
              <span className="text-2xl font-semibold leading-[1.1] text-foreground tabular-nums">
                {data.total.toLocaleString("en-US")}
              </span>
              <span className="text-xs text-muted-foreground">issues</span>
            </div>
          </div>
          <ul className="flex flex-col gap-2 text-xs tabular-nums">
            {rows.map((r) => (
              <li key={r.status}>
                <Link
                  href={statusHref(r.status)}
                  aria-label={`${r.label}: ${r.count.toLocaleString("en-US")} issues — open them`}
                  className="-mx-1.5 flex items-center justify-between rounded-md px-1.5 py-0.5 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <span className="flex items-center gap-2 text-foreground-soft">
                    <span className={cn("size-2 rounded-full", r.dot)} aria-hidden />
                    {r.label}
                  </span>
                  <span className="flex items-center gap-3.5">
                    <span className="font-semibold text-foreground">{r.count.toLocaleString("en-US")}</span>
                    <span className="w-[34px] text-right text-muted-foreground">{percentOf(r.count, data.total)}%</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {/* The same counts as a 100% bar (Stitch 16). */}
          <div className="my-1 flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full" aria-hidden>
            {rows
              .filter((r) => r.count > 0)
              .map((r) => (
                <span key={r.status} className={cn("h-full", r.dot)} style={{ width: `${(r.count / data.total) * 100}%` }} />
              ))}
          </div>
        </div>
      )}
    </ReportPanel>
  );
}

export function VelocityCard({
  data,
  projectId,
  className,
}: {
  data: VelocityData;
  projectId: string;
  className?: string;
}) {
  // Memoised so the canvas is not torn down and rebuilt on every parent render.
  const compact = useIsPhone();
  const bars = useMemo(
    () =>
      data.sprints.map((s) => ({
        id: s.id,
        name: s.name,
        points: s.points,
        issues: s.issues,
        committed: s.committedPoints,
        carriedOver: s.carriedOverPoints,
      })),
    [data.sprints],
  );
  const buildOption = useCallback(
    (theme: ChartTheme) => velocityOption(bars, theme, { compact }),
    [bars, compact],
  );
  const n = data.sprints.length;
  const avg = averageVelocity(data).points;
  const commitment = velocityCommitment(data);
  // A bar is one sprint's done issues (audit A-9): that list, not every done
  // issue in the project. The menu carries the same links for the keyboard.
  const doneIn = useCallback(
    (sprintId: string) => `/projects/${projectId}/issues?sprintId=${encodeURIComponent(sprintId)}&status=DONE&group=none`,
    [projectId],
  );
  const router = useRouter();
  const openBar = useCallback(
    (index: number) => {
      const sprint = data.sprints[index];
      if (sprint) router.push(doneIn(sprint.id));
    },
    [data.sprints, router, doneIn],
  );
  const menu = [...data.sprints].reverse().map((s) => ({ label: `${s.name} · done issues`, href: doneIn(s.id) }));

  return (
    <ReportPanel
      id="report-velocity"
      title="Velocity"
      className={className}
      actions={menu.length > 0 ? <CardMenu card="Velocity" items={menu} /> : null}
      footer={
        <p className="mt-2 text-[11px] text-muted-foreground">
          Completed points · {n} completed {n === 1 ? "sprint" : "sprints"}, by completion
          {/* On a phone the chart has no room for the average callout. */}
          {compact && avg !== null && avg > 0 && <> · dashed line = avg {avg} pts</>}
          {/* ADR-0091: what was committed, for the sprints that recorded it. */}
          {commitment && (
            <>
              {" "}· outlined = committed: {commitment.completed} of {commitment.committed} pts done,{" "}
              {commitment.carriedOver} carried over
              {commitment.sprints < n && <> ({commitment.sprints} of {n} sprints recorded scope)</>}
            </>
          )}
        </p>
      }
    >
      {n === 0 ? (
        <ReportEmpty icon={ms.bar_chart_opsz24} tone="violet" title="No completed sprints yet">
          Velocity appears after your first sprint is completed.
        </ReportEmpty>
      ) : (
        <div className="mt-2 flex-1">
          <Chart
            buildOption={buildOption}
            height={270}
            summary={velocitySummary(bars)}
            onSelect={openBar}
            selectBy="column"
          />
        </div>
      )}
    </ReportPanel>
  );
}

const PHONE = "(max-width: 639px)";

function useIsPhone(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(PHONE);
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}
