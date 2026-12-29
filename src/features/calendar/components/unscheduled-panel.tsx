"use client";

import { useState } from "react";
import Link from "next/link";
import { useIssueDrawerLink } from "@/features/issues/components/drawer/use-issue-drawer-link";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { TypeIcon } from "@/features/issues/components/issue-list-parts";
import { DateField } from "@/features/timeline/components/date-field";
import type { DragPayload } from "@/features/calendar/hooks/use-day-drag";
import type { CalendarEventDto } from "@/features/calendar/types/calendar.types";

// Issues with no due date, and the two ways onto the grid (BR-7, BR-18) —
// Stitch 15's panel.
//
// Dragging a row onto a day is the natural gesture and it ships here — a day
// cell is a discrete drop target, which is exactly the thing the Timeline's
// continuous axis could not offer (28_timeline BR-12).
//
// The date field under each row is not a lesser fallback, it is the keyboard
// path: a drag-only control is unusable for anyone not using a mouse, and
// "ships a gesture, forgets the keyboard" is how a feature becomes an
// accessibility bug.

/** Rows shown before "View all" (Stitch 15). */
const SHOWN = 4;

const DAY_LABEL = { month: "short", day: "numeric", timeZone: "UTC" } as const;

/** "Nov 3" for a `YYYY-MM-DD` day. */
export function shortDay(day: string): string {
  return new Date(`${day}T00:00:00.000Z`).toLocaleDateString("en", DAY_LABEL);
}

/** The message for a due date before the issue's start (BR-18). */
export function beforeStartMessage(startDate: string): string {
  return `Starts ${shortDay(startDate)} — pick that day or later.`;
}

export function UnscheduledPanel({
  items,
  total,
  canEdit,
  dragHandlers,
  draggingId,
  onSchedule,
  listHref,
}: {
  /** The project's Issues list of these same undated issues. */
  listHref: string;
  items: CalendarEventDto[];
  /** The true count (BR-17); `items` holds at most the first 50. */
  total: number;
  canEdit: boolean;
  dragHandlers: (payload: DragPayload) => Record<string, unknown>;
  draggingId: string | null;
  onSchedule: (event: CalendarEventDto, day: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? items : items.slice(0, SHOWN);

  return (
    <aside
      aria-labelledby="unscheduled-heading"
      className="rounded-[14px] border border-border bg-surface p-4"
    >
      <div className="mb-1 flex items-center gap-2">
        <h2 id="unscheduled-heading" className="text-[15px] font-semibold text-foreground">
          Unscheduled
        </h2>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
          {total.toLocaleString()}
        </span>
      </div>
      <p className="mb-3 text-[13px] text-muted-foreground">
        {items.length === 0
          ? "Every issue here has a due date."
          : canEdit
            ? "Drag onto a day, or pick a due date."
            : "These have no due date yet."}
      </p>

      {items.length > 0 && (
        <ul className={cn("flex flex-col gap-2.5", expanded && "max-h-[60vh] overflow-y-auto pr-1")}>
          {shown.map((item) => (
            <PanelRow
              key={item.id}
              item={item}
              canEdit={canEdit}
              dragging={draggingId === item.id}
              dragHandlers={dragHandlers}
              onSchedule={onSchedule}
            />
          ))}
        </ul>
      )}

      {items.length > 0 && (
        <p className="mt-3 text-[12px] text-muted-foreground">
          Showing {shown.length} of {total.toLocaleString()}
          {/* The button says how many it shows, the rest are a link (audit P-18). */}
          {items.length > SHOWN && (
            <>
              {" · "}
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                {expanded ? "Show fewer" : `Show ${items.length.toLocaleString()}`}
              </button>
            </>
          )}
          {total > items.length && (
            <>
              {" · "}
              <Link
                href={listHref}
                className="font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                All {total.toLocaleString()} in Issues →
              </Link>
            </>
          )}
        </p>
      )}
    </aside>
  );
}

function PanelRow({
  item,
  canEdit,
  dragging,
  dragHandlers,
  onSchedule,
}: {
  item: CalendarEventDto;
  canEdit: boolean;
  dragging: boolean;
  dragHandlers: (payload: DragPayload) => Record<string, unknown>;
  onSchedule: (event: CalendarEventDto, day: string) => void;
}) {
  const [day, setDay] = useState("");
  const [error, setError] = useState<string | null>(null);
  const link = useIssueDrawerLink()(item.key);

  function pick(value: string) {
    setDay(value);
    setError(null);
    // A native date field reports every keystroke as a date — typing the year
    // passes through 0002, 0020 and 0202 on the way to 2026 — so only a whole,
    // plausible date schedules. The picker sends one complete value.
    const year = Number(value.slice(0, 4));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || year < 2000 || year > 2100) return;
    if (item.startDate && value < item.startDate) {
      setError(beforeStartMessage(item.startDate));
      return;
    }
    onSchedule(item, value);
  }

  return (
    <li
      className={cn(
        // Stitch 15: a 56px row, title on top and the field at the foot.
        "flex min-h-14 flex-col justify-between border-b border-border-subtle pb-2",
        // Stitch 15c: the row being dragged stays as a dashed, faded outline.
        dragging && "rounded-lg opacity-40 outline-dashed outline-1 outline-offset-2 outline-[#9AA0A6]",
      )}
    >
      <div
        // The whole row is the drag handle; a click on it (no travel) opens the
        // issue, the same rule as a bar (BR-14).
        {...(canEdit ? dragHandlers({ id: item.id, grabOffsetDays: 0 }) : {})}
        className={cn(
          "flex items-center gap-1.5 overflow-hidden",
          canEdit && "cursor-grab active:cursor-grabbing",
        )}
        title={`${item.key} · ${item.title}`}
      >
        {canEdit && (
          // Stitch's #9AA0A6 is 2.6:1; the outline grey that passes (UI-48).
          <MaterialSymbol name={ms.drag_indicator} size={16} className="text-star-empty" />
        )}
        <TypeIcon type={item.type} size={16} />
        <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{item.key}</span>
        {/* A link too, so a viewer and the keyboard can open it (audit P-4);
            for an editor a press on the row is still the drag-or-click above. */}
        <a
          href={link.href}
          onClick={link.onClick}
          className="truncate text-[12px] font-medium text-foreground hover:text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {item.title}
        </a>
      </div>

      {item.startDate && (
        <p className="mt-1 pl-[22px] text-[11px] text-muted-foreground">
          Starts {shortDay(item.startDate)}
        </p>
      )}

      {canEdit && (
        <div className="pl-[22px]">
          <DateField
            tight
            value={day}
            min={item.startDate ?? undefined}
            onChange={pick}
            placeholder="Due date"
            icon={ms.calendar_today}
            label={`Due date for ${item.key}`}
            invalid={Boolean(error)}
            describedBy={error ? `due-error-${item.id}` : undefined}
          />
          {error && (
            <p id={`due-error-${item.id}`} role="alert" className="mt-1 text-[11px] text-danger-ink">
              {error}
            </p>
          )}
        </div>
      )}
    </li>
  );
}
