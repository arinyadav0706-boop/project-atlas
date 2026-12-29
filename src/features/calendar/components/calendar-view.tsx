"use client";

import { openIssueDrawer, replaceViewQuery } from "@/features/issues/lib/issue-drawer-url";
import { useIssueChanged } from "@/features/issues/components/drawer/issue-changed";
import { useOrgToday } from "@/shared/hooks/use-org-today";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { SegmentedControl } from "@/shared/components/ui/segmented-control";
import { Skeleton } from "@/shared/components/ui/skeleton";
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
  addDays,
  addMonths,
  daysBetween,
  spanOf,
  startOfDay,
  startOfMonth,
  toDayString,
} from "@/shared/lib/day";
import {
  MAX_LANES_PER_DAY,
  MAX_LANES_PER_WEEK_VIEW,
  monthWindow,
  weekWindow,
} from "@/features/calendar/lib/grid";
import { CalendarGrid, DragGhost } from "@/features/calendar/components/calendar-grid";
import {
  beforeStartMessage,
  UnscheduledPanel,
} from "@/features/calendar/components/unscheduled-panel";
import { useDayDrag, type DragPayload } from "@/features/calendar/hooks/use-day-drag";
import type {
  CalendarDto,
  CalendarEventDto,
} from "@/features/calendar/types/calendar.types";

// The Calendar (29_calendar.md §5, ADR-0048; Stitch 15, ADR-0071).

export type CalendarMode = "MONTH" | "WEEK";
type Mode = CalendarMode;

const MODES = [
  { value: "MONTH", label: "Month" },
  { value: "WEEK", label: "Week" },
] as const satisfies readonly { value: Mode; label: string }[];

const MONTH_LABEL = { month: "long", year: "numeric", timeZone: "UTC" } as const;
const RANGE_START = { day: "numeric", month: "short", timeZone: "UTC" } as const;

export function CalendarView({
  projectId,
  people,
  fields,
  currentUserId,
  initialFilter,
  initialMode = "MONTH",
  initialDate = null,
}: {
  projectId: string;
  people: PersonOption[];
  fields: CustomFieldDefinitionDto[];
  currentUserId: string;
  initialFilter: IssueFilter;
  /** `?mode=` and `?date=` from the address (audit P-16). */
  initialMode?: Mode;
  initialDate?: string | null;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<IssueFilter>(initialFilter);
  const [mode, setMode] = useState<Mode>(initialMode);
  // One clock for the whole render: reading `new Date()` in several places
  // could put the today-pill and an event on different days across midnight.
  // Today on the organization's clock (ADR-0095).
  const today = useOrgToday();
  // The day shown: a day the reader moved to, or null to follow today, which
  // can change under the page (the organization's midnight).
  const [pinned, setPinned] = useState<Date | null>(() =>
    initialDate ? startOfDay(`${initialDate}T00:00:00.000Z`) : null,
  );
  const anchor = pinned ?? today;
  const [data, setData] = useState<CalendarDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  // Guards a slow response landing after a faster later one.
  const requestId = useRef(0);

  const window = useMemo(
    () => (mode === "MONTH" ? monthWindow(anchor) : weekWindow(anchor)),
    [mode, anchor],
  );

  const load = useCallback(
    async (next: IssueFilter, from: Date, to: Date) => {
      const id = ++requestId.current;
      setLoading(true);
      try {
        const q = issueFilterToQuery(next);
        q.set("from", toDayString(from));
        q.set("to", toDayString(to));
        const res = await apiRequest<CalendarDto>(
          `/api/projects/${projectId}/calendar?${q.toString()}`,
        );
        if (id !== requestId.current) return;
        setData(res);
      } catch (error) {
        if (id !== requestId.current) return;
        toast.error(error instanceof Error ? error.message : "Couldn't load the calendar.");
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [projectId],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches from the server; the synchronous setState is that request's loading flag
    void load(filter, window.from, window.to);
  }, [filter, window, load]);

  // Filters, Month or Week, and the day shown live in the address, so a
  // reload or Back from an issue returns to the same month (audit P-16). The
  // day is left out while it is today, so a bookmark keeps opening on now.
  // Only after a change of the user's (28_timeline: the arrival address is
  // already right, and a first-render write breaks Back).
  const arrived = useRef({ filter, mode, pinned });
  useEffect(() => {
    const a = arrived.current;
    if (filter === a.filter && mode === a.mode && pinned === a.pinned) return;
    const q = issueFilterToQuery(filter);
    if (q.toString() === "") q.set("all", "1");
    if (mode !== "MONTH") q.set("mode", mode);
    if (pinned) q.set("date", toDayString(pinned));
    replaceViewQuery(q);
  }, [filter, mode, pinned]);

  // The drawer says when it changed an issue; the grid re-reads its dates.
  const reloadAfterDrawer = useCallback(
    () => void load(filter, window.from, window.to),
    [load, filter, window],
  );
  useIssueChanged(reloadAfterDrawer);

  const byId = useMemo(() => {
    const map = new Map<string, CalendarEventDto>();
    for (const e of data?.events ?? []) map.set(e.id, e);
    for (const e of data?.unscheduled ?? []) map.set(e.id, e);
    return map;
  }, [data]);

  /**
   * Persist a move. Both dates shift together so the duration survives (BR-6),
   * and an event that had no `startDate` keeps not having one — sending a start
   * it never had would silently convert "due Friday" into "a one-day job on
   * Friday", which is a different claim.
   */
  const commit = useCallback(
    async (event: CalendarEventDto, newDue: Date, newStart: Date | null) => {
      try {
        await apiRequest(`/api/issues/${event.id}/schedule`, {
          method: "PATCH",
          body: {
            dueDate: toDayString(newDue),
            ...(newStart ? { startDate: toDayString(newStart) } : {}),
            expectedVersion: event.version,
          },
        });
        await load(filter, window.from, window.to);
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Couldn't reschedule that.");
        // Whatever went wrong, the grid is now a guess. Re-read rather than
        // leave a bar where the server did not put it.
        await load(filter, window.from, window.to);
      }
    },
    [filter, window, load, router],
  );

  const onDrop = useCallback(
    (payload: DragPayload, day: string) => {
      const event = byId.get(payload.id);
      if (!event) return;
      const target = startOfDay(`${day}T00:00:00.000Z`);
      const span = spanOf(event);

      // From the unscheduled panel: the day you drop on IS the due date, and
      // the issue stays one day long (BR-7).
      if (!span) {
        // BR-18: a start already set is kept, so the due date may not come
        // before it. Said here, naming the start, rather than as the API's 409.
        if (event.startDate && day < event.startDate) {
          toast.error(beforeStartMessage(event.startDate));
          return;
        }
        void commit(event, target, null);
        return;
      }

      // Preserve the grab offset, so the day you picked up lands where you
      // dropped it, then carry the duration with it.
      const newStart = addDays(target, -payload.grabOffsetDays);
      const duration = daysBetween(span.start, span.end);
      const newDue = addDays(newStart, duration);
      if (toDayString(newDue) === event.dueDate && toDayString(newStart) === event.startDate) {
        return; // Dropped where it already was.
      }
      void commit(event, newDue, event.startDate ? newStart : null);
    },
    [byId, commit],
  );

  // In the drawer, like Board and Backlog (audit P-15).
  const onClickEvent = useCallback(
    (payload: DragPayload) => {
      const event = byId.get(payload.id);
      if (event) openIssueDrawer(event.key);
    },
    [byId],
  );

  const { handlers, preview } = useDayDrag({ onDrop, onClick: onClickEvent });

  // "November 2026", or "Nov 16 – 22, 2026" in week view (Stitch 15b).
  const title =
    mode === "MONTH"
      ? startOfMonth(anchor).toLocaleDateString("en", MONTH_LABEL)
      : weekTitle(window.from, window.to);

  const step = (dir: 1 | -1) =>
    setPinned(mode === "MONTH" ? addMonths(anchor, dir) : addDays(anchor, dir * 7));

  return (
    <div className="flex flex-col gap-4">
      {/* Stitch 15: title and paging, the filters, and the view switch, spread
          across one line. */}
      <div className="flex flex-wrap items-center justify-between gap-3 whitespace-nowrap">
        <div className="flex items-center gap-2.5">
          <h2 className="whitespace-nowrap text-[24px] font-semibold tracking-[-0.01em] text-foreground">
            {title}
          </h2>
          <div className="ml-1 flex items-center gap-1">
            <button type="button" onClick={() => step(-1)} aria-label="Previous" className={ROUND}>
              <MaterialSymbol name={ms.chevron_left} size={18} />
            </button>
            <button type="button" onClick={() => step(1)} aria-label="Next" className={ROUND}>
              <MaterialSymbol name={ms.chevron_right} size={18} />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setPinned(null)}
            className={cn(PILL, "px-3.5 text-[12px]")}
          >
            Today
          </button>
        </div>

        <WorkspaceFilterRow
          look="calendar"
          filter={filter}
          people={people}
          currentUserId={currentUserId}
          onChange={setFilter}
          moreOpen={moreOpen}
          onMoreOpenChange={setMoreOpen}
          moreFilters={<MoreFiltersPanel filter={filter} fields={fields} onChange={setFilter} />}
        />

        <SegmentedControl
          label="Calendar view"
          look="toolbar"
          value={mode}
          options={MODES}
          onChange={setMode}
        />
      </div>

      {data?.truncated && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-[20px] bg-warning-tint px-4 py-2.5 text-[12px] font-medium text-warning-ink"
        >
          <MaterialSymbol name={ms.warning} size={16} />
          More issues fall in this window than the calendar draws. Narrow the filters to see
          the rest.
        </p>
      )}

      {/* Grid and panel side by side (ADR-0048 §6).

          The panel started under the grid, which made its whole reason for
          existing unreachable: a six-week month is taller than a laptop
          viewport, so dragging a row onto a day meant scrolling the page
          mid-drag. A drop target you cannot see is not a drop target. */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        <div className="min-w-0 flex-1">
          {loading && !data ? (
            <div className="space-y-2 rounded-[14px] border border-border bg-surface p-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : (
            <>
              {data && data.events.length === 0 && (
                // An empty month and a narrow filter look the same; say which
                // this is above the grid, which still shows the days.
                <p className="mb-2 text-[12px] text-muted-foreground">
                  {Object.keys(filter).some((k) => k !== "openOnly")
                    ? "Nothing due in this window matches these filters."
                    : "Nothing is due in this window. Try another month, or pick a due date for an issue on the right."}
                </p>
              )}
              <CalendarGrid
                events={data?.events ?? []}
                from={window.from}
                to={window.to}
                monthAnchor={mode === "MONTH" ? startOfMonth(anchor) : null}
                today={today}
                canEdit={Boolean(data?.canEdit)}
                maxLanes={mode === "MONTH" ? MAX_LANES_PER_DAY : MAX_LANES_PER_WEEK_VIEW}
                dragHandlers={handlers}
                draggingId={preview?.id ?? null}
                overDay={preview?.overDay ?? null}
                onOpen={openIssueDrawer}
              />
            </>
          )}
        </div>

        <div className="w-full shrink-0 xl:sticky xl:top-4 xl:w-[300px]">
          <UnscheduledPanel
            // Remounted per response so typed dates do not outlive their rows.
            key={data ? data.unscheduled.map((u) => `${u.id}:${u.version}`).join() : "none"}
            items={data?.unscheduled ?? []}
            total={data?.unscheduledTotal ?? 0}
            canEdit={Boolean(data?.canEdit)}
            dragHandlers={handlers}
            draggingId={preview?.id ?? null}
            listHref={`/projects/${projectId}/issues?${(() => {
              const q = issueFilterToQuery({ ...filter, due: "NONE" });
              q.set("group", "none");
              return q.toString();
            })()}`}
            onSchedule={(event, day) =>
              void commit(event, startOfDay(`${day}T00:00:00.000Z`), null)
            }
          />
        </div>
      </div>

      {/* The drag ghost. Fixed to the viewport and ignoring the pointer, so it
          never becomes the thing the drop hit-tests against. */}
      {preview && byId.get(preview.id) && (
        <div
          className="pointer-events-none fixed z-50 -translate-y-1/2 translate-x-3"
          style={{ left: preview.x, top: preview.y }}
        >
          <DragGhost event={byId.get(preview.id)!} />
        </div>
      )}

    </div>
  );
}

const ROUND =
  "flex size-8 items-center justify-center rounded-full border border-border bg-surface text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";

/** "Nov 16 – 22, 2026"; "Nov 30 – Dec 6, 2026"; "Dec 28, 2026 – Jan 3, 2027". */
function weekTitle(from: Date, to: Date): string {
  const year = to.getUTCFullYear();
  if (from.getUTCFullYear() !== year) {
    return `${from.toLocaleDateString("en", RANGE_START)}, ${from.getUTCFullYear()} – ${to.toLocaleDateString("en", RANGE_START)}, ${year}`;
  }
  const start = from.toLocaleDateString("en", RANGE_START);
  const end =
    from.getUTCMonth() === to.getUTCMonth()
      ? String(to.getUTCDate())
      : to.toLocaleDateString("en", RANGE_START);
  return `${start} – ${end}, ${year}`;
}
