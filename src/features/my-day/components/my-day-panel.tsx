"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { toast } from "@/shared/lib/toast";
import { apiRequest, ApiRequestError } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import { CountPill, HomeEmpty, HomePanel } from "@/features/home/components/home-panel";
import { myDayApi } from "@/features/my-day/api/my-day-api";
import { announceMyDay, useMyDayChanged } from "@/features/my-day/lib/my-day-events";
import { carryOverPrompt, dayLabel, dueLabel, progressLabel } from "@/features/my-day/lib/my-day-display";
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
   * Run a write. A 409 (a new day, a plan changed in another tab) or a 404 (an
   * item gone) re-reads today rather than leaving a stale list on screen.
   */
  const run = useCallback(async <T,>(write: () => Promise<T>, apply: (result: T) => MyDayDto): Promise<T | null> => {
    setBusy(true);
    try {
      const result = await write();
      const next = apply(result);
      setDay(next);
      announceMyDay(next);
      return result;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't change My Day.");
      if (error instanceof ApiRequestError && (error.status === 409 || error.status === 404)) {
        try {
          const fresh = await myDayApi.get("today");
          setDay(fresh);
          announceMyDay(fresh);
        } catch {
          // The toast above is the report.
        }
      }
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  const add = (issueId: string) => run(() => myDayApi.add(day.date, issueId), (d) => d);
  const remove = (item: MyDayItemDto) => run(() => myDayApi.remove(day.date, item.id), (d) => d);
  const reorder = (ids: string[]) => {
    // Shown at once; the server's answer replaces it either way.
    const byId = new Map(day.items.map((i) => [i.id, i]));
    setDay({ ...day, items: ids.map((id) => byId.get(id)!) });
    void run(() => myDayApi.reorder(day.date, ids), (d) => d);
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
            <HomeEmpty icon="checklist" tone="orange" title="Plan your day">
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

function PlanList({
  items,
  today,
  busy,
  onReorder,
  onTick,
  onRemove,
}: {
  items: MyDayItemDto[];
  today: string;
  busy: boolean;
  onReorder: (ids: string[]) => void;
  onTick: (item: MyDayItemDto, done: boolean) => void;
  onRemove: (item: MyDayItemDto) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = items.map((i) => i.id);
  const keyOf = (id: string | number) => items.find((i) => i.id === id)?.issue.key ?? "the item";
  const positionOf = (id: string | number | undefined) => (id === undefined ? 0 : ids.indexOf(String(id)) + 1);

  // Spoken by dnd-kit's live region while moving by keyboard.
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${keyOf(active.id)}, position ${positionOf(active.id)} of ${ids.length}.`,
    onDragOver: ({ active, over }) =>
      over ? `${keyOf(active.id)} is at position ${positionOf(over.id)} of ${ids.length}.` : `${keyOf(active.id)} is not over a position.`,
    onDragEnd: ({ active, over }) =>
      over ? `Moved ${keyOf(active.id)} to position ${positionOf(over.id)} of ${ids.length}.` : `${keyOf(active.id)} was dropped back.`,
    onDragCancel: ({ active }) => `Moving ${keyOf(active.id)} was cancelled.`,
  };

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    onReorder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            "To reorder, press Space or Enter to pick up the item, use the up and down arrow keys to move it, then Space or Enter to drop it, or Escape to cancel.",
        },
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ol aria-label="Today's plan" className="-mx-1 max-h-[420px] min-h-0 flex-1 divide-y divide-border-subtle overflow-y-auto lg:max-h-none">
          {items.map((item) => (
            <PlanRow key={item.id} item={item} today={today} busy={busy} onTick={onTick} onRemove={onRemove} />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function PlanRow({
  item,
  today,
  busy,
  onTick,
  onRemove,
}: {
  item: MyDayItemDto;
  today: string;
  busy: boolean;
  onTick: (item: MyDayItemDto, done: boolean) => void;
  onRemove: (item: MyDayItemDto) => void;
}) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: item.id,
  });
  const { issue } = item;
  const tickLabel = item.doneElsewhere
    ? `${issue.key} is done in its project (${issue.statusName})`
    : item.done
      ? `Mark ${issue.key} not done`
      : `Mark ${issue.key} done`;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "group relative flex h-11 items-center gap-1.5 bg-surface px-1 text-[13px]",
        isDragging && "z-10 rounded-lg shadow-card",
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Reorder ${issue.key}`}
        className="flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus active:cursor-grabbing"
      >
        <MaterialSymbol name="drag_indicator" size={18} />
      </button>
      <button
        type="button"
        role="checkbox"
        aria-checked={item.done}
        aria-label={tickLabel}
        title={tickLabel}
        disabled={busy || item.doneElsewhere}
        onClick={() => onTick(item, !item.done)}
        className="flex size-7 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-default"
      >
        {item.done ? (
          <MaterialSymbol name="check_circle:fill=1" size={20} className="text-cat-green-ink" />
        ) : (
          <span aria-hidden className="size-[18px] rounded-full border-2 border-border-strong transition-colors group-hover:border-cat-green" />
        )}
      </button>
      <Link
        href={issue.href}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <span className="shrink-0 font-mono text-[12px] font-semibold text-accent">{issue.key}</span>
        <span className={cn("truncate font-medium", item.done ? "text-muted-foreground line-through" : "text-foreground")}>
          {issue.title}
        </span>
      </Link>
      <span className="hidden max-w-[9rem] shrink-0 truncate text-[12px] text-muted-foreground sm:inline">{issue.projectName}</span>
      {issue.dueDate && (
        <span
          className={cn(
            "w-12 shrink-0 text-right text-[12px] tabular-nums",
            issue.overdue ? "font-semibold text-danger-ink" : "text-muted-foreground",
          )}
        >
          {dueLabel(issue.dueDate, today)}
          {issue.overdue && <span className="sr-only"> (overdue)</span>}
        </span>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => onRemove(item)}
        aria-label={`Remove ${issue.key} from My Day`}
        title="Remove from My Day"
        className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-opacity hover:bg-surface-sunken focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100"
      >
        <MaterialSymbol name="close" size={16} />
      </button>
    </li>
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
        <MaterialSymbol name="search" size={16} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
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
                  <MaterialSymbol name="history" size={14} />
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
          <MaterialSymbol name="add" size={16} />
        </button>
      )}
    </li>
  );
}
