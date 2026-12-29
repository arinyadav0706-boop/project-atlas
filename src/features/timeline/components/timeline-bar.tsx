"use client";

import { useCallback, useRef, useState } from "react";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  barBox,
  daysBetween,
  DRAG_THRESHOLD_PX,
  PX_PER_DAY,
  resolveDrag,
  type Axis,
  type DragMode,
  type DragShift,
  type Span,
} from "@/features/timeline/lib/scale";
import type { TimelineRowDto } from "@/features/timeline/types/timeline.types";

// One bar, and the drag that moves it (ADR-0047 §8).
//
// Pointer events and a pixels-per-day constant, not dnd-kit: dnd-kit sorts
// lists, and this is free positioning against a scale where the whole job is
// translating a pixel offset into a date. Pointer capture means a fast drag
// that outruns the cursor still ends on this element rather than being lost.
//
// The live gesture lives in a ref, and only the *preview* lives in state
// (BR-15). React state is for painting; it is not a reliable record of what
// the hand just did, because the pointerup handler can run against a render
// that has not caught up. The ref is written synchronously on every move, so
// the decision made on release is always about the gesture that actually
// happened.

// Stitch 14: solid by status, Done a 40% green wash, an epic's own dates a
// violet wash, a roll-up dashed with a lock. Stitch's flat bars (`shadow-xs`
// draws nothing in its Tailwind), so none here either.
//
// Fills are Stitch's (UI-48, revised 2026-12-16). White words on To do's
// #ADB5BD are 2.1:1, so the fill stays and the words turn dark (9.4:1, 5.9 on
// its #868E96 hover). In Progress sits on solid-blue, Stitch's #2F7EDA moved
// just enough for white words; In Review's #7950F2 passes as drawn.
const STATUS_FILL: Record<string, string> = {
  TODO: "bg-neutral text-[#0B0D12] hover:bg-[#868E96] dark:text-white dark:hover:bg-neutral",
  IN_PROGRESS: "bg-solid-blue text-white",
  IN_REVIEW: "bg-cat-violet text-white",
  DONE: "border border-cat-green bg-cat-green/40 text-cat-green-ink",
};
const EPIC_FILL =
  "border-[1.5px] border-cat-violet bg-cat-violet/35 text-[#5C38BF] dark:text-cat-violet-ink font-semibold";
const ROLLUP_FILL =
  "border-2 border-dashed border-cat-violet bg-cat-violet-tint/45 text-cat-violet font-semibold";
/** A one-day bar with no start: an empty grey pill, its key beside it. */
const DUE_ONLY_FILL = "rounded-full border border-neutral bg-[#CED4DA] dark:bg-muted";

/** A bar narrower than its key plus padding shows the key just outside it. */
const keyFits = (key: string, width: number) => width >= key.length * 7 + 18;
/** Above this there is room for the title after the key. */
const TITLE_INSIDE_PX = 110;

const DUE_LABEL = { month: "short", day: "numeric", timeZone: "UTC" } as const;
const dayText = (d: Date) => d.toLocaleDateString("en", DUE_LABEL);

/** Stitch's grips: white on a solid bar, grey on a washed one. */
function Grip({ dark, faint }: { dark: boolean; faint?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "h-3 w-1 shrink-0 rounded-[2px]",
        dark ? "bg-[rgba(95,102,114,0.45)]" : "bg-white/65",
        faint && "opacity-50",
      )}
    />
  );
}

export function TimelineBar({
  row,
  span,
  axis,
  canEdit,
  onCommit,
  onSelect,
  onPreview,
  liveConflict,
  today,
}: {
  row: TimelineRowDto;
  span: Span;
  axis: Axis;
  canEdit: boolean;
  /** The chart's one clock, for "Overdue". */
  today: Date;
  /** Days to shift each edge. Called once, on release. */
  onCommit: (row: TimelineRowDto, startShift: number, endShift: number) => void;
  onSelect: (row: TimelineRowDto) => void;
  /** The preview dates while dragging, so arrows and counts can follow; null on release. */
  onPreview: (rowId: string, span: Span | null) => void;
  /** Why the preview dates clash with a link (Stitch 14e), or null. */
  liveConflict: string | null;
}) {
  // Live offsets during a drag, in days. Kept local so the whole chart does not
  // re-render on every pointer move — only this bar does; the chart hears only
  // when the dates change. This is the PAINT copy; the ref below is the record
  // of record.
  const [preview, setPreview] = useState<DragShift | null>(null);
  const drag = useRef<{
    mode: DragMode;
    originX: number;
    /** Has the pointer travelled far enough for this to be a drag, not a click? */
    moved: boolean;
    shift: DragShift;
  } | null>(null);

  // BR-6: a rolled-up epic is computed from its children, so there is nothing
  // here to drag. Read-only, and drawn differently so that is visible.
  const draggable = canEdit && !row.rolledUp;

  const onPointerDown = useCallback(
    (mode: DragMode) => (e: React.PointerEvent) => {
      if (!draggable) return;
      e.preventDefault();
      e.stopPropagation();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      drag.current = { mode, originX: e.clientX, moved: false, shift: { start: 0, end: 0 } };
      // Deliberately no setPreview here: a press that turns out to be a click
      // should not cost a render, and `preview` staying null is what tells the
      // bar it is not currently being dragged.
    },
    [draggable],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const state = drag.current;
      if (!state) return;
      const dx = e.clientX - state.originX;
      // Below the threshold this is still a click in progress — hands shake,
      // and a 2px tremor must not turn a click into a no-op drag.
      if (!state.moved && Math.abs(dx) < DRAG_THRESHOLD_PX) return;
      const next = resolveDrag(state.mode, dx, axis.pxPerDay, daysBetween(span.start, span.end));
      const changed =
        !state.moved || next.start !== state.shift.start || next.end !== state.shift.end;
      state.moved = true;
      state.shift = next;
      if (!changed) return;
      setPreview(next);
      onPreview(row.id, shifted(span, next));
    },
    [axis.pxPerDay, span, onPreview, row.id],
  );

  const endGesture = useCallback(
    (e: React.PointerEvent) => {
      const state = drag.current;
      if (!state) return null;
      drag.current = null;
      setPreview(null);
      if (state.moved) onPreview(row.id, null);
      const el = e.currentTarget as HTMLElement;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      return state;
    },
    [onPreview, row.id],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent) => {
      const state = endGesture(e);
      if (!state) return;
      // The pointer never really moved: that is a click, and a click opens the
      // issue. Decided on distance travelled, NOT on whether the dates ended up
      // different — a drag that resolves to zero days (too short at this zoom,
      // or an edge clamped at one day) is still a drag, and the one thing it
      // must not do is navigate away from the chart.
      if (!state.moved) {
        onSelect(row);
        return;
      }
      if (state.shift.start === 0 && state.shift.end === 0) return;
      onCommit(row, state.shift.start, state.shift.end);
    },
    [endGesture, row, onCommit, onSelect],
  );

  // A cancelled pointer (the browser taking over for a scroll, a device
  // disconnecting) abandons the gesture: no commit, no navigation.
  const onPointerCancel = useCallback(
    (e: React.PointerEvent) => {
      endGesture(e);
    },
    [endGesture],
  );

  const shown: Span = preview ? shifted(span, preview) : span;
  const box = barBox(axis, shown);
  const home = barBox(axis, span);

  const epic = row.type === "EPIC";
  const done = row.status === "DONE";
  // BR-3: a due date and no start. Stitch draws it as an empty pill.
  const dueOnly = row.startDate === null && !row.rolledUp && !epic;
  // Stitch 14c's Month labels are a size down.
  const compact = axis.pxPerDay <= PX_PER_DAY.MONTH;
  const inside = dueOnly ? false : row.rolledUp ? box.width >= 60 : keyFits(row.key, box.width);
  const label = row.rolledUp
    ? `${row.title} (Roll-up)`
    : epic || box.width >= TITLE_INSIDE_PX
      ? `${row.key} ${row.title}`
      : row.key;
  // Late is about the stored plan, not a drag preview, and never about work
  // that is finished or a span the chart computed.
  const overdue = !row.rolledUp && !done && span.end.getTime() < today.getTime();
  // What sits to the right of the bar: the key when it does not fit inside,
  // then the overdue note (Stitch: the key 6px out, the note 8px).
  const besideX = box.left + box.width + (inside ? 8 : 6);
  const washed = row.rolledUp || epic || done;
  const days = daysBetween(shown.start, shown.end) + 1;

  return (
    <>
      {preview && (
        <>
          {/* Stitch 14b: the dragged row shows its day columns, and a dashed
              outline stays where the bar started. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 z-[5]"
            style={{
              backgroundImage: `repeating-linear-gradient(to right, rgba(95,102,114,0.14) 0px, rgba(95,102,114,0.14) 1px, transparent 1px, transparent ${axis.pxPerDay}px)`,
            }}
          />
          <div
            aria-hidden
            style={{ left: home.left, width: home.width }}
            className="pointer-events-none absolute top-2 z-10 h-6 rounded-md border border-dashed border-[#9AA0A6]"
          />
        </>
      )}

      <div
        role="button"
        tabIndex={0}
        aria-label={`${row.key} ${row.title}`}
        data-row-id={row.id}
        onPointerDown={onPointerDown("move")}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        // A bar that can't be dragged (a viewer's, a rolled-up epic) never
        // starts a gesture, so its click is read here (audit P-1).
        onClick={draggable ? undefined : () => onSelect(row)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect(row);
          }
        }}
        style={{ left: box.left, width: box.width }}
        className={cn(
          "group/bar absolute top-2 z-10 flex h-6 items-center justify-between font-mono text-[11px] font-medium",
          box.width < 60 ? "px-1" : "px-2",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
          dueOnly
            ? DUE_ONLY_FILL
            : cn(
                "rounded-md",
                row.rolledUp
                  ? ROLLUP_FILL
                  : epic
                    ? EPIC_FILL
                    : (STATUS_FILL[row.status] ?? STATUS_FILL.TODO),
              ),
          compact && "text-[10px]",
          done && "text-[10px] font-bold",
          draggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
          preview &&
            "z-20 cursor-grabbing shadow-[0_8px_24px_rgba(16,24,40,0.16)] outline outline-2 outline-brand",
        )}
        title={`${row.key} · ${row.title}`}
      >
        {/* Resize hit areas, on EVERY draggable bar.

            These used to be gated behind `width > 28`, which read as a sensible
            guard and was in fact a bug: a one-day bar was 14px at Week and 12px
            at Month, so on real data — where most issues have a due date and no
            start (BR-3) — resizing was impossible at every zoom but Day. The
            floor in `barBox` (MIN_BAR_PX) now guarantees the room, so the gate
            is gone rather than merely lowered.

            The 8px hit area spills just outside the bar, because at these sizes
            an edge you must hit exactly is an edge you miss. The grips drawn
            inside are Stitch's, always visible. */}
        {draggable && (
          <>
            <span
              onPointerDown={onPointerDown("start")}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
              className="absolute -left-1 top-0 z-[1] h-full w-2 cursor-ew-resize"
              aria-hidden
            />
            <span
              onPointerDown={onPointerDown("end")}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
              className="absolute -right-1 top-0 z-[1] h-full w-2 cursor-ew-resize"
              aria-hidden
            />
          </>
        )}
        {row.rolledUp ? (
          <>
            <span className="flex min-w-0 items-center gap-1">
              {canEdit && <Grip dark faint />}
              {inside && <span className="min-w-0 truncate font-sans">{label}</span>}
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              {inside && <MaterialSymbol name={ms.lock} size={14} />}
              {canEdit && <Grip dark faint />}
            </span>
          </>
        ) : dueOnly ? null : (
          <>
            {canEdit && <Grip dark={washed} />}
            {inside && <span className="min-w-0 truncate px-1">{label}</span>}
            {canEdit && <Grip dark={washed} />}
          </>
        )}
      </div>

      {preview && (
        // Stitch 14b's date tip above the bar; 14e's two-line version beside
        // it when the new dates clash with a link.
        <div
          aria-hidden
          style={
            liveConflict
              ? { left: Math.max(box.left + box.width, home.left + home.width) + 24, top: -8 }
              : { left: box.left + box.width / 2, top: -22 }
          }
          className={cn(
            "pointer-events-none absolute z-30 whitespace-nowrap rounded-[12px] bg-[#16181D] text-white",
            liveConflict
              ? "flex flex-col gap-1 px-3 py-2 shadow-[0_8px_24px_rgba(16,24,40,0.24)]"
              : "-translate-x-1/2 px-2.5 py-1 text-[12px] font-medium",
          )}
        >
          {liveConflict ? (
            <>
              <span className="flex items-center justify-between gap-4 text-[12px] font-semibold leading-tight">
                <span>
                  {dayText(shown.start)} → {dayText(shown.end)}
                </span>
                <span className="font-normal text-[#9AA0A6]">
                  {days} {days === 1 ? "day" : "days"}
                </span>
              </span>
              <span className="flex items-center gap-1.5 text-[11px] leading-tight text-[#E9ECEF]">
                <MaterialSymbol name={ms.warning} size={14} className="text-danger" />
                {liveConflict}
              </span>
            </>
          ) : (
            <>
              {dayText(shown.start)} → {dayText(shown.end)} · {days} {days === 1 ? "day" : "days"}
            </>
          )}
        </div>
      )}

      {(!inside || overdue) && (
        <div
          style={{ left: besideX }}
          className="pointer-events-none absolute top-2 z-10 flex h-6 items-center gap-2 whitespace-nowrap text-[11px]"
          aria-hidden
        >
          {!inside && <span className="font-mono font-medium text-foreground">{row.key}</span>}
          {overdue && (
            <span className="flex items-center gap-1 font-semibold text-danger-ink">
              <span className="h-1.5 w-1.5 rounded-full bg-danger-ink motion-safe:animate-pulse" />
              Overdue ({dayText(span.end)})
            </span>
          )}
        </div>
      )}
    </>
  );
}

function shifted(span: Span, shift: DragShift): Span {
  return {
    start: new Date(span.start.getTime() + shift.start * 86_400_000),
    end: new Date(span.end.getTime() + shift.end * 86_400_000),
  };
}
