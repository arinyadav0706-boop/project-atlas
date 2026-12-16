"use client";

import { useId } from "react";
import { barBox, isConflict, type Axis, type Span } from "@/features/timeline/lib/scale";
import type { TimelineLinkDto } from "@/features/timeline/types/timeline.types";

// Dependency arrows (BR-7/BR-8), as one SVG overlay across the whole grid.
//
// SVG because a path between two boxes is exactly what SVG is for, and one
// overlay rather than a fragment per row because an arrow's whole job is to
// cross rows. `pointer-events-none` throughout: the arrows are annotation, and
// a line lying across a bar must never eat the drag.
//
// The shapes are Stitch 14's: orthogonal runs with rounded corners and a
// marker arrowhead. A link that has to go backwards (the blocker ends after
// the dependent starts) runs along the gap between rows, so it never crosses a
// bar or the "Overdue" note beside it (Stitch 14e).

const ROW_H = 40;
/** Where a bar's vertical centre sits inside its row. */
const BAR_MID = 20;
/** Out of the blocker's end before the first turn (Stitch 14: 427 → 441). */
const EXIT = 14;
/** Into the dependent from this far left, on a backward link (14e: 385 → 396). */
const ENTRY = 11;
/** The line stops short so the marker's tip lands on the bar's edge. */
const TIP = 3;
const RADIUS = 5;

type Point = readonly [number, number];

/** An orthogonal polyline with its corners rounded, clamped to short runs. */
function rounded(points: Point[]): string {
  const [first] = points;
  if (!first) return "";
  let d = `M ${first[0]} ${first[1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1]!;
    const at = points[i]!;
    const next = points[i + 1]!;
    const lenIn = Math.hypot(at[0] - prev[0], at[1] - prev[1]);
    const lenOut = Math.hypot(next[0] - at[0], next[1] - at[1]);
    // A run shared by two corners gives each half; an end run is all theirs.
    const r = Math.min(
      RADIUS,
      i === 1 ? lenIn : lenIn / 2,
      i === points.length - 2 ? lenOut : lenOut / 2,
    );
    const ux = Math.sign(at[0] - prev[0]);
    const uy = Math.sign(at[1] - prev[1]);
    const vx = Math.sign(next[0] - at[0]);
    const vy = Math.sign(next[1] - at[1]);
    d += ` L ${at[0] - ux * r} ${at[1] - uy * r} Q ${at[0]} ${at[1]} ${at[0] + vx * r} ${at[1] + vy * r}`;
  }
  const last = points[points.length - 1]!;
  return `${d} L ${last[0]} ${last[1]}`;
}

/** Finish-to-start, from the blocker's right edge into the dependent's left. */
export function arrowPath(
  x1: number,
  fromRow: number,
  x2: number,
  toRow: number,
): string {
  const y1 = fromRow * ROW_H + BAR_MID;
  const y2 = toRow * ROW_H + BAR_MID;
  const end = x2 - TIP;
  const turn = x1 + EXIT;
  if (end > turn) {
    return rounded([
      [x1, y1],
      [turn, y1],
      [turn, y2],
      [end, y2],
    ]);
  }
  // Backward: down (or up) to the row line beside the dependent, back left,
  // then into its start from the left.
  const lane = toRow > fromRow ? toRow * ROW_H : (toRow + 1) * ROW_H;
  const entry = x2 - ENTRY;
  return rounded([
    [x1, y1],
    [turn, y1],
    [turn, lane],
    [entry, lane],
    [entry, y2],
    [end, y2],
  ]);
}

type Tone = "normal" | "conflict" | "live";

// Grey #868E96 (3.3:1) and coral #E8706E (3.0:1) pass for lines as drawn;
// the settled conflict is Stitch's #C92A2A.
const TONE: Record<Tone, { className: string; width: number }> = {
  normal: { className: "text-[#868E96] dark:text-muted-foreground", width: 1.5 },
  conflict: { className: "text-danger-ink", width: 1.8 },
  live: { className: "text-danger", width: 1.8 },
};

export function DependencyArrows({
  links,
  spanById,
  rowIndexById,
  axis,
  height,
  movingId,
}: {
  links: TimelineLinkDto[];
  /** With the bar being dragged already at its preview dates. */
  spanById: Map<string, Span>;
  rowIndexById: Map<string, number>;
  axis: Axis;
  height: number;
  /** The bar under the pointer: its links are judged live (Stitch 14e). */
  movingId: string | null;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const paths = links
    .map((link) => {
      const from = spanById.get(link.blockerId);
      const to = spanById.get(link.dependentId);
      const fromRow = rowIndexById.get(link.blockerId);
      const toRow = rowIndexById.get(link.dependentId);
      // Both ends must be drawn — an arrow into empty space is worse than no
      // arrow. The service already bounds links to the visible set; this is
      // the belt to that braces.
      if (!from || !to || fromRow === undefined || toRow === undefined) return null;

      const a = barBox(axis, from);
      const b = barBox(axis, to);
      const moving =
        movingId !== null &&
        (link.blockerId === movingId || link.dependentId === movingId);
      // A drag judges its own links on the preview dates, in coral, so a
      // conflict it is about to create reads as new rather than as settled.
      const tone: Tone = moving
        ? isConflict(from, to)
          ? "live"
          : "normal"
        : link.conflict
          ? "conflict"
          : "normal";
      return {
        id: link.id,
        d: arrowPath(a.left + a.width, fromRow, b.left, toRow),
        tone,
      };
    })
    .filter((p): p is NonNullable<typeof p> => p !== null);

  if (paths.length === 0) return null;

  const used = new Set(paths.map((p) => p.tone));

  return (
    <svg
      className="pointer-events-none absolute left-0 top-0 z-[25] overflow-visible"
      width={axis.width}
      height={height}
      aria-hidden
    >
      <defs>
        {[...used].map((tone) => (
          // A marker takes its colour from where it is defined, not from the
          // path using it, so each tone has its own.
          <marker
            key={tone}
            id={`${uid}-${tone}`}
            className={TONE[tone].className}
            markerWidth={6}
            markerHeight={6}
            refX={7}
            refY={5}
            viewBox="0 0 10 10"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 8 5 L 0 9 z" fill="currentColor" />
          </marker>
        ))}
      </defs>
      {paths.map((p) => (
        <path
          key={p.id}
          d={p.d}
          fill="none"
          stroke="currentColor"
          strokeWidth={TONE[p.tone].width}
          className={TONE[p.tone].className}
          markerEnd={`url(#${uid}-${p.tone})`}
        />
      ))}
    </svg>
  );
}

export const TIMELINE_ROW_HEIGHT = ROW_H;
