"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { cn } from "@/shared/lib/utils";
import { usePeopleSearch } from "@/features/people/hooks/use-people-search";
import { enterAction, moveActive, personSubtitle, resultAnnouncement } from "@/features/people/lib/person-picker";
import type { PersonDto } from "@/features/people/types/people.types";
import { PeopleSkeleton } from "./people-skeleton";

// The one person picker (ADR-0101 §2): a WAI-ARIA combobox whose listbox shows
// the organization's people as soon as it opens, searches on the server as you
// type, and keeps people who can't be picked in view, disabled, with the reason.
// Styled after Stitch 22h and 24f.

/** What a chip or the current choice needs to draw. */
export type PickedPerson = Pick<PersonDto, "id" | "name" | "avatarUrl">;

export interface PersonPickerProps {
  /** The search field's accessible name. */
  label: string;
  placeholder?: string;
  /** Chips above the field, rows toggle; otherwise one pick and done. */
  multiple?: boolean;
  /** People picked so far (multiple), or the current choice (single). */
  selected: readonly PickedPerson[];
  onPick: (person: PersonDto) => void;
  /** Multiple only: a chip's × or a picked row pressed again. */
  onRemove?: (person: PickedPerson) => void;
  /** Annotates each person with their role there (`projectRole`). */
  projectId?: string;
  /** Why a person can't be picked; null when they can. */
  unavailable?: (person: PersonDto) => string | null;
  /** Extra guidance under "No one matches …", e.g. the account rule. */
  noMatch?: (query: string) => React.ReactNode;
  /** Escape on an empty field: a popover caller closes. */
  onEscape?: () => void;
  autoFocus?: boolean;
  /** Nothing can be picked or removed, e.g. while the caller saves the picks. */
  disabled?: boolean;
  className?: string;
  listClassName?: string;
}

const MUTED = "text-[#5F6672] dark:text-muted-foreground";

export function PersonPicker({
  label,
  placeholder = "Search by name or email…",
  multiple = false,
  selected,
  onPick,
  onRemove,
  projectId,
  unavailable,
  noMatch,
  onEscape,
  autoFocus = false,
  disabled = false,
  className,
  listClassName,
}: PersonPickerProps) {
  const id = useId();
  const listId = `${id}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const search = usePeopleSearch(query, projectId);
  const { people, status, settledQuery, hasMore, loadingMore } = search;

  const selectedIds = useMemo(() => new Set(selected.map((p) => p.id)), [selected]);
  const reasons = useMemo(() => people.map((p) => unavailable?.(p) ?? null), [people, unavailable]);
  const enabled = useMemo(() => reasons.map((r) => r === null), [reasons]);

  // A new answer starts the highlight on its first pickable person, so Enter
  // right after typing picks the top match.
  // Only when the list itself is replaced, not when a page is appended.
  const answer = `${status}|${settledQuery}`;
  const [seenAnswer, setSeenAnswer] = useState(answer);
  if (answer !== seenAnswer) {
    setSeenAnswer(answer);
    setActive(enabled.indexOf(true));
  }

  useEffect(() => {
    if (active < 0) return;
    const row = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    row?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function choose(index: number) {
    const person = people[index];
    if (disabled || !person || !enabled[index]) return;
    if (multiple && selectedIds.has(person.id)) onRemove?.(person);
    else onPick(person);
    setActive(index);
    inputRef.current?.focus();
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
      case "Home":
      case "End": {
        if ((event.key === "Home" || event.key === "End") && query) return; // caret keys while typing
        event.preventDefault();
        const next = moveActive(active, event.key, enabled);
        if (event.key === "ArrowDown" && next === active && hasMore) search.loadMore();
        setActive(next);
        return;
      }
      case "Enter": {
        const action = enterAction({ query, settledQuery, status, active });
        if (action === "submit") return;
        event.preventDefault();
        if (action === "pick") choose(active);
        return;
      }
      case "Escape":
        if (query) {
          event.preventDefault();
          event.stopPropagation();
          setQuery("");
        } else if (onEscape) {
          event.preventDefault();
          onEscape();
        }
        return;
      case "Backspace":
        if (multiple && !query && selected.length > 0) {
          const last = selected[selected.length - 1];
          if (last) onRemove?.(last);
        }
        return;
    }
  }

  const announcement =
    status === "loading" ? "" : status === "error" ? "Couldn't load people" : resultAnnouncement(people.length, hasMore, settledQuery);
  const activeId = active >= 0 && people[active] ? `${id}-opt-${people[active].id}` : undefined;
  const showSkeleton = status === "loading" && people.length === 0;

  return (
    <div className={cn("flex flex-col", className)}>
      <div
        onClick={() => inputRef.current?.focus()}
        className="flex min-h-10 w-full cursor-text flex-wrap items-center gap-1.5 rounded-[20px] border border-[#E3E5E9] bg-surface py-1.5 pl-3 pr-2 transition-colors focus-within:border-[#276ECA] focus-within:ring-2 focus-within:ring-focus/30 dark:border-border"
      >
        <MaterialSymbol name={ms.search} size={18} className={MUTED} />
        {multiple &&
          selected.map((person) => (
            <span
              key={person.id}
              className="flex h-7 max-w-[200px] items-center gap-1.5 rounded-full bg-[#EAF3FD] pl-1 pr-1 text-[13px] font-medium text-[#1C6EC9] dark:bg-accent-tint dark:text-primary-ink"
            >
              <UserAvatar name={person.name} src={person.avatarUrl} className="size-5 text-[9px] font-semibold" />
              <span className="truncate">{person.name}</span>
              <button
                type="button"
                aria-label={`Remove ${person.name}`}
                disabled={disabled}
                onClick={(event) => {
                  event.stopPropagation();
                  onRemove?.(person);
                  inputRef.current?.focus();
                }}
                className="flex size-5 shrink-0 items-center justify-center rounded-full hover:bg-[#D6E6FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:pointer-events-none dark:hover:bg-muted"
              >
                <MaterialSymbol name={ms.close} size={14} />
              </button>
            </span>
          ))}
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={label}
          aria-expanded
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          autoFocus={autoFocus}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={multiple && selected.length > 0 ? "Add someone else…" : placeholder}
          className="h-7 min-w-[140px] flex-1 bg-transparent text-sm text-[#16181D] outline-none placeholder:text-[#6B6D7C] dark:text-foreground dark:placeholder:text-muted-foreground"
        />
      </div>

      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>

      <div
        className={cn(
          "mt-2 overflow-hidden rounded-[18px] border border-[#E8EAED] bg-surface dark:border-border",
          listClassName,
        )}
      >
        {status === "error" ? (
          <div className="flex flex-col items-center gap-2 px-4 py-6 text-center">
            <MaterialSymbol name={ms.error} size={22} className="text-[#C2413F] dark:text-danger-text" />
            <p className="text-[13px] font-medium text-[#16181D] dark:text-foreground">Couldn&apos;t load people.</p>
            <button
              type="button"
              onClick={search.retry}
              className="h-8 rounded-full border border-[#E3E5E9] px-3.5 text-[13px] font-medium text-[#2E3440] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-border dark:text-foreground-soft dark:hover:bg-muted"
            >
              Try again
            </button>
          </div>
        ) : showSkeleton ? (
          <PeopleSkeleton />
        ) : status === "ready" && people.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 px-5 py-6 text-center">
            <span className="mb-1 flex size-10 items-center justify-center rounded-full bg-[#F1F3F5] dark:bg-muted">
              <MaterialSymbol name={ms.manage_search} size={22} className={MUTED} />
            </span>
            <p className="text-[13px] font-semibold text-[#16181D] dark:text-foreground">
              {settledQuery ? <>No one matches &ldquo;{settledQuery}&rdquo;</> : "No people to show"}
            </p>
            {settledQuery && noMatch?.(settledQuery)}
          </div>
        ) : null}

        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label="People"
          aria-multiselectable={multiple || undefined}
          aria-busy={status === "loading" || undefined}
          aria-disabled={disabled || undefined}
          hidden={status === "error" || showSkeleton || people.length === 0}
          className={cn(
            "max-h-[264px] overflow-y-auto p-1.5 transition-opacity",
            (status === "loading" || disabled) && "opacity-60",
            disabled && "pointer-events-none",
          )}
        >
          {people.map((person, index) => {
            const reason = reasons[index];
            const picked = selectedIds.has(person.id);
            return (
              <li
                key={person.id}
                id={`${id}-opt-${person.id}`}
                data-index={index}
                role="option"
                aria-selected={picked}
                aria-disabled={reason !== null || undefined}
                // Keep focus in the field, as a combobox's list never takes it.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(index)}
                onMouseMove={() => reason === null && active !== index && setActive(index)}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-2.5 py-2",
                  reason !== null
                    ? "cursor-not-allowed"
                    : cn("cursor-pointer", index === active && "bg-[#F1F3F5] dark:bg-muted"),
                  picked && "bg-[#F8FBFF] dark:bg-accent-tint",
                  picked && index === active && "bg-[#EAF3FD]",
                )}
              >
                <UserAvatar
                  name={person.name}
                  src={person.avatarUrl}
                  className={cn("size-8 text-xs font-semibold", reason !== null && "opacity-50")}
                />
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "block truncate text-[13px] font-medium",
                      reason !== null ? MUTED : "text-[#0B0D12] dark:text-foreground",
                    )}
                  >
                    {person.name}
                  </span>
                  <span className={cn("block truncate text-xs", MUTED)}>{personSubtitle(person)}</span>
                </span>
                {reason !== null ? (
                  <span className="shrink-0 rounded-full bg-[#F1F3F5] px-2.5 py-0.5 text-[11px] font-medium text-[#5F6672] dark:bg-muted dark:text-muted-foreground">
                    {reason}
                  </span>
                ) : picked ? (
                  <MaterialSymbol name={ms.check_circle_fill1} size={20} className="text-[#276ECA] dark:text-primary-ink" />
                ) : multiple ? (
                  <span aria-hidden className="size-[18px] shrink-0 rounded-full border-[1.5px] border-[#91959A] dark:border-muted-foreground" />
                ) : null}
              </li>
            );
          })}
        </ul>

        {hasMore && status === "ready" && (
          <div className="border-t border-[#F1F3F5] px-1.5 py-1 dark:border-border">
            <button
              type="button"
              onClick={search.loadMore}
              disabled={loadingMore || disabled}
              className="h-8 w-full rounded-lg text-[13px] font-medium text-[#1C6EC9] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60 dark:text-primary-ink dark:hover:bg-muted"
            >
              {loadingMore ? "Loading…" : "Show more people"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
