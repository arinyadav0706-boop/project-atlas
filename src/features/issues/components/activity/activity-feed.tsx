"use client";

import * as React from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { apiRequest } from "@/shared/lib/api-client";
import { ISSUE_REFRESHED } from "@/features/issues/components/detail/issue-refresh";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import { EmptyState } from "@/shared/components/ui/empty-state";
import { LoadingRegion, Skeleton } from "@/shared/components/ui/skeleton";
import type { WorkflowDto } from "@/features/workflow/types/workflow.types";
import type {
  ActivityFilter,
  IssueActivityDto,
  IssueActivityPageDto,
} from "@/features/issues/types/issue-activity.types";
import { groupByDay } from "./activity-text";
import { ActivityRow } from "./activity-row";

// An issue's Activity tab (Stitch 10d; 04_issues BR-13, ADR-0061). Newest
// first only, and no total: the API pages by cursor and never counts.

const PAGE_SIZE = 20;

const FILTERS: { value: ActivityFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "status", label: "Status" },
  { value: "comments", label: "Comments" },
  { value: "files", label: "Files" },
  { value: "time", label: "Time" },
];

const EMPTY: Record<
  ActivityFilter,
  { icon: React.ReactNode; title: string; description: string }
> = {
  all: {
    icon: <MaterialSymbol name={ms.history} size={20} />,
    title: "No activity yet",
    description:
      "Status changes, comments, files, time and edits on this issue will show here.",
  },
  status: {
    icon: <MaterialSymbol name={ms.swap_horiz} size={20} />,
    title: "No status changes yet",
    description: "Each move between statuses will show here.",
  },
  comments: {
    icon: <MaterialSymbol name={ms.chat_bubble} size={20} />,
    title: "No comment activity yet",
    description: "New, edited and deleted comments will show here.",
  },
  files: {
    icon: <MaterialSymbol name={ms.attach_file} size={20} />,
    title: "No file activity yet",
    description: "Attachments added or deleted will show here.",
  },
  time: {
    icon: <MaterialSymbol name={ms.schedule} size={20} />,
    title: "No time activity yet",
    description: "Logged time and estimate changes will show here.",
  },
};

type Load =
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "ready"; items: IssueActivityDto[]; nextCursor: string | null };

const pageUrl = (issueId: string, filter: ActivityFilter, cursor: string | null) => {
  const query = new URLSearchParams({ type: filter, limit: String(PAGE_SIZE) });
  if (cursor) query.set("cursor", cursor);
  return `/api/issues/${issueId}/activity?${query.toString()}`;
};

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Please try again.";

/**
 * Status colours by name, from the project's statuses. The audit log keeps
 * only the name, so a renamed or deleted status falls back to the neutral pill.
 */
function useStatusColours(projectId: string): (name: string) => string {
  const [colours, setColours] = React.useState<ReadonlyMap<string, string>>(new Map());
  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiRequest<WorkflowDto>(`/api/projects/${projectId}/statuses`);
        if (!cancelled) setColours(new Map(res.statuses.map((s) => [s.name, s.color])));
      } catch {
        // Colour is decoration here; the names still read without it.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId]);
  return React.useCallback((name: string) => colours.get(name) ?? "slate", [colours]);
}

function FilterGroup({
  value,
  onChange,
}: {
  value: ActivityFilter;
  onChange: (value: ActivityFilter) => void;
}) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);

  // A radio group, as in the shared SegmentedControl: one stop for Tab, arrows within.
  function onKeyDown(event: React.KeyboardEvent, index: number) {
    const last = FILTERS.length - 1;
    const next =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? index === last
          ? 0
          : index + 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? index === 0
            ? last
            : index - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    onChange(FILTERS[next]!.value);
    refs.current[next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label="Show activity"
      className="flex items-center gap-1.5 rounded-full border border-border bg-surface-sunken p-1"
    >
      {FILTERS.map((filter, index) => {
        const active = filter.value === value;
        return (
          <button
            key={filter.value}
            ref={(element) => {
              refs.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(filter.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              "whitespace-nowrap rounded-full px-3 py-1 text-[12px] leading-[18px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
              active
                ? "bg-accent-tint font-semibold text-accent shadow-sm"
                : "font-medium text-muted-foreground hover:text-foreground",
            )}
          >
            {filter.label}
          </button>
        );
      })}
    </div>
  );
}

function FeedSkeleton() {
  return (
    <LoadingRegion label="Loading activity" className="flex flex-col gap-4">
      <Skeleton className="h-2.5 w-14" />
      {["w-3/5", "w-4/5", "w-1/2", "w-2/3", "w-3/5"].map((width, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="size-7 shrink-0" />
          <Skeleton className="size-[18px] shrink-0" />
          <Skeleton className={cn("h-3", width)} />
          <Skeleton className="ml-auto h-2.5 w-12 shrink-0" />
        </div>
      ))}
    </LoadingRegion>
  );
}

export function ActivityFeed({
  issueId,
  projectId,
}: {
  issueId: string;
  projectId: string;
}) {
  const [filter, setFilter] = React.useState<ActivityFilter>("all");
  const [attempt, setAttempt] = React.useState(0);
  // Every answer carries the request it answers. Anything else is still
  // loading, so a slow reply for the last filter can't stand in for this one.
  const key = `${issueId}|${filter}|${attempt}`;
  const [loaded, setLoaded] = React.useState<Load & { key: string }>({
    state: "loading",
    key: "",
  });
  const [olderOf, setOlderOf] = React.useState<{
    key: string;
    state: "loading" | "error";
  } | null>(null);
  const load: Load = loaded.key === key ? loaded : { state: "loading" };
  const more = olderOf?.key === key ? olderOf.state : "idle";
  const latestKey = React.useRef(key);
  const statusColour = useStatusColours(projectId);
  const headingId = React.useId();

  React.useEffect(() => {
    latestKey.current = key;
    let cancelled = false;
    void (async () => {
      try {
        const page = await apiRequest<IssueActivityPageDto>(
          pageUrl(issueId, filter, null),
        );
        if (!cancelled)
          setLoaded({
            key,
            state: "ready",
            items: page.items,
            nextCursor: page.nextCursor,
          });
      } catch (error) {
        if (!cancelled) setLoaded({ key, state: "error", message: messageOf(error) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key, issueId, filter]);

  // After a write elsewhere on the issue, fetch the newest page again and put
  // what is new on top, keeping the list in place and any older pages loaded:
  // history only ever grows (I-8).
  React.useEffect(() => {
    const onRefreshed = () => {
      const mine = latestKey.current;
      void apiRequest<IssueActivityPageDto>(pageUrl(issueId, filter, null))
        .then((page) => {
          if (latestKey.current !== mine) return;
          setLoaded((current) => {
            if (current.key !== mine || current.state !== "ready") return current;
            const known = new Set(current.items.map((i) => i.id));
            const fresh = page.items.filter((i) => !known.has(i.id));
            return fresh.length ? { ...current, items: [...fresh, ...current.items] } : current;
          });
        })
        // The list already shown stays; the next refresh tries again.
        .catch(() => undefined);
    };
    window.addEventListener(ISSUE_REFRESHED, onRefreshed);
    return () => window.removeEventListener(ISSUE_REFRESHED, onRefreshed);
  }, [issueId, filter]);

  async function loadOlder() {
    if (load.state !== "ready" || !load.nextCursor) return;
    const mine = key;
    setOlderOf({ key: mine, state: "loading" });
    try {
      const page = await apiRequest<IssueActivityPageDto>(
        pageUrl(issueId, filter, load.nextCursor),
      );
      if (latestKey.current !== mine) return;
      setLoaded((current) =>
        current.key === mine && current.state === "ready"
          ? {
              key: mine,
              state: "ready",
              items: [...current.items, ...page.items],
              nextCursor: page.nextCursor,
            }
          : current,
      );
      setOlderOf(null);
    } catch {
      if (latestKey.current === mine) setOlderOf({ key: mine, state: "error" });
    }
  }

  const now = new Date();

  return (
    <div className="flex min-h-full flex-col">
      <div className="mb-5 flex shrink-0 items-center border-b border-border-subtle pb-4">
        <FilterGroup value={filter} onChange={setFilter} />
      </div>

      {load.state === "loading" && <FeedSkeleton />}

      {load.state === "error" && (
        <EmptyState
          compact
          tone="danger"
          icon={<MaterialSymbol name={ms.error} size={20} />}
          title="Couldn't load activity"
          description={load.message}
          action={
            <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </Button>
          }
        />
      )}

      {load.state === "ready" && load.items.length === 0 && (
        <EmptyState compact {...EMPTY[filter]} />
      )}

      {load.state === "ready" && load.items.length > 0 && (
        <>
          <div className="relative flex flex-col gap-6 pl-9">
            <div
              aria-hidden
              className="absolute bottom-2.5 left-3.5 top-2.5 w-px bg-border"
            />
            {groupByDay(load.items, now).map((day, index) => (
              <section
                key={day.key}
                aria-labelledby={`${headingId}-${day.key}`}
                className={cn("relative z-10 flex flex-col gap-4", index > 0 && "pt-2")}
              >
                <h3
                  id={`${headingId}-${day.key}`}
                  className="-ml-9 mb-1 text-micro font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  {day.label}
                </h3>
                <ol className="flex flex-col gap-4">
                  {day.items.map((item) => (
                    <ActivityRow
                      key={item.id}
                      item={item}
                      issueId={issueId}
                      projectId={projectId}
                      now={now}
                      statusColour={statusColour}
                    />
                  ))}
                </ol>
              </section>
            ))}
          </div>

          <div className="mt-auto pt-8">
            <div className="flex items-center justify-between gap-3 border-t border-border-subtle pt-5">
              <span aria-live="polite" className="text-meta text-muted-foreground">
                Showing {load.items.length} {load.items.length === 1 ? "event" : "events"}
              </span>
              {load.nextCursor && (
                <button
                  type="button"
                  onClick={() => void loadOlder()}
                  disabled={more === "loading"}
                  className="flex items-center gap-1 whitespace-nowrap text-meta font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60"
                >
                  <span>
                    {more === "loading"
                      ? "Loading…"
                      : more === "error"
                        ? "Couldn't load — try again"
                        : "Show older activity"}
                  </span>
                  <MaterialSymbol name={ms.expand_more} size={14} />
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
