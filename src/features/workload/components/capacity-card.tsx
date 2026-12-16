"use client";

import Link from "next/link";
import { cn } from "@/shared/lib/utils";
import { LIGHT_WEEKS, OVERLOADED_WEEKS } from "@/features/workload/lib/capacity";
import { CARD, STATUS_META, rowCaption } from "@/features/workload/components/status-meta";
import type { WorkloadRowDto } from "@/features/workload/types/workload.types";

// Weeks queued per person (21_workload §5, Stitch 18).
//
// Drawn in HTML rather than on a canvas (ADR-0073 §2): each bar carries its own
// "2.6 wk", and the reader can select a name. One shared zero-based axis, most
// loaded on top, band colours, and dashed lines at the two band edges — so
// "how full is this" and "fuller than whom" both have an answer.
//
// People with nothing queued are left out, with the count in the header: a
// third of the rows as empty tracks squashed every real bar. They are still a
// band in Team mix, a tile in People at a glance and a group on All people.

/** Below this share of the track, the label sits outside the bar. */
const INSIDE_MIN = 0.22;

function axisFor(max: number): { top: number; step: number } {
  const step = max <= 3 ? 0.5 : max <= 6 ? 1 : 2;
  // Room past the overloaded line, so its dash never sits on the edge.
  const top = Math.max(Math.ceil(max / step) * step, OVERLOADED_WEEKS + step);
  return { top, step };
}

export function CapacityCard({
  rows,
  personHref,
}: {
  rows: WorkloadRowDto[];
  personHref: (userId: string) => string;
}) {
  const queued = rows
    .filter((row) => row.openIssues > 0)
    .sort((a, b) => b.remainingMinutes - a.remainingMinutes || a.name.localeCompare(b.name));
  const idle = rows.length - queued.length;
  const { top, step } = axisFor(Math.max(0, ...queued.map((r) => r.weeksOfWork)));
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const at = (weeks: number) => `${(Math.min(weeks, top) / top) * 100}%`;

  return (
    <section aria-labelledby="weeks-queued" className={cn(CARD, "px-[22px] py-[18px]")}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id="weeks-queued" className="text-[15px] font-semibold text-foreground">
          Weeks queued per person
        </h2>
        {idle > 0 && (
          <span className="text-[12px] text-muted-foreground">
            {idle} with no open work not shown
          </span>
        )}
      </div>

      {queued.length === 0 ? (
        <p className="py-5 text-center text-[13px] text-muted-foreground">No open work to chart.</p>
      ) : (
        <div className="relative flex flex-col gap-3.5">
          {/* The band edges, over the bar column only. */}
          <div
            aria-hidden
            className="pointer-events-none absolute bottom-6 left-[122px] right-[142px] top-0 z-[1] max-sm:left-[92px] max-sm:right-0"
          >
            <span className="absolute inset-y-0 border-l border-dashed border-cat-green" style={{ left: at(LIGHT_WEEKS) }} />
            <span className="absolute inset-y-0 border-l border-dashed border-[#E8706E]" style={{ left: at(OVERLOADED_WEEKS) }} />
          </div>

          <ul className="flex flex-col gap-3.5">
            {queued.map((row) => {
              const share = Math.min(row.weeksOfWork, top) / top;
              const meta = STATUS_META[row.status];
              const label = `${row.weeksOfWork} wk`;
              return (
                <li
                  key={row.userId}
                  className="grid grid-cols-[80px_1fr] items-center gap-3 sm:grid-cols-[110px_1fr_130px]"
                >
                  <Link
                    href={personHref(row.userId)}
                    className="truncate text-[13px] font-medium text-foreground hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    {row.name}
                  </Link>
                  <div className="relative flex h-[22px] items-center overflow-hidden rounded-full bg-surface-sunken">
                    <div
                      className={cn(
                        "relative z-[2] flex h-full items-center justify-end rounded-full pr-2",
                        meta.fill,
                      )}
                      style={{ width: `${Math.max(share * 100, 2)}%` }}
                    >
                      {share >= INSIDE_MIN && (
                        <span className={cn("text-[11px] font-semibold", meta.onFill)}>{label}</span>
                      )}
                    </div>
                    {share < INSIDE_MIN && (
                      <span className={cn("relative z-[2] ml-1.5 text-[11px] font-semibold", meta.ink)}>
                        {label}
                      </span>
                    )}
                    <span className="sr-only">{meta.label}</span>
                  </div>
                  <span className="hidden whitespace-nowrap text-right text-[12px] tabular-nums text-muted-foreground sm:block">
                    {rowCaption(row)}
                  </span>
                </li>
              );
            })}
          </ul>

          <div aria-hidden className="grid grid-cols-[80px_1fr] gap-3 sm:grid-cols-[110px_1fr_130px]">
            <span />
            <div className="relative h-4 border-t border-border">
              {ticks.map((t, i) => (
                <span
                  key={t}
                  className={cn(
                    "absolute top-1.5 whitespace-nowrap text-[11px] tabular-nums text-muted-foreground",
                    i === 0 ? "" : i === ticks.length - 1 ? "-translate-x-full" : "-translate-x-1/2",
                  )}
                  style={{ left: `${(t / top) * 100}%` }}
                >
                  {i === ticks.length - 1 ? `${t} wk` : t}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
