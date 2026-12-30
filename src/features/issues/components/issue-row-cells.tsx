"use client";

import { createContext, useContext, useRef } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";
import { AssigneeItems, PriorityItems, StatusItems } from "./detail/issue-fields";
import { formatDue } from "./issue-list-parts";
import { allowedStatuses, type RowEdit, type RowMember } from "@/features/issues/lib/row-edit";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";

// The issue lists' editable cells (04_issues BR-21): status, assignee,
// priority and due date, each opening the issue page's own menu so the two
// can't offer different choices. The list owns the write; a cell only says
// what was picked. Used by the project Issues page, the Backlog (Stitch 08)
// and the cross-project table (Stitch 13).
//
// Every control is a real button, so Tab reaches it, Enter or Space opens it,
// the menu takes the arrows and Escape hands focus back. Clicks on them never
// open the row: the row skips anything that is a button, an input or inside a
// menu, and `relative z-[1]` keeps them above any stretched link. Each cell is
// marked `data-row-edit`, so the Backlog's draggable row knows a press there is
// the cell's, not the start of a drag.

/** What a row's menus offer: its own project's workflow and people. */
export interface RowOptions {
  statuses: readonly WorkflowStatusDto[];
  /** From a status to the statuses it may move to; null when any move is allowed. */
  allowedMoves: Record<string, string[]> | null;
  members: readonly RowMember[];
}

export interface RowEditing {
  /**
   * Whether this row's cells are controls; false draws values (a viewer). Per
   * row, from the server: on /issues the rows span projects with different
   * roles.
   */
  canEdit: (item: IssueListItemDto) => boolean;
  /** The row's project's options, or null while they load. */
  optionsFor: (item: IssueListItemDto) => RowOptions | null;
  /**
   * A cell is about to be used (hovered, focused or opened): a list spanning
   * projects reads the row's project's options now, once per project.
   */
  prefetch?: (item: IssueListItemDto) => void;
  /** Rows with a write in flight; their cells wait. */
  pending: ReadonlySet<string>;
  onEdit: (item: IssueListItemDto, edit: RowEdit) => void;
  /** The optional Start column (BR-20). */
  showStart: boolean;
  /**
   * The project Issues page's optional Resolved column (BR-17a), its day on
   * `timeZone`'s clock. The other row lists have no column chooser.
   */
  showResolved?: { timeZone: string };
}

const RowEditingContext = createContext<RowEditing | null>(null);
export const RowEditingProvider = RowEditingContext.Provider;

/** Null where a list draws its rows read-only (the drag overlay, say). */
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
  onUse,
  children,
}: {
  label: string;
  busy: boolean;
  trigger: React.ReactNode;
  className?: string;
  onUse?: () => void;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenu onOpenChange={(open) => open && onUse?.()}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-row-edit=""
          disabled={busy}
          aria-label={label}
          onPointerEnter={onUse}
          onFocus={onUse}
          className={cn(CELL, className)}
        >
          {trigger}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The menu while the row's project's options are on their way. */
function Loading() {
  return <DropdownMenuItem disabled>Loading…</DropdownMenuItem>;
}

export function StatusCell({
  item,
  editing,
  pill,
  className,
}: {
  item: IssueListItemDto;
  editing: RowEditing;
  pill: React.ReactNode;
  className?: string;
}) {
  const current = item.workflowStatus;
  if (!editing.canEdit(item) || !current) return <>{pill}</>;
  const options = editing.optionsFor(item);
  return (
    <CellMenu
      label={`${item.key} status: ${current.name}`}
      busy={editing.pending.has(item.id)}
      trigger={pill}
      className={cn("flex", className)}
      onUse={() => editing.prefetch?.(item)}
    >
      {options ? (
        <StatusItems
          issue={{
            workflowStatus: current,
            allowedStatuses: allowedStatuses(current.id, options.statuses, options.allowedMoves),
          }}
          onPick={(to) => editing.onEdit(item, { field: "status", to })}
        />
      ) : (
        <Loading />
      )}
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
  if (!editing.canEdit(item)) return <>{mark}</>;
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
  if (!editing.canEdit(item)) return <>{face}</>;
  const options = editing.optionsFor(item);
  return (
    <CellMenu
      label={`${item.key} assignee: ${item.assignee?.name ?? "unassigned"}`}
      busy={editing.pending.has(item.id)}
      trigger={face}
      className="flex rounded-full"
      onUse={() => editing.prefetch?.(item)}
    >
      {/* Only the row's own project's people: on /issues each row's list is
          its project's, never the union (BR-21). */}
      {options ? (
        <AssigneeItems
          issue={item}
          members={[...options.members]}
          onPick={({ assigneeId }) => editing.onEdit(item, { field: "assignee", assigneeId })}
        />
      ) : (
        <Loading />
      )}
    </CellMenu>
  );
}

/** Each list's own due-date type: 06's, Stitch 08's and Stitch 13's. */
const DUE_LOOK = {
  issues: { base: "min-w-14 text-right", overdue: "font-medium text-danger-ink", onTime: "" },
  backlog: { base: "", overdue: "font-medium text-danger-text", onTime: "text-muted-foreground" },
  table: { base: "text-right text-xs tabular-nums", overdue: "font-semibold text-danger-ink", onTime: "text-muted-foreground" },
} as const;

/** The browser's own date picker, as the issue page's due date uses; × clears it. */
export function DueCell({
  item,
  editing,
  thisYear,
  look = "issues",
}: {
  item: IssueListItemDto;
  editing: RowEditing;
  thisYear: number;
  look?: keyof typeof DUE_LOOK;
}) {
  const input = useRef<HTMLInputElement>(null);
  const day = item.dueDate?.slice(0, 10) ?? null;
  const type = DUE_LOOK[look];
  const text = (
    <span
      className={cn(type.base, item.dueOverdue ? type.overdue : type.onTime)}
      title={item.dueOverdue ? "Overdue" : undefined}
    >
      {item.dueDate ? formatDue(item.dueDate, thisYear) : "—"}
      {item.dueOverdue && <span className="sr-only"> (overdue)</span>}
    </span>
  );
  if (!editing.canEdit(item)) return text;
  const busy = editing.pending.has(item.id);
  return (
    <span data-row-edit="" className="group/due relative flex min-w-14 items-center justify-end">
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
