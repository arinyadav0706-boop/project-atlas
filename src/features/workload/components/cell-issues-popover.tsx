"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import { apiRequest } from "@/shared/lib/api-client";
import { initialsOf, stableTinted } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";
import { formatDuration } from "@/features/time-tracking/lib/duration";
import { STATUS_PILL, SprintBadge } from "@/features/workload/components/status-meta";
import { withWorkloadQuery } from "@/features/workload/lib/workload-query";
import type {
  WorkloadCellIssueDto,
  WorkloadColumnIssueDto,
  WorkloadColumnIssuesDto,
} from "@/features/workload/types/workload.types";

// A By week cell or total that opens the issues behind its number
// (21_workload BR-22, BR-23), in the calendar's "+N more" popover style.
// Radix gives Enter/Space to open, Escape to close and focus back on the
// cell; the list is fetched on each open, so a reassignment made in another
// tab shows up the next time.

type ListIssue = WorkloadCellIssueDto | WorkloadColumnIssueDto;

// What both reads return; a person's list has no assignee on its rows.
interface ListPage {
  minutes: number;
  issueCount: number;
  issues: ListIssue[];
  nextCursor: string | null;
}

function withCursor(url: string, cursor: string): string {
  const [path, query = ""] = url.split("?");
  return withWorkloadQuery(path!, query, { cursor });
}

export function CellIssuesPopover({
  url,
  heading,
  personHref,
  accessibleName,
  className,
  children,
}: {
  /** The list's read with the grid's scope, filter and column, before any cursor. */
  url: string;
  /** Who and which column, for the popover's title: ["Ana Rao", "Dec 28–Jan 1"]. */
  heading: [who: string, column: string];
  /** A person's list ends with a link to their drill-in; a roll-up has none. */
  personHref?: string;
  /** Who, column and value: what a screen reader hears on the cell. */
  accessibleName: string;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<ListPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  // Guarded on the result, not a ref: Strict Mode runs this twice and cancels
  // the first, and a "started" ref would leave the list loading for good.
  useEffect(() => {
    if (!open || data !== null || error !== null) return;
    let cancelled = false;
    apiRequest<WorkloadColumnIssuesDto>(url)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Couldn't load these issues.");
      });
    return () => {
      cancelled = true;
    };
  }, [open, data, error, url]);

  function onOpenChange(next: boolean) {
    if (next) {
      setData(null);
      setError(null);
      setMoreError(null);
    }
    setOpen(next);
  }

  // The next page goes under the ones already shown (WL-13). The count and
  // minutes in the header are the whole cell's on every page, so only the
  // rows and the cursor change.
  async function showMore() {
    if (!data?.nextCursor || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const next = await apiRequest<WorkloadColumnIssuesDto>(withCursor(url, data.nextCursor));
      setData((d) => (d ? { ...next, issues: [...d.issues, ...next.issues] } : d));
    } catch (e: unknown) {
      setMoreError(e instanceof Error ? e.message : "Couldn't load more issues.");
    } finally {
      setLoadingMore(false);
    }
  }

  const count = data?.issueCount ?? 0;
  const [who, column] = heading;

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={accessibleName}
          className={cn(
            "block w-full cursor-pointer rounded-[10px] hover:ring-1 hover:ring-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
            className,
          )}
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        aria-label={`${who}, ${column}`}
        className="w-[440px] max-w-[calc(100vw-2rem)] rounded-[16px] px-3.5 py-3 shadow-[0_12px_32px_rgba(16,24,40,0.12)]"
      >
        <div className="mb-2 flex items-start justify-between gap-3 border-b border-border-subtle pb-2">
          <div className="min-w-0">
            <h3 className="truncate text-[13px] font-semibold text-foreground">
              {who} · {column}
            </h3>
            {data && (
              <p className="text-[12px] text-muted-foreground">
                {formatDuration(data.minutes)} · {count} {count === 1 ? "issue" : "issues"}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close"
            className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <MaterialSymbol name={ms.close} size={16} />
          </button>
        </div>

        {error ? (
          <p className="py-2 text-[13px] text-danger-ink">{error}</p>
        ) : !data ? (
          <p className="py-2 text-[13px] text-muted-foreground">Loading issues…</p>
        ) : data.issues.length === 0 ? (
          // The grid moved under the reader (work done or reassigned since).
          <p className="py-2 text-[13px] text-muted-foreground">Nothing planned.</p>
        ) : (
          <ul aria-label="Issues in this cell" className="flex max-h-[50vh] flex-col gap-0.5 overflow-y-auto">
            {data.issues.map((issue) => {
              const assignee = "assigneeName" in issue ? issue.assigneeName : null;
              return (
              <li key={issue.id}>
                <Link
                  href={`/projects/${issue.projectId}/issues/${issue.id}`}
                  // The row's spans carry no separators of their own.
                  aria-label={
                    `${issue.key} ${issue.title}, ${assignee ? `${assignee}, ` : ""}${issue.projectName}, ` +
                    `${STATUS_PILL[issue.status].label}, ` +
                    `${formatDuration(issue.minutes)}${issue.inferred ? ", placed from sprint dates" : ""}`
                  }
                  className={cn(
                    "grid items-center gap-2 rounded-lg px-1.5 py-1.5 text-[12px] text-foreground hover:bg-muted focus-visible:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                    assignee
                      ? "grid-cols-[auto_minmax(0,1fr)_auto_auto_auto_3.25rem]"
                      : "grid-cols-[auto_minmax(0,1fr)_auto_auto_3.25rem]",
                  )}
                >
                  <span className="font-mono text-[11px] text-[#276ECA] dark:text-accent">{issue.key}</span>
                  <span className="truncate font-medium">{issue.title}</span>
                  <span
                    title={issue.projectName}
                    className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", stableTinted(issue.projectKey))}
                  >
                    {issue.projectKey}
                  </span>
                  <span
                    className={cn(
                      "whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      STATUS_PILL[issue.status].tone,
                    )}
                  >
                    {STATUS_PILL[issue.status].label}
                  </span>
                  {/* A roll-up spans people (BR-23): whose, as the grid's
                      person column draws them; the name is on hover and in
                      the row's label. */}
                  {assignee && (
                    <span
                      title={assignee}
                      className={cn(
                        "flex size-6 items-center justify-center rounded-full text-[10px] font-semibold",
                        stableTinted(assignee),
                      )}
                    >
                      {initialsOf(assignee)}
                    </span>
                  )}
                  <span className="flex items-center justify-end gap-1 font-semibold tabular-nums">
                    {issue.inferred && <SprintBadge />}
                    {formatDuration(issue.minutes)}
                  </span>
                </Link>
              </li>
              );
            })}
          </ul>
        )}

        {moreError && <p className="pt-1 text-[12px] text-danger-ink">{moreError}</p>}

        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border-subtle pt-2 text-[12px] text-muted-foreground">
          <span className="flex items-center gap-2">
            {data && data.issues.length < count ? `Showing ${data.issues.length} of ${count}` : ""}
            {data?.nextCursor && (
              <button
                type="button"
                onClick={() => void showMore()}
                disabled={loadingMore}
                className="rounded font-medium text-[#276ECA] hover:underline disabled:opacity-60 dark:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                {loadingMore ? "Loading…" : "Show more"}
              </button>
            )}
          </span>
          {personHref && (
            <Link
              href={personHref}
              className="font-medium text-[#276ECA] hover:underline dark:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              All their open work →
            </Link>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
