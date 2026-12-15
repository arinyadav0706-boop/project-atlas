"use client";

import { pageWindow } from "@/shared/lib/pagination";
import { cn } from "@/shared/lib/utils";

const DEFAULT_SIZES = [10, 25, 50];

// The bounded-list footer of the Stitch screens from 19 on (19, 19b, 20):
// "Showing 1–5 of 5", round page buttons, "25 per page".
export function PillPagination({
  label,
  noun,
  page,
  pages,
  from,
  to,
  total,
  pageSize,
  onPage,
  onPageSize,
  sizes = DEFAULT_SIZES,
}: {
  /** The nav's accessible name. */
  label: string;
  /** "People" → "People per page". */
  noun: string;
  page: number;
  pages: number;
  from: number;
  to: number;
  total: number;
  pageSize: number;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
  sizes?: number[];
}) {
  const step =
    "flex size-7 items-center justify-center rounded-full border border-border bg-surface text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";
  return (
    <nav
      aria-label={label}
      className="flex min-h-[52px] flex-wrap items-center justify-between gap-3 px-4 py-2 text-[13px] text-muted-foreground"
    >
      <p aria-live="polite" className="tabular-nums">
        {total === 0 ? "Showing 0 of 0" : `Showing ${from}–${to} of ${total}`}
      </p>
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1">
          <button type="button" className={step} onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Previous page">
            ‹
          </button>
          {pageWindow(page, pages).map((n, i) =>
            n === null ? (
              <span key={`gap-${i}`} className="px-1">
                …
              </span>
            ) : (
              <button
                key={n}
                type="button"
                onClick={() => onPage(n)}
                aria-current={n === page ? "page" : undefined}
                className={cn(
                  "flex size-7 items-center justify-center rounded-full tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                  n === page
                    ? "bg-accent-tint font-semibold text-accent"
                    : "border border-border bg-surface hover:text-foreground",
                )}
              >
                {n}
              </button>
            ),
          )}
          <button type="button" className={step} onClick={() => onPage(page + 1)} disabled={page >= pages} aria-label="Next page">
            ›
          </button>
        </div>
        <select
          aria-label={`${noun} per page`}
          value={pageSize}
          onChange={(e) => onPageSize(Number(e.target.value))}
          className="h-[30px] rounded-full border border-border bg-surface pl-3 pr-2 text-[12px] font-medium text-foreground-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {sizes.map((size) => (
            <option key={size} value={size}>
              {size} per page
            </option>
          ))}
        </select>
      </div>
    </nav>
  );
}
