"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { TypeIcon } from "@/features/issues/components/issue-list-parts";
import { issueFilterToQuery } from "@/features/issues/lib/issue-filter-query";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type { CustomFieldDefinitionDto } from "@/features/custom-fields/types/custom-field.types";
import {
  PILL,
  WorkspaceFilterRow,
  type PersonOption,
} from "@/features/saved-views/components/workspace-filter-row";
import { MoreFiltersPanel } from "@/features/saved-views/components/more-filters-panel";
import {
  DependencyArrows,
  TIMELINE_ROW_HEIGHT,
} from "@/features/timeline/components/dependency-arrows";
import { TimelineBar } from "@/features/timeline/components/timeline-bar";
import { UnscheduledTray } from "@/features/timeline/components/unscheduled-tray";
import { groupByEpic, type GroupedRow } from "@/features/timeline/lib/group-rows";
import {
  addDays,
  buildAxis,
  buildMonths,
  buildTicks,
  spanOf,
  startOfDay,
  toDayString,
  xFor,
  type Span,
  type ZoomDto,
} from "@/features/timeline/lib/scale";
import type {
  TimelineDto,
  TimelineRowDto,
  TimelineSprintDto,
} from "@/features/timeline/types/timeline.types";

// The Timeline (28_timeline.md §5, ADR-0047; Stitch 14 and 14b–14e, ADR-0070).
//
// One scroller holds the axis header, the rail of names and the bars. The
// header sticks to the top and the rail to the left, so a label never slides
// away from its bar in either direction — a Gantt where it does is a picture
// of nothing.

const ZOOMS: { value: ZoomDto; label: string }[] = [
  { value: "DAY", label: "Day" },
  { value: "WEEK", label: "Week" },
  { value: "MONTH", label: "Month" },
];

// Keep in step with the rail widths the axis measurement subtracts.
const RAIL = "w-[200px] sm:w-[300px]";
const SPRINT_STATUS: Record<string, string> = {
  ACTIVE: "Active",
  PLANNED: "Planned",
  COMPLETED: "Completed",
};

export function TimelineView({
  projectId,
  people,
  fields,
  currentUserId,
  initialFilter,
}: {
  projectId: string;
  people: PersonOption[];
  fields: CustomFieldDefinitionDto[];
  currentUserId: string;
  initialFilter: IssueFilter;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<IssueFilter>(initialFilter);
  const [zoom, setZoom] = useState<ZoomDto>("WEEK");
  const [data, setData] = useState<TimelineDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  // Guards a slow response landing after a faster later one — the same
  // filter-as-you-type race the issues list has.
  const requestId = useRef(0);
  const centredOnce = useRef(false);

  const load = useCallback(
    async (next: IssueFilter) => {
      const id = ++requestId.current;
      setLoading(true);
      try {
        const q = issueFilterToQuery(next).toString();
        const res = await apiRequest<TimelineDto>(
          `/api/projects/${projectId}/timeline${q ? `?${q}` : ""}`,
        );
        if (id !== requestId.current) return;
        setData(res);
      } catch (error) {
        if (id !== requestId.current) return;
        toast.error(error instanceof Error ? error.message : "Couldn't load the timeline.");
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [projectId],
  );

  useEffect(() => {
    void load(filter);
  }, [filter, load]);

  // One clock for the whole render. Reading `new Date()` in several places
  // could put the today-marker and a bar on different days across midnight.
  const today = useMemo(() => startOfDay(new Date()), []);

  const spanById = useMemo(() => {
    const map = new Map<string, Span>();
    for (const row of data?.rows ?? []) {
      const span = spanOf(row);
      if (span) map.set(row.id, span);
    }
    return map;
  }, [data]);

  // The width the axis is shown in, so a short plan still fills the card.
  // Measured, because the rail's width and the page's both vary.
  const [viewWidth, setViewWidth] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const rail = window.matchMedia("(min-width: 640px)").matches ? 300 : 200;
      setViewWidth(Math.max(0, Math.floor((entry?.contentRect.width ?? 0) - rail)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const axis = useMemo(
    () => buildAxis([...spanById.values()], zoom, today, viewWidth),
    [spanById, zoom, today, viewWidth],
  );
  const ticks = useMemo(() => buildTicks(axis, zoom), [axis, zoom]);
  const months = useMemo(() => buildMonths(axis), [axis]);

  // BR-16 — epics head their children. The arrows and the rows must agree on
  // order, so both read from this one list.
  const grouped = useMemo(() => groupByEpic(data?.rows ?? []), [data]);
  const rowIndexById = useMemo(() => {
    const map = new Map<string, number>();
    grouped.forEach((g, i) => map.set(g.row.id, i));
    return map;
  }, [grouped]);

  /**
   * Open on the FIRST ROW's bar, not on today.
   *
   * Scrolling to today seemed obvious and was wrong: the topmost rows are the
   * earliest-starting work, and on real data their bars had already finished
   * before today, which put the entire visible top of the chart to the left of
   * the viewport. A Gantt whose first screen is blank is a broken Gantt. The
   * Today button is there for "where are we now".
   *
   * Once only: yanking the viewport back after someone has scrolled to next
   * quarter is infuriating.
   */
  useEffect(() => {
    if (centredOnce.current || !data || !scrollRef.current) return;
    const first = grouped[0];
    const firstSpan = first ? spanById.get(first.row.id) : undefined;
    centredOnce.current = true;
    scrollRef.current.scrollLeft = Math.max(
      0,
      (firstSpan ? xFor(axis, firstSpan.start) : xFor(axis, today)) - 48,
    );
  }, [data, axis, today, spanById, grouped]);

  function scrollToToday() {
    const el = scrollRef.current;
    if (!el) return;
    const visible = el.clientWidth - (railRef.current?.offsetWidth ?? 0);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({
      left: Math.max(0, xFor(axis, today) - visible / 3),
      behavior: reduce ? "auto" : "smooth",
    });
  }

  async function reschedule(row: TimelineRowDto, startShift: number, endShift: number) {
    const span = spanById.get(row.id);
    if (!span) return;
    const nextStart = addDays(span.start, startShift);
    const nextEnd = addDays(span.end, endShift);

    // Optimistic: the bar stays where it was dropped while the write lands.
    setData((prev) =>
      prev
        ? {
            ...prev,
            rows: prev.rows.map((r) =>
              r.id === row.id
                ? { ...r, startDate: toDayString(nextStart), dueDate: toDayString(nextEnd) }
                : r,
            ),
          }
        : prev,
    );

    try {
      await apiRequest(`/api/issues/${row.id}/schedule`, {
        method: "PATCH",
        body: {
          startDate: toDayString(nextStart),
          dueDate: toDayString(nextEnd),
          expectedVersion: row.version,
        },
      });
      // Reload rather than patching the version by hand: the move may have
      // created or cleared a conflict, and those are computed server-side.
      await load(filter);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't move that.");
      await load(filter);
    }
  }

  const openIssue = useCallback(
    (row: TimelineRowDto) => router.push(`/projects/${projectId}/issues/${row.id}`),
    [router, projectId],
  );

  const rows = data?.rows ?? [];
  const gridHeight = rows.length * TIMELINE_ROW_HEIGHT;
  const conflicts = data?.conflictCount ?? 0;
  // "Open only" is the page's own default (see page.tsx), not a narrowing the
  // reader chose, so it does not turn the empty state into "no matches".
  const narrowed = Object.keys(filter).some((k) => k !== "openOnly");
  const todayX = xFor(axis, today);

  return (
    <div className="flex flex-col gap-3">
      <WorkspaceFilterRow
        filter={filter}
        people={people}
        currentUserId={currentUserId}
        onChange={setFilter}
        moreOpen={moreOpen}
        onMoreOpenChange={setMoreOpen}
        moreFilters={<MoreFiltersPanel filter={filter} fields={fields} onChange={setFilter} />}
        after={
          // The count, not just the colour: a red arrow somewhere off-screen
          // is not a warning anybody receives (BR-8).
          conflicts > 0 && (
            <span
              title="A blocking issue finishes after the work waiting on it is due to start. Those arrows are red."
              className="ml-1 inline-flex h-7 items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,hsl(var(--danger-ink))_20%,transparent)] bg-danger-tint px-2.5 text-[12px] font-semibold text-danger-ink"
            >
              <MaterialSymbol name="warning" size={15} />
              {conflicts} scheduling {conflicts === 1 ? "conflict" : "conflicts"}
            </span>
          )
        }
        end={
          <div className="flex items-center gap-2">
            <ZoomControl value={zoom} onChange={setZoom} />
            <button type="button" onClick={scrollToToday} className={cn(PILL, "rounded-lg text-[12px]")}>
              Today
            </button>
          </div>
        }
      />

      <div
        ref={cardRef}
        className="overflow-hidden rounded-[14px] border border-border bg-surface shadow-card"
      >
        {data?.truncated && (
          <div
            role="status"
            className="mx-3 my-1.5 flex min-h-10 flex-wrap items-center justify-between gap-2 rounded-[20px] bg-warning-tint px-4 py-2 text-[12px] font-medium text-warning-ink"
          >
            <span className="flex items-center gap-2">
              <MaterialSymbol name="warning" size={16} />
              Showing {rows.length} of {data.scheduledTotal.toLocaleString()} issues — the{" "}
              {rows.length} due soonest. Narrow the filters to see the rest.
            </span>
            <button
              type="button"
              onClick={() => setFilter({})}
              className="font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Clear filters
            </button>
          </div>
        )}

        {loading && !data ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-8" />
            ))}
          </div>
        ) : (
          <div
            ref={scrollRef}
            className={cn(
              "relative max-h-[min(72vh,760px)]",
              rows.length > 0 ? "overflow-auto" : "overflow-hidden",
            )}
          >
            <div className="w-max min-w-full">
              {/* Axis header: sticks to the top while the rows scroll. */}
              <div className="sticky top-0 z-30 flex h-14 border-b border-border bg-surface-sunken">
                <div
                  className={cn(
                    RAIL,
                    "sticky left-0 z-10 flex shrink-0 items-center justify-between border-r border-border bg-surface-sunken px-4 text-[11px] text-muted-foreground",
                  )}
                >
                  {data?.truncated ? (
                    <span className="font-semibold uppercase tracking-wider">
                      Issue · {rows.length} of {data.scheduledTotal.toLocaleString()}
                    </span>
                  ) : (
                    <>
                      <span className="font-semibold uppercase tracking-wider">Issue</span>
                      <span className="font-medium">
                        {rows.length} {rows.length === 1 ? "item" : "items"}
                      </span>
                    </>
                  )}
                </div>
                <AxisHeader
                  width={axis.width}
                  months={months}
                  ticks={ticks}
                  sprints={data?.sprints ?? []}
                  xForDay={(day) => xFor(axis, day)}
                  pxPerDay={axis.pxPerDay}
                  todayX={todayX}
                />
              </div>

              {rows.length > 0 && (
                <div className="flex">
                  <div
                    ref={railRef}
                    className={cn(RAIL, "sticky left-0 z-20 shrink-0 border-r border-border bg-surface")}
                  >
                    {grouped.map((g) => (
                      <RailRow key={g.row.id} projectId={projectId} grouped={g} />
                    ))}
                  </div>

                  <div className="relative" style={{ width: axis.width, height: gridHeight }}>
                    {/* Sprint bands, behind everything (BR-9). */}
                    {(data?.sprints ?? []).map((sprint) => {
                      const left = xFor(axis, sprint.startDate);
                      const width = xFor(axis, sprint.endDate) + axis.pxPerDay - left;
                      if (width <= 0) return null;
                      return (
                        <div
                          key={sprint.id}
                          style={{ left, width }}
                          className={cn(
                            "pointer-events-none absolute inset-y-0 border-x",
                            sprint.status === "ACTIVE"
                              ? "border-accent-line bg-[color-mix(in_srgb,hsl(var(--accent-tint))_60%,transparent)]"
                              : "border-border-subtle bg-surface-sunken",
                          )}
                        />
                      );
                    })}

                    {ticks.map((tick) => (
                      <div
                        key={tick.x}
                        style={{ left: tick.x }}
                        className="pointer-events-none absolute inset-y-0 w-px bg-border-subtle"
                      />
                    ))}

                    {/* Today. The only question anybody brings to a Gantt is
                        whether they are behind, so it is the loudest line. */}
                    <div
                      style={{ left: todayX }}
                      className="pointer-events-none absolute inset-y-0 z-[15] w-0.5 bg-accent"
                      aria-hidden
                    >
                      <span className="absolute left-1/2 top-0.5 -translate-x-1/2 rounded-full bg-accent px-1.5 py-0.5 text-[9px] font-bold uppercase text-accent-foreground shadow-card">
                        Today
                      </span>
                    </div>

                    {grouped.map((g, i) => {
                      const span = spanById.get(g.row.id);
                      return (
                        <div
                          key={g.row.id}
                          style={{ height: TIMELINE_ROW_HEIGHT, top: i * TIMELINE_ROW_HEIGHT }}
                          className="absolute left-0 w-full border-b border-border-subtle"
                        >
                          {span && (
                            <TimelineBar
                              row={g.row}
                              span={span}
                              axis={axis}
                              canEdit={data?.canEdit ?? false}
                              onCommit={reschedule}
                              onSelect={openIssue}
                              today={today}
                            />
                          )}
                        </div>
                      );
                    })}

                    <DependencyArrows
                      links={data?.links ?? []}
                      spanById={spanById}
                      rowIndexById={rowIndexById}
                      axis={axis}
                      height={gridHeight}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {data && rows.length === 0 && (
          <EmptyChart
            projectId={projectId}
            narrowed={narrowed}
            onClear={() => setFilter({})}
          />
        )}
      </div>

      {/* BR-14 — "no dependencies yet" and "arrows are broken" look the same
          on screen; saying where arrows come from tells them apart. */}
      {data && rows.length > 0 && data.links.length === 0 && (
        <p className="-mt-1 flex items-center gap-1.5 px-1 text-[12px] text-muted-foreground">
          <MaterialSymbol name="info" size={16} />
          Dependency arrows appear when issues have Blocks links.
        </p>
      )}

      <UnscheduledTray
        // Remounted per response so "View all" and typed dates do not outlive
        // the rows they were about.
        key={data ? data.unscheduled.map((u) => `${u.id}:${u.version}`).join() : "none"}
        items={data?.unscheduled ?? []}
        total={data?.unscheduledTotal ?? 0}
        canEdit={data?.canEdit ?? false}
        onScheduled={() => load(filter)}
      />
    </div>
  );
}

/**
 * Day · Week · Month, as a radio group: exactly one is on, a screen reader
 * says "2 of 3", Tab reaches it once and the arrow keys move.
 */
function ZoomControl({ value, onChange }: { value: ZoomDto; onChange: (next: ZoomDto) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  function onKeyDown(event: React.KeyboardEvent, index: number) {
    const step =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = (index + step + ZOOMS.length) % ZOOMS.length;
    onChange(ZOOMS[next]!.value);
    refs.current[next]?.focus();
  }
  return (
    <div
      role="radiogroup"
      aria-label="Zoom"
      className="flex items-center rounded-lg border border-border bg-muted p-0.5 text-[12px] font-medium text-muted-foreground"
    >
      {ZOOMS.map((zoom, i) => {
        const on = zoom.value === value;
        return (
          <button
            key={zoom.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(zoom.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              "rounded-md px-2.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
              on ? "bg-accent-tint font-semibold text-accent shadow-card" : "hover:text-foreground",
            )}
          >
            {zoom.label}
          </button>
        );
      })}
    </div>
  );
}

function AxisHeader({
  width,
  months,
  ticks,
  sprints,
  xForDay,
  pxPerDay,
  todayX,
}: {
  width: number;
  months: ReturnType<typeof buildMonths>;
  ticks: ReturnType<typeof buildTicks>;
  sprints: TimelineSprintDto[];
  xForDay: (day: string) => number;
  pxPerDay: number;
  todayX: number;
}) {
  // The tick whose column holds today is the one drawn in the accent.
  const todayTick = ticks.reduce<number | null>((found, t) => (t.x <= todayX ? t.x : found), null);
  return (
    <div className="relative shrink-0" style={{ width }} aria-hidden>
      <div className="relative h-5 border-b border-border-subtle">
        {months.map((m) => (
          <div
            key={m.x}
            style={{ left: m.x, width: m.width }}
            className="absolute inset-y-0 flex items-center gap-1.5 overflow-x-clip whitespace-nowrap border-l border-border-subtle px-3 text-[11px] font-bold uppercase tracking-wider text-foreground first:border-l-0"
          >
            {/* Sticks beside the rail, so a month that began off-screen is
                still named. Clipped, not hidden: `overflow: hidden` would make
                the band a scroll container and the label would stop sticking. */}
            <span className="sticky left-[212px] flex items-center gap-1.5 sm:left-[312px]">
              <MaterialSymbol name="calendar_month" size={14} className="text-muted-foreground" />
              {m.label}
            </span>
          </div>
        ))}
      </div>
      <div className="relative h-[18px] overflow-hidden border-b border-border-subtle bg-[color-mix(in_srgb,hsl(var(--cat-violet-tint))_35%,hsl(var(--surface)))]">
        {sprints.map((s) => {
          const left = xForDay(s.startDate);
          const w = xForDay(s.endDate) + pxPerDay - left;
          if (w <= 0) return null;
          return (
            <div key={s.id} style={{ left, width: w }} className="absolute top-px flex justify-center">
              <span
                className={cn(
                  "truncate whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-medium leading-none",
                  s.status === "ACTIVE"
                    ? "border-accent-line bg-accent-tint text-accent"
                    : "border-border bg-muted text-muted-foreground",
                )}
              >
                {s.name} · {SPRINT_STATUS[s.status] ?? s.status}
              </span>
            </div>
          );
        })}
      </div>
      <div className="relative h-[18px]">
        {ticks.map((t) => (
          <span
            key={t.x}
            style={{ left: t.x }}
            className={cn(
              "absolute inset-y-0 flex items-center whitespace-nowrap border-l border-border-subtle px-1.5 text-[11px] leading-none tabular-nums",
              t.x === todayTick ? "font-semibold text-accent" : "font-medium text-muted-foreground",
              t.major && t.x !== todayTick && "text-foreground",
            )}
          >
            {t.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function RailRow({ projectId, grouped }: { projectId: string; grouped: GroupedRow }) {
  const { row, head, child } = grouped;
  const done = row.status === "DONE";
  return (
    <Link
      href={`/projects/${projectId}/issues/${row.id}`}
      style={{ height: TIMELINE_ROW_HEIGHT }}
      className={cn(
        "flex items-center gap-2 overflow-hidden border-b border-border-subtle pr-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
        head
          ? "bg-[color-mix(in_srgb,hsl(var(--cat-violet-tint))_45%,hsl(var(--surface)))] pl-3 hover:bg-cat-violet-tint"
          : cn(child ? "pl-7" : "pl-3", "hover:bg-muted"),
      )}
    >
      {head ? (
        <>
          <MaterialSymbol name="bolt:opsz=24" size={18} className="text-solid-violet" />
          <span className="w-16 shrink-0 font-mono text-[12px] font-semibold text-cat-violet-ink">
            {row.key}
          </span>
          <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-foreground">
            {row.title}
          </span>
          <span className="shrink-0 rounded bg-cat-violet-tint px-1.5 py-0.5 text-[10px] font-semibold uppercase text-cat-violet-ink">
            Epic
          </span>
        </>
      ) : (
        <>
          <TypeIcon type={row.type} size={16} />
          <span
            className={cn(
              "w-16 shrink-0 font-mono text-[12px] font-medium text-muted-foreground",
              done && "line-through",
            )}
          >
            {row.key}
          </span>
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-[12px]",
              done ? "text-muted-foreground line-through" : "text-foreground",
            )}
          >
            {row.title}
          </span>
          {done && (
            <MaterialSymbol name="check:wght=700,opsz=24" size={14} className="text-solid-green" />
          )}
        </>
      )}
    </Link>
  );
}

function EmptyChart({
  projectId,
  narrowed,
  onClear,
}: {
  projectId: string;
  narrowed: boolean;
  onClear: () => void;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-cat-violet-tint text-solid-violet">
        <MaterialSymbol name="calendar_month" size={32} />
      </span>
      <h2 className="mt-5 text-[18px] font-semibold text-foreground">
        {narrowed ? "No dated issues match these filters" : "No dated issues yet"}
      </h2>
      <p className="mt-2 max-w-md text-[14px] text-muted-foreground">
        {narrowed
          ? "Clear a filter to see more of the plan."
          : "Add a start and due date to an issue, or schedule one from Unscheduled below."}
      </p>
      {narrowed ? (
        <button type="button" onClick={onClear} className={cn(PILL, "mt-5 h-10 px-5 text-[14px]")}>
          Clear filters
        </button>
      ) : (
        <Link href={`/projects/${projectId}/backlog`} className={cn(PILL, "mt-5 h-10 px-5 text-[14px]")}>
          Go to Backlog
        </Link>
      )}
      <p className="mt-8 flex items-center gap-1.5 text-[12px] text-muted-foreground">
        <MaterialSymbol name="info" size={16} />
        Dependency arrows appear when issues have Blocks links.
      </p>
    </div>
  );
}
