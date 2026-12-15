"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import { StatusDot } from "@/features/issues/components/issue-meta";
import { TypeIcon } from "@/features/issues/components/issue-list-parts";
import { addDays, daysBetween, spanOf, startOfDay, toDayString } from "@/shared/lib/day";
import {
  buildCalendar,
  DAYS_PER_WEEK,
  type CalendarWeek,
} from "@/features/calendar/lib/grid";
import type { DragPayload } from "@/features/calendar/hooks/use-day-drag";
import type { CalendarEventDto } from "@/features/calendar/types/calendar.types";

// The grid (29_calendar.md §5).
//
// Bars are absolutely positioned over a seven-column week row rather than
// placed inside day cells: a multi-day bar has to cross cell boundaries, and a
// bar that lives inside one cell can only ever be one day wide (BR-3).

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Bar height (24) plus its 2px margin above and below (Stitch 15). */
const LANE_H = 28;
/** Room above the bars for the day number. */
const HEADER_H = 28;

const STATUS_TEXT: Record<string, string> = {
  TODO: "To do",
  IN_PROGRESS: "In progress",
  IN_REVIEW: "In review",
  DONE: "Done",
};

/**
 * A bar is a TINTED PILL with a colour accent, not a saturated block.
 *
 * The first version filled each bar with a solid status colour and white text.
 * On real data — where most issues run about a week — that turns a month into
 * horizontal stripes: the gridlines vanish behind the fill, every row shouts at
 * the same volume, and you cannot tell Tuesday from Thursday. A calendar's
 * background has to stay legible for the dates to mean anything.
 *
 * So: a pale wash, a 3px accent on the leading edge, and normal foreground
 * text. Colour still carries status, but as a mark rather than a floodlight —
 * the same reason Design Principles §2 pairs colour with a shape and never
 * lets it do the work alone.
 */
const STATUS_BAR: Record<string, string> = {
  TODO: "bg-muted hover:bg-border-subtle border-l-muted-foreground",
  IN_PROGRESS: "bg-cat-blue-tint hover:brightness-95 border-l-solid-blue",
  IN_REVIEW: "bg-cat-violet-tint hover:brightness-95 border-l-solid-violet",
  DONE: "bg-cat-green-tint hover:brightness-95 border-l-solid-green",
};

/** Only the two priorities worth interrupting for get a mark at this size. */
const PRIORITY_DOT: Record<string, string> = {
  HIGHEST: "bg-danger-ink",
  HIGH: "bg-solid-orange",
};

export function CalendarGrid({
  events,
  from,
  to,
  monthAnchor,
  today,
  canEdit,
  maxLanes,
  dragHandlers,
  draggingId,
  overDay,
  projectId,
}: {
  events: CalendarEventDto[];
  from: Date;
  to: Date;
  /** Which month is "this" one — days outside it are dimmed. Null in week view. */
  monthAnchor: Date | null;
  today: Date;
  canEdit: boolean;
  /** Bars per cell before the rest become "+N more" — month and week differ. */
  maxLanes: number;
  dragHandlers: (payload: DragPayload) => Record<string, unknown>;
  draggingId: string | null;
  overDay: string | null;
  /** For the "+N more" list's links. */
  projectId: string;
}) {
  const weeks = buildCalendar(events, from, to, maxLanes);
  const todayKey = toDayString(today);
  const anchorMonth = monthAnchor?.getUTCMonth();

  const single = weeks.length === 1;

  return (
    <div className="overflow-hidden rounded-[14px] border border-border bg-surface shadow-card">
      <div className="grid h-10 grid-cols-7 border-b border-border bg-surface-sunken">
        {WEEKDAYS.map((d, col) => {
          // Week view names the dates in the header too ("TUE 17", Stitch 15b);
          // a month's header is only the weekday.
          const day = single ? weeks[0]?.row.days[col] : undefined;
          const isToday = day ? toDayString(day) === todayKey : false;
          return (
            <div
              key={d}
              className={cn(
                "flex items-center gap-1.5 border-r border-border px-2.5 text-[12px] font-semibold uppercase text-muted-foreground last:border-r-0",
                single && "justify-center",
                isToday && "bg-[color-mix(in_srgb,hsl(var(--cat-violet-tint))_45%,transparent)] text-solid-violet",
              )}
            >
              {d}
              {day && (
                <span
                  className={cn(
                    "inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[13px] normal-case tabular-nums",
                    isToday ? "bg-solid-violet text-white" : "text-foreground",
                  )}
                >
                  {day.getUTCDate()}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {weeks.map((week) => (
        <WeekRow
          key={toDayString(week.row.start)}
          week={week}
          events={events}
          projectId={projectId}
          todayKey={todayKey}
          anchorMonth={anchorMonth}
          canEdit={canEdit}
          maxLanes={maxLanes}
          dragHandlers={dragHandlers}
          draggingId={draggingId}
          overDay={overDay}
          single={single}
        />
      ))}
    </div>
  );
}

function WeekRow({
  week,
  events,
  projectId,
  todayKey,
  anchorMonth,
  canEdit,
  maxLanes,
  dragHandlers,
  draggingId,
  overDay,
  single,
}: {
  week: CalendarWeek<CalendarEventDto>;
  events: CalendarEventDto[];
  projectId: string;
  todayKey: string;
  anchorMonth: number | undefined;
  canEdit: boolean;
  maxLanes: number;
  dragHandlers: (payload: DragPayload) => Record<string, unknown>;
  draggingId: string | null;
  overDay: string | null;
  single: boolean;
}) {
  // Size to what is actually in the row, not to the cap: an empty week must
  // not reserve twelve lanes of blank space, and a full one must not hide work
  // to stay short.
  const lanes = Math.min(maxLanes, Math.max(1, ...week.segments.map((s) => s.lane + 1)));
  // Week view names its dates in the header, so its bars start near the top.
  const headerH = single ? 12 : HEADER_H;
  const hasOverflow = week.overflow.some((n) => n > 0);
  const content = headerH + lanes * LANE_H + (hasOverflow ? 26 : 8);
  // The week view draws ONE row, so it gets the page's height rather than a
  // month row's — an 80px strip alone on a tall page reads as broken.
  const minHeight = single ? Math.max(460, content) : Math.max(112, content);

  return (
    <div
      className="relative grid grid-cols-7 border-b border-border last:border-b-0"
      style={{ minHeight }}
    >
      {week.row.days.map((day, col) => {
        const key = toDayString(day);
        const isToday = key === todayKey;
        const outside = anchorMonth !== undefined && day.getUTCMonth() !== anchorMonth;
        const weekend = col >= 5;
        const more = week.overflow[col] ?? 0;

        return (
          <div
            key={key}
            // The drop target (ADR-0048 §6). `data-day` is what the drag hook
            // hit-tests for — a discrete cell, which is exactly why this gesture
            // is offered here and refused on the Timeline's continuous axis.
            data-day={key}
            className={cn(
              "relative min-w-0 border-r border-border last:border-r-0 transition-colors",
              weekend && "bg-surface-sunken",
              single && isToday && "bg-[color-mix(in_srgb,hsl(var(--cat-violet-tint))_35%,transparent)]",
              overDay === key && "bg-cat-violet-tint ring-1 ring-inset ring-solid-violet",
            )}
          >
            {!single && (
              <div className="pointer-events-none px-2 pt-1.5">
                <span
                  className={cn(
                    "inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full text-[12px] tabular-nums",
                    isToday && "bg-solid-violet px-1 font-semibold text-white",
                    !isToday && outside && "font-medium text-muted-foreground",
                    !isToday && !outside && "font-medium text-foreground",
                  )}
                >
                  {day.getUTCDate()}
                </span>
              </div>
            )}

            {more > 0 && (
              <MoreButton
                day={day}
                more={more}
                top={headerH + lanes * LANE_H + 2}
                events={events}
                projectId={projectId}
              />
            )}
          </div>
        );
      })}

      {/* Bars float over the cells so they can span them. The layer ignores the
          pointer; each bar re-enables it, so a drop still hit-tests the cell
          underneath rather than the annotation on top of it.

          Offset with `top`, NOT with padding: an absolutely positioned child is
          placed against its container's PADDING box, so `paddingTop` here moves
          nothing and every bar lands on top of the day numbers. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0" style={{ top: headerH }}>
        {week.segments.map((seg) => (
          <EventBar
            key={`${seg.item.id}:${toDayString(week.row.start)}`}
            event={seg.item}
            startCol={seg.startCol}
            length={seg.length}
            lane={seg.lane}
            continuesBefore={seg.continuesBefore}
            continuesAfter={seg.continuesAfter}
            weekStart={week.row.start}
            canEdit={canEdit}
            dragging={draggingId === seg.item.id}
            dragHandlers={dragHandlers}
          />
        ))}
      </div>
    </div>
  );
}

function EventBar({
  event,
  startCol,
  length,
  lane,
  continuesBefore,
  continuesAfter,
  weekStart,
  canEdit,
  dragging,
  dragHandlers,
}: {
  event: CalendarEventDto;
  startCol: number;
  length: number;
  lane: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
  weekStart: Date;
  canEdit: boolean;
  dragging: boolean;
  dragHandlers: (payload: DragPayload) => Record<string, unknown>;
}) {
  const span = spanOf(event);
  // Which day of the event the grab landed on, so a drop puts that same day
  // under the cursor. Measured from the segment's first visible column, which
  // is where the pointer necessarily is for a bar cut by a week boundary.
  const grabOffsetDays = span ? daysBetween(span.start, addDays(weekStart, startCol)) : 0;

  // A 4px gutter each side so the cell borders stay visible between bars —
  // edge-to-edge fills are what made the grid disappear.
  const pct = (n: number) => `calc(${(n / DAYS_PER_WEEK) * 100}% + 4px)`;
  const done = event.status === "DONE";

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`${event.key} ${event.title}`}
      data-event-key={event.key}
      {...(canEdit ? dragHandlers({ id: event.id, grabOffsetDays }) : {})}
      className={cn(
        "pointer-events-auto absolute flex h-6 items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-md border-l-[3px] px-2 text-[12px] text-foreground transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
        STATUS_BAR[event.status] ?? STATUS_BAR.TODO,
        // Square off the cut end. The accent stays on a continued bar's left
        // edge, as in Stitch 15: the ← beside it says it began earlier.
        continuesBefore && "rounded-l-none",
        continuesAfter && "rounded-r-none",
        canEdit && "cursor-grab active:cursor-grabbing",
        dragging && "opacity-40",
        done && "text-muted-foreground",
      )}
      style={{
        left: pct(startCol),
        width: `calc(${(length / DAYS_PER_WEEK) * 100}% - 8px)`,
        top: lane * LANE_H + 2,
      }}
      title={`${event.key} · ${event.title}`}
    >
      {continuesBefore && (
        <span className="shrink-0" aria-hidden>
          ←
        </span>
      )}
      {/* Only HIGHEST and HIGH get a dot. A mark on every bar is not a signal,
          it is texture — and five priority colours at 6px is unreadable anyway. */}
      {PRIORITY_DOT[event.priority] && (
        <span
          className={cn("h-1.5 w-1.5 shrink-0 rounded-full", PRIORITY_DOT[event.priority])}
          aria-hidden
        />
      )}
      <span className="min-w-0 flex-1 truncate">
        <span className={cn("mr-1.5 font-mono text-[11px]", done && "line-through")}>
          {event.key}
        </span>
        <span className={cn(done && "line-through decoration-1")}>{event.title}</span>
      </span>
      {continuesAfter && (
        <span className="shrink-0" aria-hidden>
          →
        </span>
      )}
    </div>
  );
}

const POPOVER_DAY = { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" } as const;

/**
 * "+N more" and the day it opens, in full (BR-5, 15d): a popover beside the
 * day rather than a dialog over the month, so the week stays in view.
 */
function MoreButton({
  day,
  more,
  top,
  events,
  projectId,
}: {
  day: Date;
  more: number;
  top: number;
  events: CalendarEventDto[];
  projectId: string;
}) {
  const [open, setOpen] = useState(false);
  const dayStart = startOfDay(day).getTime();
  // Computed only when open: the list is the whole day, not just the hidden part.
  const onDay = open
    ? events.filter((e) => {
        const span = spanOf(e);
        return span ? span.start.getTime() <= dayStart && dayStart <= span.end.getTime() : false;
      })
    : [];
  const title = day.toLocaleDateString("en", POPOVER_DAY);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="absolute left-2 rounded px-1 text-[13px] font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          style={{ top }}
          aria-label={`${more} more on ${title}`}
        >
          +{more} more
        </button>
      </PopoverTrigger>
      <PopoverContent side="right" align="start" className="w-[340px] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-[14px] font-semibold text-foreground">
            {title} · {onDay.length} {onDay.length === 1 ? "issue" : "issues"}
          </h3>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close"
            className="rounded-full p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <MaterialSymbol name="close" size={18} />
          </button>
        </div>
        <ul className="max-h-[60vh] overflow-y-auto py-1.5">
          {onDay.map((e) => (
            <li key={e.id}>
              <Link
                href={`/projects/${projectId}/issues/${e.id}`}
                className="flex items-center gap-2 px-4 py-1.5 text-[13px] hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
              >
                <TypeIcon type={e.type} size={16} />
                <span className="shrink-0 font-mono text-[12px] text-muted-foreground">{e.key}</span>
                <span className="min-w-0 flex-1 truncate text-foreground">{e.title}</span>
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                  {STATUS_TEXT[e.status] ?? e.status}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** The same pill, for the "+N more" list and the drag ghost. */
export function EventChip({ event }: { event: CalendarEventDto }) {
  return (
    <span className="flex items-center gap-1.5 truncate rounded-md border border-border bg-background px-2 py-1 text-[12px] shadow-pop">
      <StatusDot status={event.status} />
      <span className="font-medium tabular-nums text-muted-foreground">{event.key}</span>
      <span className="truncate">{event.title}</span>
    </span>
  );
}
