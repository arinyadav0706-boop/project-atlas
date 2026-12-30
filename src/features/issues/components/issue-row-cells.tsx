"use client";

import { createContext, useContext, useRef } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";
import { AssigneeItems, PriorityItems, StatusItems } from "./detail/issue-fields";
import { formatDue } from "./issue-list-parts";
import { allowedStatuses, type RowEdit, type RowMember } from "@/features/issues/lib/row-edit";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";

// The Issues list's editable cells (04_issues BR-21): status, assignee,
// priority and due date, each opening the issue page's own menu so the two
// can't offer different choices. The page owns the write; a cell only says
// what was picked.
//
// Every control is a real button, so Tab reaches it, Enter or Space opens it,
// the menu takes the arrows and Escape hands focus back. Clicks on them never
// open the row: the row skips anything that is a button, an input or inside a
// menu, and `relative z-[1]` keeps them above any stretched link.

export interface RowEditing {
  /** False for a viewer: the cells draw values, not controls. */
  canEdit: boolean;
  statuses: readonly WorkflowStatusDto[];
  allowedMoves: Record<string, string[]> | null;
  members: readonly RowMember[];
  /** Rows with a write in flight; their cells wait. */
  pending: ReadonlySet<string>;
  onEdit: (item: IssueListItemDto, edit: RowEdit) => void;
  /** The optional Start column (BR-20). */
  showStart: boolean;
  /** The optional Resolved column (BR-17), its day on `timeZone`'s clock. */
  showResolved: boolean;
  timeZone: string;
}

const RowEditingContext = createContext<RowEditing | null>(null);
export const RowEditingProvider = RowEditingContext.Provider;

/** Null outside the Issues page: the Backlog draws the same row read-only. */
export function useRowEditing(): RowEditing | null {
  return useContext(RowEditingContext);
}

const CELL =
  "relative z-[1] rounded-[6px] transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50 data-[state=open]:bg-muted";

function CellMenu({
  label,
  busy,
  trigger,
  className,
  children,
}: {
  label: string;
  busy: boolean;
  trigger: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" disabled={busy} aria-label={label} className={cn(CELL, className)}>
          {trigger}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function StatusCell({
  item,
  editing,
  pill,
}: {
  item: IssueListItemDto;
  editing: RowEditing;
  pill: React.ReactNode;
}) {
  const current = item.workflowStatus;
  if (!editing.canEdit || !current) return <>{pill}</>;
  return (
    <CellMenu
      label={`${item.key} status: ${current.name}`}
      busy={editing.pending.has(item.id)}
      trigger={pill}
      className="flex"
    >
      <StatusItems
        issue={{
          workflowStatus: current,
          allowedStatuses: allowedStatuses(current.id, editing.statuses, editing.allowedMoves),
        }}
        onPick={(to) => editing.onEdit(item, { field: "status", to })}
      />
    </CellMenu>
  );
}

export function PriorityCell({
  item,
  editing,
  mark,
}: {
  item: IssueListItemDto;
  editing: RowEditing;
  mark: React.ReactNode;
}) {
  if (!editing.canEdit) return <>{mark}</>;
  return (
    <CellMenu
      label={`${item.key} priority: ${item.priority.toLowerCase()}`}
      busy={editing.pending.has(item.id)}
      trigger={mark}
      className="-mx-1 flex px-1 py-0.5"
    >
      <PriorityItems issue={item} onPick={({ priority }) => editing.onEdit(item, { field: "priority", priority })} />
    </CellMenu>
  );
}

export function AssigneeCell({
  item,
  editing,
  face,
}: {
  item: IssueListItemDto;
  editing: RowEditing;
  face: React.ReactNode;
}) {
  if (!editing.canEdit) return <>{face}</>;
  return (
    <CellMenu
      label={`${item.key} assignee: ${item.assignee?.name ?? "unassigned"}`}
      busy={editing.pending.has(item.id)}
      trigger={face}
      className="flex rounded-full"
    >
      <AssigneeItems
        issue={item}
        members={[...editing.members]}
        onPick={({ assigneeId }) => editing.onEdit(item, { field: "assignee", assigneeId })}
      />
    </CellMenu>
  );
}

/** The browser's own date picker, as the issue page's due date uses; × clears it. */
export function DueCell({
  item,
  editing,
  thisYear,
}: {
  item: IssueListItemDto;
  editing: RowEditing;
  thisYear: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  const day = item.dueDate?.slice(0, 10) ?? null;
  const text = (
    <span
      className={cn("min-w-14 text-right", item.dueOverdue && "font-medium text-danger-ink")}
      title={item.dueOverdue ? "Overdue" : undefined}
    >
      {item.dueDate ? formatDue(item.dueDate, thisYear) : "—"}
      {item.dueOverdue && <span className="sr-only"> (overdue)</span>}
    </span>
  );
  if (!editing.canEdit) return text;
  const busy = editing.pending.has(item.id);
  return (
    <span className="group/due relative flex min-w-14 items-center justify-end">
      {day && (
        <button
          type="button"
          disabled={busy}
          aria-label={`Clear the due date of ${item.key}`}
          onClick={() => editing.onEdit(item, { field: "dueDate", day: null })}
          className="relative z-[1] mr-0.5 rounded-md text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus group-hover/due:opacity-100"
        >
          <MaterialSymbol name={ms.close_opsz24} size={14} />
        </button>
      )}
      <button
        type="button"
        disabled={busy}
        aria-label={`${item.key} due date: ${day ?? "none"}`}
        className={cn(CELL, "-mx-1 px-1 py-0.5")}
        onClick={() => {
          const el = input.current;
          if (!el) return;
          // showPicker is missing in older Safari; focus still lets the
          // keyboard enter a date there.
          if (typeof el.showPicker === "function") el.showPicker();
          else el.focus();
        }}
      >
        {text}
      </button>
      <input
        ref={input}
        type="date"
        tabIndex={-1}
        aria-hidden
        value={day ?? ""}
        onChange={(e) => {
          const next = e.target.value || null;
          if (next !== day) editing.onEdit(item, { field: "dueDate", day: next });
        }}
        className="pointer-events-none absolute right-0 top-full h-0 w-0 opacity-0"
      />
    </span>
  );
}
