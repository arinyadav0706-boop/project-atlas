"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { parseDuration } from "@/features/time-tracking/lib/duration";
import { minutesLabel } from "@/features/timesheets/lib/format";
import { POPOVER, PRIMARY, DIALOG_BUTTON } from "@/features/timesheets/components/timesheet-parts";
import { cn } from "@/shared/lib/utils";
import type { TimesheetCellDto } from "@/features/timesheets/types/timesheet.types";

// One day of one row (37_timesheets BR-5–BR-9), drawn as Stitch 21's 30px
// pill. Click or type to edit; Enter or leaving the cell saves; Escape
// cancels. The duration is checked with the same parser the server uses, so a
// typo is caught before the round trip.

export function cellDomId(rowId: string, date: string): string {
  return `ts-cell-${rowId.replace(/[^a-zA-Z0-9_-]/g, "_")}-${date}`;
}

// Stitch shows every duration as h:mm ("4:00", "0:30").
function clock(minutes: number): string {
  if (minutes === 0) return "";
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

// Placeholder and empty-day dash: Stitch's #9CA3AF / #9AA0A6, darkened to pass (UI-48).
export const DASH = "text-[#6D7278] dark:text-muted-foreground";
const PILL =
  "inline-flex h-[30px] items-center justify-center rounded-full border border-line bg-background text-center text-[13px] tabular-nums text-foreground";

export function TimesheetCell({
  rowId,
  cell,
  label,
  editable,
  compact = false,
  onSave,
  issue = null,
}: {
  rowId: string;
  cell: TimesheetCellDto;
  label: string;
  /** An issue row's issue: where several entries in one cell are edited (audit T-5). */
  issue?: { key: string; href: string } | null;
  editable: boolean;
  compact?: boolean;
  onSave: (duration: string, note?: string | null) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState(cell.note ?? "");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  const id = cellDomId(rowId, cell.date);
  const width = compact ? "w-[50px]" : "w-[60px]";
  const multiple = cell.logCount > 1;
  const missingNote = cell.noteRequired && cell.minutes > 0 && !cell.note;

  async function commit() {
    const raw = draft.trim();
    if (raw === clock(cell.minutes)) {
      setEditing(false);
      return;
    }
    if (parseDuration(raw === "" ? "0" : raw) === null) {
      setError("Use 1:30, 1.5, 1h 30m or 90m (up to 24h)");
      return;
    }
    setError(null);
    setEditing(false);
    await onSave(raw === "" ? "0" : raw);
  }

  if (editing) {
    return (
      <div className="relative inline-flex">
        <input
          ref={inputRef}
          id={id}
          aria-label={`${label}, hours`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={cn(
            PILL,
            width,
            "outline-none ring-2 transition-shadow duration-150 placeholder:text-[#707782]",
            error ? "border-danger-text ring-danger-text/20" : "border-brand ring-brand/20",
          )}
          value={draft}
          inputMode="decimal"
          placeholder="0:00"
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
          onBlur={() => void commit()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void commit();
            } else if (e.key === "Escape") {
              setEditing(false);
              setError(null);
            }
          }}
        />
        {error && (
          <p
            id={`${id}-error`}
            role="alert"
            className={cn(
              "absolute left-1/2 top-full z-20 mt-1.5 w-48 -translate-x-1/2 px-2.5 py-1.5 text-[12px] text-danger-text",
              POPOVER,
            )}
          >
            {error}
          </p>
        )}
      </div>
    );
  }

  if (multiple) {
    // BR-8: several logs in one cell are edited one by one, never merged.
    return (
      <Popover>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            aria-label={`${label}: ${minutesLabel(cell.minutes)} across ${cell.logCount} entries`}
            className={cn(
              "gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
              editable ? cn(PILL, width) : "inline-flex h-[30px] items-center text-[13px] tabular-nums text-foreground",
            )}
          >
            {clock(cell.minutes)}
            <MaterialSymbol name={ms.layers} size={14} className="text-muted-foreground" />
          </button>
        </PopoverTrigger>
        <PopoverContent className={cn("w-64 p-4 text-[13px]", POPOVER)}>
          <p className="font-semibold text-foreground">
            {cell.logCount} entries · {minutesLabel(cell.minutes)}
          </p>
          {cell.entries && cell.entries.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1">
              {cell.entries.map((entry, i) => (
                <li key={i} className="flex items-start justify-between gap-3">
                  <span className="min-w-0 truncate text-muted-foreground" title={entry.note ?? undefined}>
                    {entry.note ?? "No note"}
                  </span>
                  <span className="shrink-0 font-medium tabular-nums text-foreground">{minutesLabel(entry.minutes)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-muted-foreground">
            Logged separately, so they are edited one by one{issue ? " on the issue" : ""} — nothing is merged by accident.
          </p>
          {issue && (
            <Link
              href={issue.href}
              className="mt-2 inline-block font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Open {issue.key} to edit them
            </Link>
          )}
        </PopoverContent>
      </Popover>
    );
  }

  return (
    // Read-only, the note marker sits in the table cell's corner as in 21d, so
    // the wrapper is not the positioning box.
    <div className={cn("group/cell inline-flex", editable && "relative")}>
      <button
        id={id}
        type="button"
        disabled={!editable}
        aria-label={`${label}: ${cell.minutes ? minutesLabel(cell.minutes) : "empty"}${missingNote ? ", note required" : ""}`}
        onClick={() => {
          setDraft(clock(cell.minutes));
          setEditing(true);
        }}
        onKeyDown={(e) => {
          if (/^[0-9.:]$/.test(e.key)) {
            e.preventDefault();
            setDraft(e.key);
            setEditing(true);
          }
        }}
        className={cn(
          editable
            ? cn(
                PILL,
                width,
                "relative cursor-text transition-[border-color,box-shadow] duration-150 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
                missingNote && "border-[1.5px] border-danger pr-3.5 hover:border-danger",
              )
            : cn("inline-flex h-[30px] cursor-default items-center px-1 text-[13px] tabular-nums", cell.minutes ? "text-foreground" : DASH),
        )}
      >
        {cell.minutes ? clock(cell.minutes) : editable ? <span className="text-[#707782] dark:text-muted-foreground">0:00</span> : "—"}
        {missingNote && editable && (
          <MaterialSymbol name={ms.error_fill1} size={14} className="pointer-events-none absolute right-[5px] text-danger" />
        )}
      </button>

      {cell.minutes > 0 && (editable || cell.note) && (
        <Popover
          open={noteOpen}
          onOpenChange={(open) => {
            setNoteOpen(open);
            if (open) setNoteDraft(cell.note ?? "");
          }}
        >
          <PopoverTrigger asChild>
            {/* Stitch's blue corner marks a note (21d); the add-note button
                itself shows on hover or focus. */}
            <button
              type="button"
              aria-label={cell.note ? `${label}: note — ${cell.note}` : `${label}: add a note`}
              className={cn(
                "absolute flex size-4 items-start justify-end rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
                editable ? "-right-1.5 -top-1.5" : "right-0 top-0",
              )}
            >
              {cell.note && (
                <span
                  aria-hidden
                  className="size-0 border-solid [border-color:transparent_#2F7EDA_transparent_transparent] [border-width:0_8px_8px_0] group-hover/cell:hidden"
                />
              )}
              <MaterialSymbol
                name={ms.chat_bubble}
                size={12}
                className={cn(
                  cell.note ? "hidden text-brand group-hover/cell:block" : "text-muted-foreground opacity-0 group-hover/cell:opacity-100 group-focus-within/cell:opacity-100",
                )}
              />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" sideOffset={6} className={cn("w-80 p-4", POPOVER)}>
            <label className="text-[12px] font-semibold text-foreground-soft" htmlFor={`${id}-note`}>
              Note{cell.noteRequired ? " · required" : ""}
            </label>
            <textarea
              id={`${id}-note`}
              className="mt-2 min-h-24 w-full resize-none rounded-[14px] border border-border-strong bg-background p-3 text-[13px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-brand"
              maxLength={1000}
              placeholder="What was this time spent on?"
              value={noteDraft}
              readOnly={!editable}
              onChange={(e) => setNoteDraft(e.target.value)}
            />
            {editable && (
              <div className="mt-3 flex justify-end gap-2">
                <button type="button" className={cn(DIALOG_BUTTON, "h-9")} onClick={() => setNoteOpen(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className={cn(PRIMARY, "h-9")}
                  onClick={async () => {
                    const ok = await onSave(clock(cell.minutes), noteDraft.trim() || null);
                    if (ok) setNoteOpen(false);
                  }}
                >
                  Save note
                </button>
              </div>
            )}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
