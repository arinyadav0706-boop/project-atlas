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
  caret = "chevron",
  className,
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
  /** Empty for a fixed page size: no per-page control (Stitch 26f). */
  sizes?: number[];
  /** 19/19b draw an SVG chevron on the per-page control, 20 a small "▾". */
  caret?: "chevron" | "glyph";
  /** The footer's side padding: 16px on 19, 20px on 20. */
  className?: string;
}) {
  const empty = total === 0;
  const step =
    "flex size-7 items-center justify-center rounded-full border border-border bg-surface text-[14px] text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:bg-surface-sunken disabled:opacity-[0.45] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";
  return (
    <nav
      aria-label={label}
      className={cn(
        "flex min-h-[52px] flex-wrap items-center justify-between gap-3 px-4 py-2 text-[13px] text-muted-foreground",
        className,
      )}
    >
      <p aria-live="polite" className="tabular-nums">
        {empty ? "Showing 0 of 0" : `Showing ${from}–${to} of ${total}`}
      </p>
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1">
          <button type="button" className={step} onClick={() => onPage(page - 1)} disabled={empty || page <= 1} aria-label="Previous page">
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
                disabled={empty}
                aria-current={n === page ? "page" : undefined}
                className={cn(
                  "flex size-7 items-center justify-center rounded-full text-[12px] tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                  // 20b greys the lone "1" out with the arrows when nothing matches.
                  empty
                    ? "border border-border bg-surface-sunken font-semibold opacity-[0.45]"
                    : n === page
                      ? "bg-accent-tint font-semibold text-accent"
                      : "border border-border bg-surface hover:text-foreground",
                )}
              >
                {n}
              </button>
            ),
          )}
          <button type="button" className={step} onClick={() => onPage(page + 1)} disabled={empty || page >= pages} aria-label="Next page">
            ›
          </button>
        </div>
        {/* A native select under Stitch's own pill, so the choice keeps the
            platform's keyboard and screen-reader behaviour. 26f draws none. */}
        {sizes.length > 0 && (
        <span className="relative inline-flex items-center">
          <select
            aria-label={`${noun} per page`}
            value={pageSize}
            onChange={(e) => onPageSize(Number(e.target.value))}
            className={cn(
              "h-[30px] cursor-pointer appearance-none rounded-full border border-border bg-surface pl-3 text-[12px] font-medium text-foreground-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
              caret === "chevron" ? "pr-7" : "pr-[26px]",
            )}
          >
            {sizes.map((size) => (
              <option key={size} value={size}>
                {size} per page
              </option>
            ))}
          </select>
          {caret === "chevron" ? (
            <svg
              aria-hidden
              viewBox="0 0 12 12"
              className="pointer-events-none absolute right-2.5 size-3 fill-none stroke-muted-foreground"
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 4.5L6 7.5L9 4.5" />
            </svg>
          ) : (
            <span aria-hidden className="pointer-events-none absolute right-3 text-[10px] text-muted-foreground">
              ▾
            </span>
          )}
        </span>
        )}
      </div>
    </nav>
  );
}
