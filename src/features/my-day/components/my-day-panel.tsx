"use client";

import { Suspense, lazy, useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { preload } from "@/shared/lib/preload";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { CountPill, HomeEmpty, HomePanel } from "@/features/home/components/home-panel";
import { myDayApi } from "@/features/my-day/api/my-day-api";
import { announceMyDay, useMyDayChanged } from "@/features/my-day/lib/my-day-events";
import { carryOverPrompt, dayLabel, dueLabel, progressLabel } from "@/features/my-day/lib/my-day-display";
import { StaticPlanList, type PlanListProps } from "@/features/my-day/components/my-day-plan-row";
import type { MyDayDoneOfferDto, MyDayDto, MyDayIssueDto, MyDayItemDto } from "@/features/my-day/types/my-day.types";
import type { SearchIssueResult, SearchResponseDto } from "@/features/search/types/search.types";

// My Day on Home (40_my_day UI, ADR-0093 §6): the plan on the left, "Add to
// today" on the right; stacked below lg. Every write returns the whole day,
// which replaces what is on screen, so the panel never guesses what the
// server kept.

const SEARCH_DEBOUNCE_MS = 250;
const SEARCH_SHOWN = 6;

export function MyDayPanel({ initial }: { initial: MyDayDto }) {
  const [day, setDay] = useState(initial);
  const [busy, setBusy] = useState(false);

  // Adds and removes made elsewhere on the page (a My work row).
  useMyDayChanged(useCallback((next: MyDayDto) => setDay(next), []));

  /**
   * Run a write. Any failure — a 409 (a new day, a plan changed in another
   * tab), a 404 (an item gone), a 500 — re-reads today, so nothing unsaved is
   * left on screen. `before` is what to show if even that read fails.
   */
  const run = useCallback(
    async <T,>(write: () => Promise<T>, apply: (result: T) => MyDayDto, before?: MyDayDto): Promise<T | null> => {
      setBusy(true);
      try {
        const result = await write();
        const next = apply(result);
        setDay(next);
        announceMyDay(next);
        return result;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Couldn't change My Day.");
        if (before) setDay(before);
        try {
          const fresh = await myDayApi.get("today");
          setDay(fresh);
          announceMyDay(fresh);
        } catch {
          // The toast above is the report.
        }
        return null;
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const add = (issueId: string) => run(() => myDayApi.add(day.date, issueId), (d) => d);
  const remove = (item: MyDayItemDto) => run(() => myDayApi.remove(day.date, item.id), (d) => d);
  const reorder = (ids: string[]) => {
    // One save at a time: the list's handles are off while `busy`, and a move
    // that still slips in is dropped rather than raced against the last.
    if (busy) return;
    // Shown at once; the server's answer replaces it either way.
    const byId = new Map(day.items.map((i) => [i.id, i]));
    setDay({ ...day, items: ids.map((id) => byId.get(id)!) });
    void run(() => myDayApi.reorder(day.date, ids), (d) => d, day);
  };
  const carryOver = () => run(() => myDayApi.carryOver(day.date), (d) => d);

  async function tick(item: MyDayItemDto, done: boolean) {
    const result = await run(() => myDayApi.tick(day.date, item.id, done), (r) => r.day);
    if (result?.offer) offerDone(result.offer);
  }

  // BR-7: offered, never made; accepting it is the normal transition.
  function offerDone(offer: MyDayDoneOfferDto) {
    toast.info(`Move ${offer.issueKey} to ${offer.statusName}?`, {
      action: {
        label: `Move to ${offer.statusName}`,
        onClick: () => {
          void (async () => {
            try {
              await apiRequest(`/api/issues/${offer.issueId}/transition`, {
                method: "POST",
                body: { statusId: offer.statusId, expectedVersion: offer.version },
              });
              toast.success(`${offer.issueKey} moved to ${offer.statusName}`);
              const fresh = await myDayApi.get(day.date);
              setDay(fresh);
              announceMyDay(fresh);
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Couldn't move the issue.");
            }
          })();
        },
      },
    });
  }

  const planned = new Set(day.items.map((i) => i.issue.id));

  return (
    <HomePanel
      id="home-my-day"
      title="My Day"
      note={dayLabel(day.date)}
      count={day.total > 0 ? <CountPill tone="accent">{progressLabel(day.done, day.total)}</CountPill> : undefined}
      hide="myDay"
      wide
      className="h-full"
    >
      <div className="mt-3 grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="flex min-h-0 flex-col lg:col-span-2">
          {day.total > 0 && <Progress done={day.done} total={day.total} />}
          {day.items.length === 0 ? (
            <HomeEmpty icon={ms.checklist} tone="orange" title="Plan your day">
              Pick what you&apos;ll work on today from the suggestions, or search for an issue. Only you see this plan.
            </HomeEmpty>
          ) : (
            <PlanList items={day.items} today={day.today} busy={busy} onReorder={reorder} onTick={tick} onRemove={remove} />
          )}
        </div>
        <section
          aria-label="Add to today"
          className="flex min-h-0 flex-col border-t border-border-subtle pt-3 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0"
        >
          <h3 className="text-[12.5px] font-semibold text-foreground">Add to today</h3>
          <AddToToday day={day} planned={planned} busy={busy} onAdd={add} onCarryOver={carryOver} />
        </section>
      </div>
    </HomePanel>
  );
}

function Progress({ done, total }: { done: number; total: number }) {
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <div
      role="progressbar"
      aria-label="Today's plan"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      aria-valuetext={progressLabel(done, total)}
      className="mb-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-sunken"
    >
      <div className="h-full rounded-full bg-cat-green transition-[width]" style={{ width: `${pct}%` }} />
    </div>
  );
}

// Drag and drop (@dnd-kit, about 19 kB gzip) loads apart from Home (PERF-26):
// right after the first paint, and only once the plan has two items to put
// in order. Until then the same rows are drawn without the Reorder handle.
const loadSortable = () => import("@/features/my-day/components/my-day-sortable-list");
const SortablePlanList = lazy(() => loadSortable().then((m) => ({ default: m.SortablePlanList })));

function PlanList(props: PlanListProps) {
  const reorderable = props.items.length >= 2;
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!reorderable || ready) return;
    let live = true;
    preload(loadSortable)
      .then(() => live && setReady(true))
      .catch(() => {
        // The list stays as it is; the next plan change tries again.
      });
    return () => {
      live = false;
    };
  }, [reorderable, ready]);

  // The swap replaces the rows' elements. If focus was on one of them, it goes
  // back to the same control in the new list rather than to the page.
  const box = useRef<HTMLDivElement>(null);
  const focusKey = useRef<string | null>(null);
  const restoreFocus = useCallback(() => {
    const key = focusKey.current;
    const active = document.activeElement;
    if (!key || (active && active !== document.body && box.current?.contains(active))) return;
    box.current?.querySelector<HTMLElement>(`[data-focus-key="${key}"]`)?.focus();
  }, []);

  const fallback = <StaticPlanList {...props} />;
  return (
    <div
      ref={box}
      className="contents"
      onFocus={(e) => {
        focusKey.current = e.target.getAttribute("data-focus-key");
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !box.current?.contains(e.relatedTarget)) focusKey.current = null;
      }}
    >
      {reorderable && ready ? (
        <Suspense fallback={fallback}>
          <SortablePlanList {...props} onMounted={restoreFocus} />
        </Suspense>
      ) : (
        fallback
      )}
    </div>
  );
}

function AddToToday({
  day,
  planned,
  busy,
  onAdd,
  onCarryOver,
}: {
  day: MyDayDto;
  planned: Set<string>;
  busy: boolean;
  onAdd: (issueId: string) => void;
  onCarryOver: () => void;
}) {
  const [query, setQuery] = useState("");
  // The answer remembers its query, so a slow answer for an older query is
  // never shown as the answer to the newer one.
  const [found, setFound] = useState<{ q: string; issues: SearchIssueResult[] } | null>(null);
  const request = useRef(0);
  const suggestions = day.suggestions;
  const trimmed = query.trim();
  const searching = trimmed !== "" && found?.q !== trimmed;
  const results = trimmed === "" ? null : found?.q === trimmed ? found.issues : [];

  useEffect(() => {
    if (trimmed === "") return;
    const token = ++request.current;
    const timer = setTimeout(() => {
      apiRequest<SearchResponseDto>(`/api/search?q=${encodeURIComponent(trimmed)}`)
        .then((r) => token === request.current && setFound({ q: trimmed, issues: r.issues.slice(0, SEARCH_SHOWN) }))
        .catch(() => token === request.current && setFound({ q: trimmed, issues: [] }));
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [trimmed]);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") setQuery("");
    if (event.key === "Enter") {
      const first = results?.find((r) => !planned.has(r.id));
      if (first) {
        event.preventDefault();
        onAdd(first.id);
        setQuery("");
      }
    }
  }

  const nothingSuggested =
    !suggestions || (suggestions.due.length === 0 && suggestions.started.length === 0 && !suggestions.carryOver);

  return (
    <div className="mt-2 flex min-h-0 flex-1 flex-col gap-3">
      <label className="relative block">
        <span className="sr-only">Search issues to add to today</span>
        <MaterialSymbol name={ms.search} size={16} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Search issues to add"
          className="h-8 w-full rounded-lg border border-border bg-surface pl-8 pr-2 text-[12.5px] text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        />
      </label>
      <div className="max-h-[360px] min-h-0 flex-1 overflow-y-auto lg:max-h-none">
        {results !== null ? (
          <SuggestionGroup title={searching ? "Searching…" : results.length === 0 ? "No matching issues" : "Results"}>
            {results.map((r) => (
              <SuggestionRow
                key={r.id}
                issueKey={r.key}
                title={r.title}
                meta={r.projectName}
                href={r.href}
                planned={planned.has(r.id)}
                busy={busy}
                onAdd={() => onAdd(r.id)}
              />
            ))}
          </SuggestionGroup>
        ) : (
          <div className="flex flex-col gap-3">
            {suggestions?.carryOver && (
              <div className="rounded-lg bg-cat-orange-tint px-3 py-2.5">
                <p className="text-[12.5px] font-semibold text-foreground">
                  {carryOverPrompt(suggestions.carryOver.issues.length, suggestions.carryOver.fromDate, day.today)}
                </p>
                <p className="mt-0.5 truncate text-[11.5px] text-foreground-soft">
                  {suggestions.carryOver.issues.map((i) => i.key).join(", ")}
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={onCarryOver}
                  className="mt-2 inline-flex h-7 items-center gap-1 rounded-md bg-primary px-2.5 text-[12px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <MaterialSymbol name={ms.history} size={14} />
                  Carry over
                </button>
              </div>
            )}
            {suggestions && suggestions.due.length > 0 && (
              <IssueSuggestions title="Due today or overdue" issues={suggestions.due} today={day.today} planned={planned} busy={busy} onAdd={onAdd} />
            )}
            {suggestions && suggestions.started.length > 0 && (
              <IssueSuggestions title="Started yesterday" issues={suggestions.started} today={day.today} planned={planned} busy={busy} onAdd={onAdd} />
            )}
            {nothingSuggested && (
              <p className="text-[12px] text-muted-foreground">
                Nothing due or left from yesterday. Search above, or use the sun button on any issue.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function IssueSuggestions({
  title,
  issues,
  today,
  planned,
  busy,
  onAdd,
}: {
  title: string;
  issues: MyDayIssueDto[];
  today: string;
  planned: Set<string>;
  busy: boolean;
  onAdd: (issueId: string) => void;
}) {
  return (
    <SuggestionGroup title={title}>
      {issues.map((i) => (
        <SuggestionRow
          key={i.id}
          issueKey={i.key}
          title={i.title}
          meta={i.dueDate ? `Due ${dueLabel(i.dueDate, today)}` : i.projectName}
          danger={i.overdue}
          href={i.href}
          planned={planned.has(i.id)}
          busy={busy}
          onAdd={() => onAdd(i.id)}
        />
      ))}
    </SuggestionGroup>
  );
}

function SuggestionGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-[11px] font-medium uppercase tracking-[0.03em] text-muted-foreground">{title}</p>
      <ul className="flex flex-col">{children}</ul>
    </div>
  );
}

function SuggestionRow({
  issueKey,
  title,
  meta,
  danger = false,
  href,
  planned,
  busy,
  onAdd,
}: {
  issueKey: string;
  title: string;
  meta: string;
  danger?: boolean;
  href: string;
  planned: boolean;
  busy: boolean;
  onAdd: () => void;
}) {
  return (
    <li className="flex h-10 items-center gap-2">
      <Link
        href={href}
        className="flex min-w-0 flex-1 flex-col rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <span className="flex min-w-0 items-center gap-1.5 text-[12.5px]">
          <span className="shrink-0 font-mono text-[11.5px] font-semibold text-accent">{issueKey}</span>
          <span className="truncate font-medium text-foreground">{title}</span>
        </span>
        <span className={cn("truncate text-[11.5px]", danger ? "font-semibold text-danger-ink" : "text-muted-foreground")}>{meta}</span>
      </Link>
      {planned ? (
        <span className="shrink-0 text-[11.5px] text-muted-foreground">In plan</span>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={onAdd}
          aria-label={`Add ${issueKey} to today`}
          title="Add to today"
          className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border text-foreground-soft hover:bg-surface-sunken disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <MaterialSymbol name={ms.add} size={16} />
        </button>
      )}
    </li>
  );
}
