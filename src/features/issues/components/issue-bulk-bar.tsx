"use client";

import { Fragment, useState } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { initialsOf, stableTinted } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";
import { PRIORITIES, PRIORITY_META, statusPillClass } from "./issue-list-parts";
import type { BulkEditChanges } from "@/features/bulk-edit/validation/bulk-edit.schemas";
import type { FilterOptions } from "./issue-filter-row";

// Stitch 06b's floating bar: the count, four fields, Delete and close. A field
// applies the moment a value is picked (23_bulk_edit §5, project page); Delete
// asks first (BR-15). The Backlog draws it as Stitch 08b does: a tighter pill
// with a blue dot before the count and pill-shaped fields.

type Look = "issues" | "backlog";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";
const FIELD: Record<Look, string> = {
  issues: `flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[13px] font-medium text-foreground-soft transition-colors hover:bg-surface-sunken ${FOCUS} disabled:opacity-50 data-[state=open]:bg-surface-sunken`,
  backlog: `flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[13px] font-medium text-foreground-soft transition-colors hover:bg-surface-sunken ${FOCUS} disabled:opacity-50 data-[state=open]:bg-surface-sunken`,
};
const BAR: Record<Look, string> = {
  issues: "gap-3 px-4",
  backlog: "px-2",
};
const DELETE: Record<Look, string> = {
  issues: "rounded-full px-2.5 text-danger-ink",
  backlog: "rounded-full px-3.5 text-danger-text",
};
const CLOSE: Record<Look, string> = {
  issues: "rounded-full p-1 text-muted-foreground",
  backlog: "rounded-full px-3 py-1.5 text-[#8C919D] dark:text-muted-foreground",
};

function Divider() {
  return <span aria-hidden className="h-5 w-px shrink-0 bg-border" />;
}

export type BulkField = "status" | "assignee" | "priority" | "sprint";

export function IssueBulkBar({
  count,
  options,
  fields = ["status", "assignee", "priority", "sprint"],
  sprintLabel = "Sprint",
  noSprintLabel = "No sprint",
  busy,
  onApply,
  onDelete,
  onClear,
  look = "issues",
}: {
  count: number;
  options: Pick<FilterOptions, "statuses" | "members" | "sprints">;
  /** Which fields, in order: the Backlog (Stitch 08b) leads with the sprint. */
  fields?: BulkField[];
  sprintLabel?: string;
  noSprintLabel?: string;
  busy: boolean;
  onApply: (changes: BulkEditChanges) => void;
  onDelete: () => Promise<void>;
  onClear: () => void;
  look?: Look;
}) {
  const [confirming, setConfirming] = useState(false);
  const openSprints = options.sprints.filter((s) => s.status !== "COMPLETED");
  const noun = count === 1 ? "issue" : "issues";
  const renderField = (field: BulkField) => {
    switch (field) {
      case "status":
        return (
          <Field label="Status" disabled={busy} look={look}>
            {options.statuses.map((s) => (
              <DropdownMenuItem key={s.id} onSelect={() => onApply({ statusId: s.id })}>
                <span className={cn("rounded-[6px] px-2 py-0.5 text-xs font-medium", statusPillClass(s.color))}>
                  {s.name}
                </span>
              </DropdownMenuItem>
            ))}
          </Field>
        );
      case "assignee":
        return (
          <Field label="Assignee" disabled={busy} look={look}>
            <div className="max-h-72 overflow-y-auto">
              <DropdownMenuItem onSelect={() => onApply({ assigneeId: null })} className="gap-2">
                <span className="size-5 rounded-full border border-dashed border-control-off" />
                Unassigned
              </DropdownMenuItem>
              {options.members.map((m) => (
                <DropdownMenuItem key={m.userId} onSelect={() => onApply({ assigneeId: m.userId })} className="gap-2">
                  <span
                    className={cn(
                      "flex size-5 items-center justify-center rounded-full font-mono text-[9px] font-semibold",
                      stableTinted(m.name),
                    )}
                  >
                    {initialsOf(m.name)}
                  </span>
                  {m.name}
                </DropdownMenuItem>
              ))}
            </div>
          </Field>
        );
      case "priority":
        return (
          <Field label="Priority" disabled={busy} look={look}>
            {PRIORITIES.map((p) => (
              <DropdownMenuItem key={p} onSelect={() => onApply({ priority: p })} className={cn("gap-1", PRIORITY_META[p].tone)}>
                <MaterialSymbol name={PRIORITY_META[p].icon} size={16} />
                {PRIORITY_META[p].label}
              </DropdownMenuItem>
            ))}
          </Field>
        );
      case "sprint":
        return (
          <Field label={sprintLabel} disabled={busy} look={look}>
            <DropdownMenuItem onSelect={() => onApply({ sprintId: null })}>{noSprintLabel}</DropdownMenuItem>
            {openSprints.map((s) => (
              <DropdownMenuItem key={s.id} onSelect={() => onApply({ sprintId: s.id })}>
                {s.name}
              </DropdownMenuItem>
            ))}
          </Field>
        );
    }
  };


  return (
    <>
      <div
        role="toolbar"
        aria-label="Bulk actions"
        className={cn(
          "sticky bottom-6 z-30 mx-auto mt-4 flex h-12 w-fit items-center whitespace-nowrap rounded-full border border-border bg-surface shadow-[0_8px_24px_rgba(16,24,40,0.12)]",
          BAR[look],
        )}
      >
        {look === "backlog" ? (
          <span className="flex items-center px-4 text-[13px] font-semibold text-foreground" aria-live="polite">
            <span aria-hidden className="mr-2 size-2 rounded-full bg-brand" />
            {count} selected
          </span>
        ) : (
          <span className="text-[14px] font-semibold leading-[21px] text-foreground" aria-live="polite">
            {count} selected
          </span>
        )}
        {fields.map((field) => (
          <Fragment key={field}>
            <Divider />
            {renderField(field)}
          </Fragment>
        ))}
        <Divider />
        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirming(true)}
          className={cn(
            "py-1.5 text-[13px] font-medium transition-colors hover:bg-danger-tint disabled:opacity-50",
            FOCUS,
            DELETE[look],
          )}
        >
          Delete
        </button>
        <Divider />
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear selection"
          className={cn(
            "flex items-center justify-center transition-colors hover:bg-surface-sunken hover:text-foreground",
            FOCUS,
            CLOSE[look],
          )}
        >
          <MaterialSymbol name={ms.close_opsz24} size={16} />
        </button>
      </div>

      <Dialog open={confirming} onOpenChange={(open) => !busy && setConfirming(open)}>
        <DialogContent className="max-w-md">
          <DialogTitle>
            Delete {count} {noun}?
          </DialogTitle>
          <DialogDescription>
            {count === 1 ? "It disappears" : "They disappear"} from every board, backlog and
            report. Subtasks go with their parent; an epic&apos;s issues stay and lose the epic.
            Issues you can&apos;t delete are listed afterwards.
          </DialogDescription>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={async () => {
                await onDelete();
                setConfirming(false);
              }}
            >
              {busy ? "Deleting…" : `Delete ${count} ${noun}`}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Field({
  label,
  disabled,
  look,
  children,
}: {
  label: string;
  disabled: boolean;
  look: Look;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" disabled={disabled} className={FIELD[look]} aria-label={`Set ${label.toLowerCase()}`}>
          <span>{label}</span>
          <span className="text-muted-foreground">
            {look === "backlog" ? (
              <MaterialSymbol name={ms.expand_more} size={14} />
            ) : (
              <MaterialSymbol name={ms.arrow_drop_down_opsz24} size={16} />
            )}
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" side="top">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
