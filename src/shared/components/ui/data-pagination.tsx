"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { pageWindow } from "@/shared/lib/pagination";
import { cn } from "@/shared/lib/utils";

export interface NumberedPaginationProps {
  mode: "numbered";
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: number[];
  className?: string;
  itemLabel?: string;
}

export interface CursorPaginationProps {
  mode: "cursor";
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  /** e.g. "1–25" or "Page 2" */
  rangeLabel?: string;
  /** e.g. "438 issues in scope" */
  totalLabel?: string;
  pageSize?: number;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: number[];
  className?: string;
}

export type DataPaginationProps = NumberedPaginationProps | CursorPaginationProps;

const STEP =
  "inline-flex h-[30px] items-center gap-1 rounded-control border border-border bg-surface px-2.5 text-meta font-medium text-foreground transition-colors hover:border-border-strong hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:pointer-events-none disabled:opacity-40";

function Bar({
  label,
  className,
  range,
  of,
  pageSize,
  onPageSizeChange,
  pageSizeOptions,
  children,
}: {
  label: string;
  className?: string;
  range?: string;
  of?: string;
  pageSize?: number;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions: number[];
  children: React.ReactNode;
}) {
  return (
    <nav
      aria-label={label}
      className={cn(
        "flex min-h-12 flex-wrap items-center justify-between gap-3 border-t border-border bg-surface px-5 py-2 text-meta text-muted-foreground",
        className,
      )}
    >
      <p className="tabular-nums" aria-live="polite">
        {range && <span className="font-medium text-foreground">Showing {range}</span>}
        {of && <span> of {of}</span>}
      </p>
      <div className="flex items-center gap-4">
        {onPageSizeChange && pageSize !== undefined && (
          <label className="flex items-center gap-2">
            <span className="hidden sm:inline">Rows</span>
            <select
              aria-label="Items per page"
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="h-[30px] rounded-control border border-border bg-surface px-2 text-meta font-medium text-foreground transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {pageSizeOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="flex items-center gap-1">{children}</div>
      </div>
    </nav>
  );
}

export function DataPagination(props: DataPaginationProps) {
  const { className, pageSize, onPageSizeChange, pageSizeOptions = [10, 25, 50, 100] } = props;

  if (props.mode === "cursor") {
    const { hasPrev, hasNext, onPrev, onNext, rangeLabel, totalLabel } = props;
    return (
      <Bar
        label="Cursor pagination"
        {...{ className, pageSize, onPageSizeChange, pageSizeOptions }}
        range={rangeLabel}
        of={totalLabel}
      >
        <button type="button" onClick={onPrev} disabled={!hasPrev} aria-label="Previous page" className={STEP}>
          <ChevronLeft className="size-3.5" aria-hidden />
          Previous
        </button>
        <button type="button" onClick={onNext} disabled={!hasNext} aria-label="Next page" className={STEP}>
          Next
          <ChevronRight className="size-3.5" aria-hidden />
        </button>
      </Bar>
    );
  }

  const { page, total, onPageChange, itemLabel = "records" } = props;
  const totalPages = Math.max(1, Math.ceil(total / props.pageSize));
  const start = total === 0 ? 0 : (page - 1) * props.pageSize + 1;
  const end = Math.min(total, page * props.pageSize);

  return (
    <Bar
      label="Data table pagination"
      {...{ className, pageSize, pageSizeOptions }}
      onPageSizeChange={
        onPageSizeChange &&
        ((size) => {
          onPageSizeChange(size);
          onPageChange(1);
        })
      }
      range={`${start}–${end}`}
      of={`${total.toLocaleString()} ${itemLabel}`}
    >
      <button type="button" onClick={() => onPageChange(page - 1)} disabled={page <= 1} aria-label="Go to previous page" className={STEP}>
        <ChevronLeft className="size-3.5" aria-hidden />
        Previous
      </button>
      {totalPages > 1 && (
        <div className="hidden items-center gap-1 md:flex">
          {pageWindow(page, totalPages).map((n, i) =>
            n === null ? (
              <span key={`gap-${i}`} className="px-1" aria-hidden>
                …
              </span>
            ) : (
              <button
                key={n}
                type="button"
                onClick={() => onPageChange(n)}
                aria-current={n === page ? "page" : undefined}
                aria-label={`Page ${n}`}
                className={cn(
                  "h-[30px] min-w-[30px] rounded-control px-2 font-medium tabular-nums transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                  n === page
                    ? "bg-accent-tint font-semibold text-accent"
                    : "hover:bg-muted hover:text-foreground",
                )}
              >
                {n}
              </button>
            ),
          )}
        </div>
      )}
      <button type="button" onClick={() => onPageChange(page + 1)} disabled={page >= totalPages} aria-label="Go to next page" className={STEP}>
        Next
        <ChevronRight className="size-3.5" aria-hidden />
      </button>
    </Bar>
  );
}
