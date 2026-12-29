"use client";

import { useEffect, useId, useRef, useState, type ClipboardEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Checkbox } from "@/shared/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  DRAWER_SECTION_LABEL,
  SECTION_ACTION,
  SectionLabel,
} from "@/features/issues/components/detail/detail-ui";
import { useIssueSurface } from "@/features/issues/components/detail/issue-surface";
import {
  ISSUE_REFRESHED,
  useIssueRefresh,
} from "@/features/issues/components/detail/issue-refresh";
import { useChecklist } from "@/features/checklists/components/checklist-provider";
import { useHideChecked } from "@/features/checklists/hooks/use-hide-checked";
import { MAX_CHECKLIST_TEXT } from "@/features/checklists/types/checklist.types";
import { pastedLines } from "@/features/checklists/lib/paste-lines";

// The text rule is the routes' zod schema; it loads when the page is idle
// rather than with it, as only a save needs it (PERF-26).
const schemas = lazyModule(() => import("@/features/checklists/validation/checklist.schemas"));
import { lazyModule } from "@/shared/lib/lazy-module";
import type {
  ChecklistConvertDto,
  ChecklistDto,
  ChecklistItemDto,
} from "@/features/checklists/types/checklist.types";

// The Checklist section on the issue page and drawer (41_checklists §5). It
// sits beside Subtasks on both and borrows its look: label with "3/7" and a
// percentage, a 5px bar, one bordered list.
//
// Every write answers with the whole list, which replaces the local one; a
// tick or an edit shows at once and is corrected by that answer. Answers that
// arrive out of order are dropped, so a slow first tick can't undo a second.

const DONE_AT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function withItems(checklist: ChecklistDto, items: ChecklistItemDto[]): ChecklistDto {
  return {
    ...checklist,
    items,
    progress: { done: items.filter((i) => i.done).length, total: items.length },
  };
}

/** `arrayMove`: the item ends up at index `to`, as the server does it (BR-7). */
function moved<T>(list: T[], from: number, to: number): T[] {
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

export function ChecklistPanel({ projectId }: { projectId: string }) {
  const state = useChecklist();
  if (!state) return null;
  return (
    <ChecklistSection
      projectId={projectId}
      checklist={state.checklist}
      setChecklist={state.setChecklist}
    />
  );
}

function ChecklistSection({
  projectId,
  checklist,
  setChecklist,
}: {
  projectId: string;
  checklist: ChecklistDto;
  setChecklist: (next: ChecklistDto) => void;
}) {
  const drawer = useIssueSurface() === "drawer";
  const router = useRouter();
  const refreshIssue = useIssueRefresh();
  const headingId = useId();
  const [hideChecked, setHideChecked] = useHideChecked();
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);
  // Refs, not only state: two Enters in one frame both see the old state.
  const addInFlight = useRef(false);
  const [converting, setConverting] = useState<string | null>(null);
  const convertInFlight = useRef(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const seq = useRef(0);
  // Enter (or Esc) ends an edit and the field's blur follows: one ending per edit.
  const editEnded = useRef(false);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rowRefs = useRef(new Map<string, HTMLLIElement>());

  useEffect(() => schemas.whenIdle(), []);

  // Closing the drawer straight after a tick still updates the card behind it.
  useEffect(
    () => () => {
      if (!refreshTimer.current) return;
      clearTimeout(refreshTimer.current);
      router.refresh();
    },
    [router],
  );

  const { items, progress, canEdit, canConvert, max } = checklist;
  const shown = hideChecked ? items.filter((i) => !i.done) : items;
  const hiddenCount = items.length - shown.length;
  const atCap = items.length >= max;
  const pct = progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100);

  // §5: a reader with nothing to read sees no empty heading.
  if (!canEdit && items.length === 0) return null;

  function afterWrite() {
    // Activity reads on the client and listens for this.
    window.dispatchEvent(new Event(ISSUE_REFRESHED));
    if (!drawer) return;
    // The card behind the drawer shows "3/7": one refresh after a burst of
    // ticks rather than a page render per tick.
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => {
      refreshTimer.current = null;
      router.refresh();
    }, 800);
  }

  async function write(
    request: () => Promise<ChecklistDto>,
    optimistic: ChecklistDto | null,
    failure: string,
  ): Promise<ChecklistDto | null> {
    const mine = ++seq.current;
    const before = checklist;
    if (optimistic) setChecklist(optimistic);
    try {
      const next = await request();
      if (seq.current === mine) setChecklist(next);
      afterWrite();
      return next;
    } catch (error) {
      // Only a guess is taken back; with no guess the list is still true.
      if (optimistic && seq.current === mine) setChecklist(before);
      toast.error(error instanceof Error ? error.message : failure);
      return null;
    }
  }

  async function add() {
    if (addInFlight.current) return;
    addInFlight.current = true;
    try {
      const submitted = draft;
      const { checklistTextSchema } = await schemas.load();
      const parsed = checklistTextSchema.safeParse(submitted);
      if (!parsed.success) return;
      // Cleared as it's sent, so the next item can be typed while this one
      // saves; the field stays open (§5). A failure puts the text back only
      // into an empty field, never over the next item.
      setDraft("");
      setAdding(true);
      const next = await write(
        () =>
          apiRequest<ChecklistDto>(`/api/issues/${checklist.issueId}/checklist`, {
            method: "POST",
            body: { text: parsed.data },
          }),
        null,
        "Couldn't add the item.",
      );
      if (!next) setDraft((current) => (current === "" ? submitted : current));
    } finally {
      addInFlight.current = false;
      setAdding(false);
    }
  }

  /**
   * A paste of several lines is several items (SUB-11), added in order in one
   * request. The paste lands where the cursor is, as it would in a text area,
   * so "Buy " + "milk⏎eggs" is "Buy milk" and "eggs". A one-line paste is left
   * to the field.
   */
  async function addPasted(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData("text/plain");
    if (!/[\r\n]/.test(pasted)) return;
    const field = event.currentTarget;
    const before = draft;
    const start = field.selectionStart ?? before.length;
    const end = field.selectionEnd ?? before.length;
    const lines = pastedLines(before.slice(0, start) + pasted + before.slice(end));
    if (lines.length < 2) return;
    event.preventDefault();
    if (addInFlight.current) return;
    addInFlight.current = true;
    try {
      const { checklistTextSchema } = await schemas.load();
      const texts: string[] = [];
      for (const [i, line] of lines.entries()) {
        const parsed = checklistTextSchema.safeParse(line);
        if (!parsed.success) {
          // Nothing is added and the field is as it was; the paste is still
          // on the clipboard to fix and try again.
          toast.error(`Line ${i + 1}: ${parsed.error.issues[0]?.message ?? "This line can't be an item."}`);
          return;
        }
        texts.push(parsed.data);
      }
      // As for one item: the field empties as the items are sent, and a
      // failure puts back only what was typed before the paste, and only into
      // an empty field.
      setDraft("");
      setAdding(true);
      const next = await write(
        () =>
          apiRequest<ChecklistDto>(`/api/issues/${checklist.issueId}/checklist`, {
            method: "POST",
            body: { texts },
          }),
        null,
        "Couldn't add the items.",
      );
      if (next) setAnnouncement(`Added ${texts.length} checklist items.`);
      else setDraft((current) => (current === "" ? before : current));
    } finally {
      addInFlight.current = false;
      setAdding(false);
    }
  }

  function toggle(item: ChecklistItemDto) {
    const done = !item.done;
    void write(
      () =>
        apiRequest<ChecklistDto>(`/api/checklist-items/${item.id}`, {
          method: "PATCH",
          body: { done },
        }),
      withItems(
        checklist,
        items.map((i) => (i.id === item.id ? { ...i, done } : i)),
      ),
      "Couldn't update the item.",
    );
  }

  function startEdit(item: ChecklistItemDto) {
    if (!canEdit) return;
    editEnded.current = false;
    setEditingId(item.id);
    setEditText(item.text);
  }

  function cancelEdit() {
    editEnded.current = true;
    setEditingId(null);
  }

  async function saveEdit(item: ChecklistItemDto) {
    if (editEnded.current) return;
    editEnded.current = true;
    setEditingId(null);
    const { checklistTextSchema } = await schemas.load();
    const parsed = checklistTextSchema.safeParse(editText);
    // An emptied item is refused, not read as a delete (§5): Delete is in the menu.
    if (!parsed.success || parsed.data === item.text) return;
    const text = parsed.data;
    void write(
      () =>
        apiRequest<ChecklistDto>(`/api/checklist-items/${item.id}`, {
          method: "PATCH",
          body: { text },
        }),
      withItems(
        checklist,
        items.map((i) => (i.id === item.id ? { ...i, text } : i)),
      ),
      "Couldn't save the item.",
    );
  }

  async function remove(item: ChecklistItemDto) {
    const next = await write(
      () => apiRequest<ChecklistDto>(`/api/checklist-items/${item.id}`, { method: "DELETE" }),
      withItems(
        checklist,
        items.filter((i) => i.id !== item.id),
      ),
      "Couldn't delete the item.",
    );
    if (!next) return;
    toast.success("Checklist item deleted", {
      action: {
        label: "Undo",
        // BR-8: back where it was. A failed Undo says so (T-24).
        onClick: () =>
          void write(
            () =>
              apiRequest<ChecklistDto>(`/api/checklist-items/${item.id}/restore`, {
                method: "POST",
              }),
            null,
            "Couldn't restore the item.",
          ).then((restored) => {
            if (restored) toast.success("Checklist item restored");
          }),
      },
    });
  }

  async function convert(item: ChecklistItemDto) {
    // One conversion at a time, so a second click can't ask for a second subtask.
    if (convertInFlight.current) return;
    convertInFlight.current = true;
    setConverting(item.id);
    const mine = ++seq.current;
    try {
      const result = await apiRequest<ChecklistConvertDto>(
        `/api/checklist-items/${item.id}/convert`,
        { method: "POST" },
      );
      if (seq.current === mine) setChecklist(result.checklist);
      toast.success(`Created subtask ${result.subtask.key}`, {
        action: {
          label: "Open",
          onClick: () => router.push(`/projects/${projectId}/issues/${result.subtask.id}`),
        },
      });
      // The Subtasks panel reads the issue itself, so the issue is re-read.
      void refreshIssue();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't create the subtask.");
    } finally {
      convertInFlight.current = false;
      setConverting(null);
    }
  }

  /** Move to the place `target` holds now, as one server call (BR-7). */
  function moveTo(item: ChecklistItemDto, target: ChecklistItemDto) {
    const from = items.findIndex((i) => i.id === item.id);
    const to = items.findIndex((i) => i.id === target.id);
    if (from === -1 || to === -1 || from === to) return;
    setAnnouncement(`Moved "${item.text}" to position ${to + 1} of ${items.length}.`);
    void write(
      () =>
        apiRequest<ChecklistDto>(`/api/checklist-items/${item.id}/move`, {
          method: "POST",
          body: { toIndex: to },
        }),
      withItems(checklist, moved(items, from, to)),
      "Couldn't move the item.",
    );
  }

  /** ↑/↓ by one visible row, so a hidden checked item is never a step. */
  function nudge(item: ChecklistItemDto, direction: -1 | 1) {
    const at = shown.findIndex((i) => i.id === item.id);
    const target = shown[at + direction];
    if (!target) return;
    moveTo(item, target);
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <SectionLabel className={drawer ? DRAWER_SECTION_LABEL : undefined}>
            <span id={headingId}>Checklist</span>
            {!drawer && progress.total > 0 && (
              <span className="tabular-nums">
                {" "}
                {progress.done}/{progress.total}
              </span>
            )}
          </SectionLabel>
          {drawer && progress.total > 0 && (
            <span className="text-[12px] font-semibold tabular-nums text-foreground-soft">
              {progress.done}/{progress.total}
            </span>
          )}
          {progress.total > 0 && (
            // Stitch's #40C057 is 2.6:1 on white; text takes the ink shade.
            <span className="text-[11px] font-semibold tabular-nums text-success-ink">{pct}%</span>
          )}
        </div>
        {progress.done > 0 && (
          <button
            type="button"
            className={SECTION_ACTION}
            aria-pressed={hideChecked}
            onClick={() => setHideChecked(!hideChecked)}
          >
            {hideChecked
              ? `Show ${hiddenCount} checked ${hiddenCount === 1 ? "item" : "items"}`
              : "Hide checked items"}
          </button>
        )}
      </div>

      {progress.total > 0 && (
        <div
          className={cn(
            "h-[5px] w-full overflow-hidden rounded-full",
            drawer ? "bg-[#EDEFF3] dark:bg-border" : "bg-border",
          )}
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${progress.done} of ${progress.total} checklist items done`}
        >
          <div
            className="h-full rounded-full bg-success transition-[width] duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      )}

      <div
        className={cn(
          "overflow-hidden border border-border bg-surface",
          drawer ? "rounded-[10px]" : "rounded-xl",
        )}
      >
        {shown.length > 0 && (
          <ul aria-label="Checklist items">
            {shown.map((item) => {
              const editing = editingId === item.id;
              return (
                <li
                  key={item.id}
                  ref={(el) => {
                    if (el) rowRefs.current.set(item.id, el);
                    else rowRefs.current.delete(item.id);
                  }}
                  onDragOver={(e) => {
                    if (!dragId || dragId === item.id) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    setOverId(item.id);
                  }}
                  onDragLeave={() => setOverId((o) => (o === item.id ? null : o))}
                  onDrop={(e) => {
                    e.preventDefault();
                    const dragged = items.find((i) => i.id === dragId);
                    if (dragged) moveTo(dragged, item);
                    setDragId(null);
                    setOverId(null);
                  }}
                  onKeyDown={(e) => {
                    // Alt+↑/↓ anywhere on the row (§5); not while typing in it.
                    if (!canEdit || editing || !e.altKey) return;
                    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                    e.preventDefault();
                    nudge(item, e.key === "ArrowUp" ? -1 : 1);
                  }}
                  className={cn(
                    "group flex items-center gap-2 border-b last:border-b-0",
                    drawer
                      ? "border-border px-3 py-1.5 text-[12px]"
                      : "border-muted px-3.5 py-2 text-[13px]",
                    dragId === item.id && "opacity-50",
                    overId === item.id && "bg-accent-tint",
                  )}
                >
                  {canEdit && (
                    <button
                      type="button"
                      draggable
                      aria-label={`Reorder "${item.text}". Use the up and down arrow keys.`}
                      title="Drag, or use ↑/↓, to reorder"
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", item.id);
                        const row = rowRefs.current.get(item.id);
                        if (row) e.dataTransfer.setDragImage(row, 16, 16);
                        setDragId(item.id);
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setOverId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                        e.preventDefault();
                        e.stopPropagation();
                        nudge(item, e.key === "ArrowUp" ? -1 : 1);
                      }}
                      className="-ml-1 flex size-5 shrink-0 cursor-grab items-center justify-center rounded text-hint opacity-0 transition-opacity hover:text-muted-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus group-hover:opacity-100 active:cursor-grabbing max-sm:opacity-100"
                    >
                      <MaterialSymbol name={ms.drag_indicator} size={16} />
                    </button>
                  )}
                  <Checkbox
                    checked={item.done}
                    disabled={!canEdit}
                    onCheckedChange={() => toggle(item)}
                    aria-label={item.text}
                    title={
                      item.done && item.doneAt
                        ? `Checked${item.doneBy ? ` by ${item.doneBy.name}` : ""}, ${DONE_AT.format(new Date(item.doneAt))}`
                        : undefined
                    }
                  />
                  {editing ? (
                    <Input
                      autoFocus
                      value={editText}
                      maxLength={MAX_CHECKLIST_TEXT}
                      aria-label="Checklist item text"
                      className="h-7 flex-1 text-[inherit]"
                      onChange={(e) => setEditText(e.target.value)}
                      onBlur={() => void saveEdit(item)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void saveEdit(item);
                        }
                        if (e.key === "Escape") {
                          e.preventDefault();
                          cancelEdit();
                        }
                      }}
                    />
                  ) : canEdit ? (
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      title="Edit"
                      className={cn(
                        "min-w-0 flex-1 break-words rounded px-1 py-0.5 text-left hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                        item.done ? "text-muted-foreground line-through" : "text-foreground",
                      )}
                    >
                      {item.text}
                    </button>
                  ) : (
                    <span
                      className={cn(
                        "min-w-0 flex-1 break-words px-1 py-0.5",
                        item.done ? "text-muted-foreground line-through" : "text-foreground",
                      )}
                    >
                      {item.text}
                    </span>
                  )}
                  {canEdit && !editing && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label={`Actions for "${item.text}"`}
                          className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-surface-sunken hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus group-hover:opacity-100 data-[state=open]:opacity-100 max-sm:opacity-100"
                        >
                          <MaterialSymbol name={ms.more_horiz} size={16} />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-[200px]">
                        <DropdownMenuItem onSelect={() => startEdit(item)}>Edit</DropdownMenuItem>
                        {canConvert && !item.done && (
                          <DropdownMenuItem
                            disabled={converting !== null}
                            onSelect={() => void convert(item)}
                          >
                            {converting === item.id ? "Converting…" : "Convert to subtask"}
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onSelect={() => void remove(item)}
                          className="text-danger-ink focus:text-danger-ink"
                        >
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {items.length > 0 && shown.length === 0 && (
          <p
            className={cn(
              "text-muted-foreground",
              drawer ? "px-3 py-2 text-[12px]" : "px-3.5 py-2.5 text-[13px]",
            )}
          >
            Every item is checked.
          </p>
        )}

        {canEdit && (
          <div
            className={cn(
              items.length > 0 && "border-t border-muted",
              composing || atCap ? (drawer ? "px-3 py-2" : "px-3.5 py-2.5") : undefined,
            )}
          >
            {atCap ? (
              <p className="text-[13px] text-muted-foreground">
                This checklist has the maximum of {max} items. Anything more belongs in
                subtasks.
              </p>
            ) : composing ? (
              <div className="flex items-center gap-2">
                <Input
                  autoFocus
                  value={draft}
                  placeholder="Add an item…"
                  maxLength={MAX_CHECKLIST_TEXT}
                  aria-label="New checklist item"
                  className="h-8"
                  onChange={(e) => setDraft(e.target.value)}
                  onPaste={(e) => void addPasted(e)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void add();
                    }
                    if (e.key === "Escape") {
                      setDraft("");
                      setComposing(false);
                    }
                  }}
                />
                <Button
                  size="sm"
                  onClick={() => void add()}
                  loading={adding}
                  disabled={draft.trim().length === 0}
                >
                  Add
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setDraft("");
                    setComposing(false);
                  }}
                >
                  Done
                </Button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setComposing(true)}
                className={cn(
                  "flex w-full items-center gap-1.5 text-left font-semibold text-accent hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
                  drawer ? "px-3 py-2 text-[12px]" : "px-3.5 py-2.5 text-[13px]",
                )}
              >
                <MaterialSymbol name={ms.add} size={16} />
                Add checklist item
              </button>
            )}
          </div>
        )}
      </div>

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </section>
  );
}
