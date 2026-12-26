"use client";

import { useIssueDrawerLink } from "@/features/issues/components/drawer/use-issue-drawer-link";
import { useState } from "react";
import { cn } from "@/shared/lib/utils";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import { TypeIcon } from "@/features/issues/components/issue-list-parts";
import { UserAvatar } from "@/shared/components/ui/avatar";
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
/** Stitch 15b's week view: 28px bars, 8px apart. */
const WEEK_LANE_H = 36;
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
// Stitch 15's edges: they are marks, not words, and pass 3:1 as drawn.
const STATUS_BAR: Record<string, string> = {
  TODO: "bg-muted hover:bg-border-subtle border-l-[#868E96] dark:border-l-muted-foreground",
  IN_PROGRESS: "bg-cat-blue-tint hover:brightness-95 border-l-brand",
  IN_REVIEW: "bg-[#F1EDFB] hover:brightness-95 border-l-cat-violet dark:bg-cat-violet-tint",
  DONE: "bg-cat-green-tint hover:brightness-95 border-l-solid-green",
};

/**
 * Only the two priorities worth interrupting for get a mark at this size.
 * Highest is Stitch's coral; High's amber #E59A2F is 2.3:1, so it takes the
 * amber ink instead (UI-48).
 */
const PRIORITY_DOT: Record<string, string> = {
  HIGHEST: "bg-danger",
  HIGH: "bg-warning-ink",
};

/** Stitch's today violet; white on it is 4.85:1. */
const TODAY_FILL = "bg-[#7A5CD6] text-white dark:bg-solid-violet";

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
  onOpen,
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
  /** Open an issue, by key, in the drawer (audit P-2, P-3, P-15). */
  onOpen: (key: string) => void;
}) {
  const weeks = buildCalendar(events, from, to, maxLanes);
  const todayKey = toDayString(today);
  const anchorMonth = monthAnchor?.getUTCMonth();

  const single = weeks.length === 1;

  return (
    <div className="overflow-hidden rounded-[14px] border border-border bg-surface">
      <div
        className={cn(
          "grid grid-cols-7 border-b border-border",
          single ? "h-14 bg-surface" : "h-10 bg-surface-sunken",
        )}
      >
        {WEEKDAYS.map((d, col) => {
          // Week view names the dates in the header too ("TUE 17", Stitch 15b);
          // a month's header is only the weekday.
          const day = single ? weeks[0]?.row.days[col] : undefined;
          const isToday = day ? toDayString(day) === todayKey : false;
          if (!single || !day) {
            return (
              <div
                key={d}
                className="flex items-center border-r border-border px-2.5 text-[12px] font-semibold uppercase text-muted-foreground last:border-r-0"
              >
                {d}
              </div>
            );
          }
          // Stitch 15b's week header: weekday over a 13px date, today circled.
          return (
            <div
              key={d}
              className={cn(
                "flex items-center justify-center gap-1.5 border-r border-[#ECEEF1] last:border-r-0 dark:border-border",
                col >= 5 && "bg-[#F9FAFB] dark:bg-surface-sunken",
                isToday && "bg-[rgba(241,237,251,0.4)] dark:bg-cat-violet-tint/40",
              )}
            >
              <span
                className={cn(
                  "text-[11px] font-semibold uppercase tracking-wider",
                  isToday ? "text-[#7A5CD6] dark:text-cat-violet-ink" : "text-muted-foreground",
                )}
              >
                {d}
              </span>
              {isToday ? (
                <span
                  className={cn(
                    "flex size-6 items-center justify-center rounded-full text-[12px] font-semibold tabular-nums",
                    TODAY_FILL,
                  )}
                >
                  {day.getUTCDate()}
                </span>
              ) : (
                <span className="text-[13px] font-semibold tabular-nums text-foreground">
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
          onOpen={onOpen}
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
  onOpen,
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
  onOpen: (key: string) => void;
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
  const laneH = single ? WEEK_LANE_H : LANE_H;
  const hasOverflow = week.overflow.some((n) => n > 0);
  const content = headerH + lanes * laneH + (hasOverflow ? 26 : 8);
  // The week view draws ONE row, so it gets the page's height rather than a
  // month row's — an 80px strip alone on a tall page reads as broken.
  const minHeight = single ? Math.max(464, content) : Math.max(112, content);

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
              "relative min-w-0 border-r last:border-r-0 transition-colors",
              single ? "border-border-subtle" : "border-border",
              weekend && "bg-[#F9FAFB] dark:bg-surface-sunken",
              single && isToday && "bg-[rgba(241,237,251,0.4)] dark:bg-cat-violet-tint/40",
              // Stitch 15c's drop target.
              overDay === key &&
                "bg-[#F1EDFB] outline-dashed outline-2 -outline-offset-2 outline-[#7A5CD6] dark:bg-cat-violet-tint dark:outline-cat-violet",
            )}
          >
            {!single && (
              <div className="pointer-events-none px-2 pt-1.5 text-[12px] font-medium leading-[18px] tabular-nums">
                {isToday ? (
                  <span
                    className={cn(
                      "inline-flex size-[22px] items-center justify-center rounded-full font-semibold",
                      TODAY_FILL,
                    )}
                  >
                    {day.getUTCDate()}
                  </span>
                ) : (
                  // Outside the month: #5F6672, not Stitch's #9AA0A6 (2.6:1), UI-48.
                  <span className={outside ? "text-muted-foreground" : "text-foreground"}>
                    {day.getUTCDate()}
                  </span>
                )}
              </div>
            )}

            {more > 0 && (
              <MoreButton
                day={day}
                more={more}
                top={headerH + lanes * laneH + 2}
                events={events}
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
            week={single}
            weekStart={week.row.start}
            canEdit={canEdit}
            dragging={draggingId === seg.item.id}
            dragHandlers={dragHandlers}
            onOpen={onOpen}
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
  week,
  weekStart,
  canEdit,
  dragging,
  dragHandlers,
  onOpen,
}: {
  onOpen: (key: string) => void;
  event: CalendarEventDto;
  startCol: number;
  length: number;
  lane: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
  /** Stitch 15b's taller, heavier week-view bar. */
  week: boolean;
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
  // BR-22: who owns the bar is half of "what's due, and by whom".
  const owner = event.assignee?.name ?? "Unassigned";

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`${event.key} ${event.title}, ${event.assignee ? `assigned to ${owner}` : "unassigned"}`}
      data-event-key={event.key}
      {...(canEdit ? dragHandlers({ id: event.id, grabOffsetDays }) : {})}
      // A viewer's bar starts no gesture, so its click opens the issue here;
      // Enter and Space open it for everyone (audit P-2, P-3).
      onClick={canEdit ? undefined : () => onOpen(event.key)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(event.key);
        }
      }}
      className={cn(
        "pointer-events-auto absolute flex items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-md border-l-[3px] px-2 text-[12px] text-foreground transition-colors",
        week ? "h-7 font-medium" : "h-6",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
        // Every segment keeps its corners, as in Stitch 15; the ← and → say
        // the bar carries on into the next week.
        STATUS_BAR[event.status] ?? STATUS_BAR.TODO,
        canEdit && "cursor-grab active:cursor-grabbing",
        dragging && "opacity-40",
        done && "text-muted-foreground",
      )}
      style={{
        left: pct(startCol),
        width: `calc(${(length / DAYS_PER_WEEK) * 100}% - 8px)`,
        top: week ? lane * WEEK_LANE_H : lane * LANE_H + 2,
      }}
      title={`${event.key} · ${event.title} · ${owner}`}
    >
      {continuesBefore && (
        <span className={cn("shrink-0", week && "font-semibold text-brand")} aria-hidden>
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
        <span
          className={cn("mr-1.5 font-mono text-[11px]", week && "font-semibold", done && "line-through")}
        >
          {event.key}
        </span>
        <span className={cn(done && "line-through decoration-1")}>{event.title}</span>
      </span>
      {/* After the title, so a narrow one-day bar keeps the key readable and
          loses the face last. The bar's own label and tooltip name the person. */}
      {event.assignee ? (
        <UserAvatar
          name={event.assignee.name}
          src={event.assignee.avatarUrl}
          title={owner}
          className={cn("shrink-0", week ? "size-[18px] text-[8px]" : "size-4 text-[7px]")}
        />
      ) : (
        <span
          aria-hidden
          title={owner}
          className={cn(
            "shrink-0 rounded-full border border-dashed border-control-off",
            week ? "size-[18px]" : "size-4",
          )}
        />
      )}
      {continuesAfter && (
        <span className={cn("shrink-0", week && "font-semibold text-brand")} aria-hidden>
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
}: {
  day: Date;
  more: number;
  top: number;
  events: CalendarEventDto[];
}) {
  const [open, setOpen] = useState(false);
  const drawerLink = useIssueDrawerLink();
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
          className="absolute left-2 rounded px-1 text-[12px] font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          style={{ top }}
          aria-label={`${more} more on ${title}`}
        >
          +{more} more
        </button>
      </PopoverTrigger>
      {/* Stitch 15d opens the list beside the day's column, not the link, so
          the anchor is the whole cell. After the trigger, not before: Radix
          keeps whichever anchor registered last, and the trigger registers
          itself on first render. */}
      <PopoverAnchor className="pointer-events-none absolute inset-0" />
      <PopoverContent
        side="right"
        align="start"
        sideOffset={4}
        className="w-[340px] rounded-[16px] px-3.5 py-3 shadow-[0_12px_32px_rgba(16,24,40,0.12)]"
      >
        {/* Stitch 15d's caret: the card's own white with its border on the two
            outer sides, pointing back at the day. */}
        <PopoverPrimitive.Arrow asChild width={10} height={5}>
          <svg viewBox="0 0 10 5" aria-hidden>
            <path d="M0 0 L5 5 L10 0" className="fill-popover stroke-border" />
          </svg>
        </PopoverPrimitive.Arrow>
        <div className="mb-2 flex items-center justify-between border-b border-border-subtle pb-2">
          <h3 className="text-[13px] font-semibold text-foreground">
            {title} · {onDay.length} {onDay.length === 1 ? "issue" : "issues"}
          </h3>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close"
            className="rounded px-1 text-[16px] leading-none text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            ×
          </button>
        </div>
        <ul className="flex max-h-[60vh] flex-col gap-1.5 overflow-y-auto">
          {onDay.map((e) => {
            const link = drawerLink(e.key);
            return (
            <li key={e.id}>
              <a
                href={link.href}
                onClick={(ev) => {
                  link.onClick(ev);
                  setOpen(false);
                }}
                className="flex items-center justify-between gap-1.5 rounded text-[12px] text-foreground hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <TypeIcon type={e.type} size={15} />
                  <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{e.key}</span>
                  <span className="truncate">{e.title}</span>
                </span>
                <span className="shrink-0 rounded-full bg-muted px-1.5 py-px text-[10px] font-medium text-muted-foreground">
                  {STATUS_TEXT[e.status] ?? e.status}
                </span>
              </a>
            </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** What follows the pointer while an issue is dragged: Stitch 15c's tilted card. */
export function DragGhost({ event }: { event: CalendarEventDto }) {
  return (
    <span className="flex w-[220px] rotate-2 items-center gap-1.5 rounded-2xl border border-border bg-surface px-3 py-2 shadow-[0_8px_24px_rgba(16,24,40,0.16)]">
      <TypeIcon type={event.type} size={16} />
      <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{event.key}</span>
      <span className="truncate text-[12px] font-medium text-foreground">{event.title}</span>
    </span>
  );
}
