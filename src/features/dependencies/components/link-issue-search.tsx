"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { cn } from "@/shared/lib/utils";
import { moveActive } from "@/features/people/lib/person-picker";
import { TypeToFindMore } from "@/features/issues/components/epic-menu-items";
import { statusPillClass, TypeIcon } from "@/features/issues/components/issue-list-parts";
import { useLinkCandidates } from "@/features/dependencies/hooks/use-link-candidates";
import {
  alreadyLinkedReason,
  initialActive,
  linkedLabel,
  linkEnterAction,
  looksLikeIssueKey,
} from "@/features/dependencies/lib/link-picker";
import { LINK_SEARCH_MIN_CHARS } from "@/features/dependencies/validation/dependency.schemas";
import type { LinkRelationDto } from "@/features/dependencies/types/dependency.types";

/** The other issue, as the POST takes it (27_dependencies §7). */
export type LinkTarget = { targetId: string } | { targetKey: string };

// The link row's issue field (27_dependencies §5, BR-14, DEP-3): a WAI-ARIA
// combobox after the person picker (ADR-0101 §2). A key typed and entered
// links exactly as the plain key field did; words search every project the
// viewer can see, on the server.
export function LinkIssueSearch({
  issueId,
  relation,
  saving,
  onLink,
  onCancel,
}: {
  issueId: string;
  relation: LinkRelationDto;
  saving: boolean;
  onLink: (target: LinkTarget) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const listRef = useRef<HTMLUListElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(true);
  const [active, setActive] = useState(-1);
  const search = useLinkCandidates(issueId, query);
  const { items, status, settledQuery, hasMore } = search;
  const q = query.trim();

  const reasons = useMemo(() => items.map((c) => alreadyLinkedReason(c, relation)), [items, relation]);
  const enabled = useMemo(() => reasons.map((r) => r === null), [reasons]);

  // A new answer places the highlight afresh, during render rather than in
  // an effect, so Enter right after it lands acts on the new list.
  const answer = `${status}|${settledQuery}|${items.length}`;
  const [seenAnswer, setSeenAnswer] = useState(answer);
  if (answer !== seenAnswer) {
    setSeenAnswer(answer);
    setActive(initialActive(items, enabled, settledQuery));
  }
  const showList = open && q.length >= LINK_SEARCH_MIN_CHARS;
  // Changing the relation can disable the highlighted row, and a closed list
  // shows none: neither is picked by Enter.
  const highlighted = showList && active >= 0 && enabled[active] ? active : -1;

  // Closed by a press outside the field, its list and its buttons — not on
  // blur, which a press on Link would cause before its click lands.
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    if (highlighted < 0) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${highlighted}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [highlighted]);

  const action = linkEnterAction({ query, settledQuery, status, active: highlighted });

  function submit() {
    if (saving) return;
    if (action === "pick") {
      const picked = items[highlighted];
      if (picked) onLink({ targetId: picked.id });
    } else if (action === "key") {
      onLink({ targetKey: query.trim() });
    }
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        event.preventDefault();
        // The first arrow on a closed list opens it where it was.
        if (!showList) setOpen(true);
        else setActive(moveActive(highlighted, event.key, enabled));
        return;
      }
      case "Enter":
        event.preventDefault();
        submit();
        return;
      case "Escape":
        // First the list, then the row — the combobox's own Escape before
        // the one the plain key field always had.
        event.preventDefault();
        if (showList) setOpen(false);
        else onCancel();
        return;
    }
  }

  const current = status === "ready" && settledQuery === q;
  const activeId = highlighted >= 0 && items[highlighted] ? `${id}-opt-${items[highlighted].id}` : undefined;
  const announcement =
    status === "error"
      ? "Couldn't search issues"
      : !current || !showList
        ? ""
        : items.length === 0
          ? `No issues match “${settledQuery}”`
          : `${items.length === 1 ? "1 issue" : `${items.length} issues`}${hasMore ? ", more if you type more" : ""}`;

  return (
    // `contents` keeps the row's flex layout; the box is only for "outside".
    <div ref={rootRef} className="contents">
      <div className="relative">
        <Input
          autoFocus
          type="text"
          role="combobox"
          aria-label="Issue to link"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList ? activeId : undefined}
          autoComplete="off"
          spellCheck={false}
          value={query}
          placeholder="Key or title, e.g. VWP-42"
          className="w-72"
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          // Tabbing away closes it; a click's blur is the listener's call.
          onBlur={(e) => {
            if (e.relatedTarget && !rootRef.current?.contains(e.relatedTarget)) setOpen(false);
          }}
          onFocus={() => setOpen(true)}
        />
        <div role="status" aria-live="polite" className="sr-only">
          {announcement}
        </div>
        {showList && (
          <div className="absolute left-0 top-full z-50 mt-1 w-[28rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[10px] border border-border bg-surface shadow-lg">
            <ul
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label="Issues"
              aria-busy={!current || undefined}
              className={cn("max-h-72 overflow-y-auto p-1 transition-opacity", !current && "opacity-60")}
            >
              {items.map((candidate, index) => {
                const reason = reasons[index];
                const marker = reason ?? linkedLabel(candidate.linked);
                return (
                  <li
                    key={candidate.id}
                    id={`${id}-opt-${candidate.id}`}
                    data-index={index}
                    role="option"
                    aria-selected={index === highlighted}
                    aria-disabled={reason !== null || undefined}
                    // Keep focus in the field, as a combobox's list never takes it.
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => reason === null && !saving && onLink({ targetId: candidate.id })}
                    onMouseMove={() => reason === null && active !== index && setActive(index)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-2.5 py-2",
                      reason !== null
                        ? "cursor-not-allowed opacity-60"
                        : cn("cursor-pointer", index === highlighted && "bg-muted"),
                    )}
                  >
                    <TypeIcon type={candidate.type} />
                    <span className="shrink-0 font-mono text-[12px] font-medium text-accent">{candidate.key}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-foreground">{candidate.title}</span>
                      <span className="block truncate text-[12px] text-muted-foreground">
                        {candidate.projectName}
                        {marker && <> · {marker}</>}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "shrink-0 rounded-[6px] px-2 py-0.5 text-[11px] font-semibold",
                        statusPillClass(candidate.workflowStatus.color),
                      )}
                    >
                      {candidate.workflowStatus.name}
                    </span>
                  </li>
                );
              })}
            </ul>
            {status === "error" && (
              <p className="px-3 py-2.5 text-center text-[12px] text-muted-foreground">
                Couldn&apos;t search issues.{" "}
                <button type="button" onClick={search.retry} className="underline">
                  Try again
                </button>
              </p>
            )}
            {status === "loading" && items.length === 0 && (
              <p className="px-3 py-2.5 text-center text-[12px] text-muted-foreground">Searching…</p>
            )}
            {current && items.length === 0 && (
              <p className="px-3 py-2.5 text-center text-[12px] text-muted-foreground">
                No issues match &ldquo;{settledQuery}&rdquo;.
                {looksLikeIssueKey(settledQuery) && " Press Enter to link by key."}
              </p>
            )}
            {current && hasMore && <TypeToFindMore className="border-t border-border px-3 text-center" />}
          </div>
        )}
      </div>
      <Button size="sm" onClick={submit} loading={saving} disabled={action === "block"}>
        Link
      </Button>
      <Button size="sm" variant="ghost" onClick={onCancel} disabled={saving}>
        Cancel
      </Button>
    </div>
  );
}
