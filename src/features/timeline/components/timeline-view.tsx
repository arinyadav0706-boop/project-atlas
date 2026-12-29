"use client";

import { openIssueDrawer, replaceViewQuery } from "@/features/issues/lib/issue-drawer-url";
import { useIssueChanged } from "@/features/issues/components/drawer/issue-changed";
import { useIssueDrawerLink } from "@/features/issues/components/drawer/use-issue-drawer-link";
import { useOrgToday } from "@/shared/hooks/use-org-today";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { SegmentedControl } from "@/shared/components/ui/segmented-control";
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
  isConflict,
  spanOf,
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
/** Stitch 14's chart body is 474px tall however few rows there are. */
const BODY_MIN_H = 474;
const DAY_TEXT = { month: "short", day: "numeric", timeZone: "UTC" } as const;
const dayText = (d: Date) => d.toLocaleDateString("en", DAY_TEXT);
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
  initialZoom = "WEEK",
}: {
  projectId: string;
  people: PersonOption[];
  fields: CustomFieldDefinitionDto[];
  currentUserId: string;
  initialFilter: IssueFilter;
  /** `?zoom=` from the address (audit P-16). */
  initialZoom?: ZoomDto;
}) {
  const [filter, setFilter] = useState<IssueFilter>(initialFilter);
  const [zoom, setZoom] = useState<ZoomDto>(initialZoom);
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
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches from the server; the synchronous setState is that request's loading flag
    void load(filter);
  }, [filter, load]);

  // The filters and zoom live in the address, so a reload, a shared link or
  // Back from an issue returns to the same chart (audit P-16). An empty filter
  // is written as `all=1`: with no parameters the page opens on open work.
  // Written only once the user changes something: the address they arrived on
  // already describes the first chart, and a write during the first render
  // lands before Next records its own history state, leaving an entry Back
  // can't return to.
  const arrived = useRef({ filter, zoom });
  useEffect(() => {
    if (filter === arrived.current.filter && zoom === arrived.current.zoom) return;
    const q = issueFilterToQuery(filter);
    if (q.toString() === "") q.set("all", "1");
    if (zoom !== "WEEK") q.set("zoom", zoom);
    replaceViewQuery(q);
  }, [filter, zoom]);

  // The drawer says when it changed an issue; the chart re-reads its dates.
  const reloadAfterDrawer = useCallback(() => void load(filter), [load, filter]);
  useIssueChanged(reloadAfterDrawer);

  // One clock for the whole render. Reading `new Date()` in several places
  // could put the today-marker and a bar on different days across midnight.
  // Today on the organization's clock (ADR-0095).
  const today = useOrgToday();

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

  // The bar under the pointer and its preview dates (Stitch 14b/14e): arrows,
  // the conflict count and the rail follow the drag, not only the release.
  const [moving, setMoving] = useState<{ id: string; span: Span } | null>(null);
  const onPreview = useCallback(
    (id: string, span: Span | null) => setMoving(span ? { id, span } : null),
    [],
  );
  const liveSpans = useMemo(() => {
    if (!moving) return spanById;
    const map = new Map(spanById);
    map.set(moving.id, moving.span);
    return map;
  }, [spanById, moving]);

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

  // "N scheduling conflicts" walks the red arrows (audit P-21): each press
  // brings the next waiting bar into view and focuses it, wrapping round.
  const conflictStep = useRef(0);
  function showNextConflict() {
    const el = scrollRef.current;
    const list = (data?.links ?? []).filter((l) => l.conflict);
    if (!el || list.length === 0) return;
    const link = list[conflictStep.current % list.length]!;
    conflictStep.current += 1;
    const span = spanById.get(link.dependentId);
    const index = rowIndexById.get(link.dependentId);
    if (!span || index === undefined) return;
    const visible = el.clientWidth - (railRef.current?.offsetWidth ?? 0);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({
      left: Math.max(0, xFor(axis, span.start) - visible / 3),
      top: Math.max(0, index * TIMELINE_ROW_HEIGHT - 2 * TIMELINE_ROW_HEIGHT),
      behavior: reduce ? "auto" : "smooth",
    });
    el.querySelector<HTMLElement>(`[data-row-id="${link.dependentId}"]`)?.focus({
      preventScroll: true,
    });
  }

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

  // In the drawer, like Board and Backlog: the chart stays where it was
  // scrolled, and Back closes the issue (audit P-15).
  const openIssue = useCallback((row: TimelineRowDto) => openIssueDrawer(row.key), []);

  const rows = data?.rows ?? [];
  const gridHeight = rows.length * TIMELINE_ROW_HEIGHT;
  // While dragging, judged on the preview dates with the same rule the server
  // uses (scale.ts `isConflict`), so the count says what releasing would do.
  const links = data?.links ?? [];
  const conflicts = moving
    ? links.filter((l) => isConflict(liveSpans.get(l.blockerId) ?? null, liveSpans.get(l.dependentId) ?? null)).length
    : (data?.conflictCount ?? 0);
  const liveConflict = moving ? conflictText(moving.id, links, liveSpans, rows) : null;
  // "Open only" is the page's own default (see page.tsx), not a narrowing the
  // reader chose, so it does not turn the empty state into "no matches".
  const narrowed = Object.keys(filter).some((k) => k !== "openOnly");
  const todayX = xFor(axis, today);

  return (
    <div className="flex flex-col">
      <WorkspaceFilterRow
        look="toolbar"
        className="mb-3"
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
            <button
              type="button"
              onClick={showNextConflict}
              disabled={Boolean(moving)}
              title="A blocking issue finishes after the work waiting on it is due to start. Those arrows are red. Click to go to the next one."
              aria-label={`${conflicts} scheduling ${conflicts === 1 ? "conflict" : "conflicts"}. Show the next`}
              className="ml-1 inline-flex h-7 items-center gap-1.5 rounded-full border border-[#FFD8D8] bg-[#FFF0F0] px-2.5 text-[12px] font-semibold text-danger-ink transition-colors hover:bg-[#FFE4E4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-danger-line dark:bg-danger-tint"
            >
              <MaterialSymbol name={ms.warning} size={15} />
              {conflicts} scheduling {conflicts === 1 ? "conflict" : "conflicts"}
            </button>
          )
        }
        end={
          <div className="flex items-center gap-2">
            <SegmentedControl label="Zoom" look="toolbar" value={zoom} options={ZOOMS} onChange={setZoom} />
            <button type="button" onClick={scrollToToday} className={cn(PILL, "rounded-lg text-[12px]")}>
              Today
            </button>
          </div>
        }
      />

      <div
        ref={cardRef}
        className="mb-3.5 overflow-hidden rounded-[14px] border border-border bg-surface"
      >
        {data?.truncated && (
          <div
            role="status"
            className="mx-3 my-1.5 flex min-h-10 flex-wrap items-center justify-between gap-2 rounded-[20px] bg-[#FDF3E3] px-4 py-2 text-[12px] font-medium text-[#9A5B0B] dark:bg-warning-tint dark:text-warning-ink"
          >
            <span className="flex items-center gap-2">
              <MaterialSymbol name={ms.warning} size={16} />
              Showing {rows.length} of {data.scheduledTotal.toLocaleString()} issues — the{" "}
              {rows.length} due soonest. Narrow the filters to see the rest.
            </span>
            {/* "Clear filters" used to drop "Open only" too, which put more
                rows over the cap, not fewer (audit P-6). The whole set is a
                list, so the way to see all of it is the Issues page. */}
            <Link
              href={issuesListHref(projectId, filter)}
              className="font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Open the list by due date
            </Link>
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
                  compact={zoom === "MONTH"}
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
                <div className="flex" style={{ minHeight: BODY_MIN_H }}>
                  <div
                    ref={railRef}
                    className={cn(RAIL, "sticky left-0 z-20 flex shrink-0 flex-col border-r border-border bg-surface")}
                  >
                    {grouped.map((g) => (
                      <RailRow
                        key={g.row.id}
                        grouped={g}
                        moving={moving?.id === g.row.id}
                      />
                    ))}
                    <div className="flex-1 bg-[#FAFAFA] dark:bg-surface-sunken" />
                  </div>

                  <div
                    className="relative"
                    style={{ width: axis.width, height: Math.max(gridHeight, BODY_MIN_H) }}
                  >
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
                              ? "border-[#D0E2FB] bg-[color-mix(in_srgb,hsl(var(--accent-tint))_60%,transparent)] dark:border-accent-line"
                              : "border-border bg-surface-sunken",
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
                      className="pointer-events-none absolute inset-y-0 z-[15] w-0.5 bg-brand"
                      aria-hidden
                    >
                      {/* The pill stays on the darker blue: white 9px words on
                          the line's #2F7EDA are 4.1:1 (UI-48). */}
                      <span className="absolute left-[-18px] top-0.5 rounded-full bg-accent px-1.5 py-0.5 text-[9px] font-bold uppercase text-accent-foreground shadow-sm">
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
                              onPreview={onPreview}
                              liveConflict={moving?.id === g.row.id ? liveConflict : null}
                              today={today}
                            />
                          )}
                        </div>
                      );
                    })}

                    <DependencyArrows
                      links={links}
                      spanById={liveSpans}
                      movingId={moving?.id ?? null}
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

      {/* Stitch 14e's line while a bar is held. Otherwise BR-14 — "no
          dependencies yet" and "arrows are broken" look the same on screen;
          saying where arrows come from tells them apart. */}
      {moving ? (
        <p className="mb-3 flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <MaterialSymbol name={ms.info} size={16} />
          Release to save. Dates snap to whole days. Conflicts are warnings — nothing else moves.
        </p>
      ) : (
        data &&
        rows.length > 0 &&
        data.links.length === 0 && (
          <p className="mb-3 flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <MaterialSymbol name={ms.info} size={16} />
            Dependency arrows appear when issues have Blocks links.
          </p>
        )
      )}

      <UnscheduledTray
        // Remounted per response so "View all" and typed dates do not outlive
        // the rows they were about.
        key={data ? data.unscheduled.map((u) => `${u.id}:${u.version}`).join() : "none"}
        items={data?.unscheduled ?? []}
        total={data?.unscheduledTotal ?? 0}
        canEdit={data?.canEdit ?? false}
        onScheduled={() => load(filter)}
        listHref={unscheduledListHref(projectId, filter)}
      />
    </div>
  );
}

function AxisHeader({
  compact,
  width,
  months,
  ticks,
  sprints,
  xForDay,
  pxPerDay,
  todayX,
}: {
  /** Month zoom: Stitch 14c's smaller sprint pills and tick labels. */
  compact: boolean;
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
      <div className="relative h-5 border-b border-[#ECEEF1] dark:border-border-subtle">
        {months.map((m) => (
          <div
            key={m.x}
            style={{ left: m.x, width: m.width }}
            className={cn(
              "absolute inset-y-0 flex items-center gap-1.5 overflow-x-clip whitespace-nowrap border-l border-[#ECEEF1] text-[11px] font-bold uppercase tracking-wider text-foreground first:border-l-0 dark:border-border-subtle",
              compact ? "px-3" : "px-4",
            )}
          >
            {/* Sticks beside the rail, so a month that began off-screen is
                still named. Clipped, not hidden: `overflow: hidden` would make
                the band a scroll container and the label would stop sticking.
                A band too short for its name shows none, rather than the tail
                end of one ("R 2026"). */}
            {m.width >= 140 && (
              <span className="sticky left-[212px] flex items-center gap-1.5 sm:left-[312px]">
                <MaterialSymbol name={ms.calendar_month} size={14} className="text-muted-foreground" />
                {m.label}
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="relative h-[18px] overflow-hidden border-b border-[#ECEEF1] bg-[color-mix(in_srgb,hsl(var(--cat-violet-tint))_35%,hsl(var(--surface)))] dark:border-border-subtle">
        {sprints.map((s) => {
          const left = xForDay(s.startDate);
          const w = xForDay(s.endDate) + pxPerDay - left;
          if (w <= 0) return null;
          return (
            <div key={s.id} style={{ left, width: w }} className="absolute top-px flex justify-center">
              <span
                className={cn(
                  "truncate whitespace-nowrap rounded-full border py-0.5 font-medium leading-none",
                  compact ? "px-1.5 text-[9px]" : "px-2.5 text-[10px]",
                  s.status === "ACTIVE"
                    ? "border-[#B8D7FA] bg-accent-tint text-accent dark:border-accent-line"
                    : "border-border-strong bg-muted text-muted-foreground",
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
              "absolute inset-y-0 flex items-center whitespace-nowrap border-l border-[#ECEEF1] leading-none tabular-nums dark:border-border-subtle",
              compact ? "px-1.5 text-[10px]" : "px-3 text-[11px]",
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

function RailRow({
  grouped,
  moving,
}: {
  grouped: GroupedRow;
  /** Its bar is being dragged (Stitch 14e). */
  moving: boolean;
}) {
  const { row, head, child } = grouped;
  const done = row.status === "DONE";
  // Opens the drawer, as the bar does; still a real link for a new tab.
  const link = useIssueDrawerLink()(row.key);
  return (
    <a
      href={link.href}
      onClick={link.onClick}
      style={{ height: TIMELINE_ROW_HEIGHT }}
      className={cn(
        "flex items-center gap-2 overflow-hidden border-b border-border-subtle pr-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
        head
          ? "bg-[#FAF9FF] pl-3 hover:bg-[#F5F2FE] dark:bg-cat-violet-tint/45 dark:hover:bg-cat-violet-tint"
          : cn(
              child ? "pl-7" : "pl-3",
              moving
                ? "bg-surface-sunken"
                : done
                  ? "bg-[#FCFDFD] hover:bg-surface-sunken dark:bg-surface"
                  : "hover:bg-surface-sunken",
            ),
      )}
    >
      {head ? (
        <>
          <MaterialSymbol name={ms.bolt} size={18} className="text-cat-violet" />
          {/* Stitch's #7950F2 is 4.48:1 on the epic row; nearest passing (UI-48). */}
          <span className="w-16 shrink-0 font-mono text-[12px] font-semibold text-[#784EF0] dark:text-cat-violet">
            {row.key}
          </span>
          <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-foreground">
            {row.title}
          </span>
          {/* Stitch's #7950F2 is 4.2:1 on this ground at 10px; the ink shade (UI-48). */}
          <span className="shrink-0 rounded bg-[#EDE8FC] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-cat-violet-ink dark:bg-cat-violet-tint">
            Epic
          </span>
        </>
      ) : (
        <>
          <TypeIcon type={row.type} size={16} />
          <span
            className={cn(
              "w-16 shrink-0 font-mono text-[12px]",
              moving ? "font-medium text-accent" : "text-muted-foreground",
              done ? "line-through" : !moving && "font-medium",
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
          {moving ? (
            <span className="ml-auto shrink-0 whitespace-nowrap rounded bg-[#E9ECEF] px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground dark:bg-muted">
              Moving…
            </span>
          ) : (
            done && <MaterialSymbol name={ms.check} size={14} className="text-solid-green" />
          )}
        </>
      )}
    </a>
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
  const action =
    "rounded-full border border-[#E3E5E9] bg-surface px-[18px] py-2 text-[13px] font-medium text-foreground transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-border";
  return (
    <div className="flex flex-col items-center justify-center p-6 text-center" style={{ minHeight: BODY_MIN_H }}>
      <div className="flex max-w-[480px] flex-col items-center">
        <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[#F1EDFB] dark:bg-cat-violet-tint">
          {/* Stitch 14d's own drawing: a calendar with two dashes, not a font icon. */}
          <svg
            width={28}
            height={28}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-[#7A5CD6] dark:text-cat-violet"
            aria-hidden
          >
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
            <path d="M8 14h4" />
            <path d="M12 18h4" />
          </svg>
        </span>
        <h2 className="mb-1.5 text-[18px] font-semibold text-foreground">
          {narrowed ? "No dated issues match these filters" : "No dated issues yet"}
        </h2>
        <p className="mb-5 text-[14px] text-muted-foreground">
          {narrowed
            ? "Clear a filter to see more of the plan."
            : "Add a start and due date to an issue, or schedule one from Unscheduled below."}
        </p>
        {narrowed ? (
          <button type="button" onClick={onClear} className={action}>
            Clear filters
          </button>
        ) : (
          <Link href={`/projects/${projectId}/backlog`} className={action}>
            Go to Backlog
          </Link>
        )}
      </div>
      <p className="mt-7 flex items-center gap-1.5 text-[12px] text-muted-foreground">
        <MaterialSymbol name={ms.info} size={15} />
        Dependency arrows appear when issues have Blocks links.
      </p>
    </div>
  );
}

/**
 * Why a drag's preview dates clash with a link (Stitch 14e), naming the other
 * issue and its date, or null when they do not.
 */
function conflictText(
  id: string,
  links: TimelineDto["links"],
  spans: Map<string, Span>,
  rows: TimelineRowDto[],
): string | null {
  const keyOf = (rowId: string) => rows.find((r) => r.id === rowId)?.key ?? "another issue";
  for (const link of links) {
    if (link.dependentId !== id && link.blockerId !== id) continue;
    const blocker = spans.get(link.blockerId) ?? null;
    const dependent = spans.get(link.dependentId) ?? null;
    if (!blocker || !dependent || !isConflict(blocker, dependent)) continue;
    return link.dependentId === id
      ? `Starts before blocker ${keyOf(link.blockerId)} is due (${dayText(blocker.end)})`
      : `Ends after ${keyOf(link.dependentId)} is due to start (${dayText(dependent.start)})`;
  }
  return null;
}

/**
 * The project's Issues list with the chart's filters, nearest due first: where
 * to see every dated issue when the chart stops at its cap (audit P-6).
 */
function unscheduledListHref(projectId: string, filter: IssueFilter): string {
  const q = issueFilterToQuery({ ...filter, due: "NONE" });
  q.set("group", "none");
  return `/projects/${projectId}/issues?${q.toString()}`;
}

function issuesListHref(projectId: string, filter: IssueFilter): string {
  const q = issueFilterToQuery(filter);
  q.set("sort", "DUE_DATE_ASC");
  q.set("group", "none");
  return `/projects/${projectId}/issues?${q.toString()}`;
}
