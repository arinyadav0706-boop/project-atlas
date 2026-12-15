"use client";

import { Fragment, useState } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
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
// asks first (BR-15).

const FIELD =
  "flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50 data-[state=open]:bg-surface-sunken";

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
}) {
  const [confirming, setConfirming] = useState(false);
  const openSprints = options.sprints.filter((s) => s.status !== "COMPLETED");
  const noun = count === 1 ? "issue" : "issues";
  const renderField = (field: BulkField) => {
    switch (field) {
      case "status":
        return (
          <Field label="Status" disabled={busy}>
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
          <Field label="Assignee" disabled={busy}>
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
          <Field label="Priority" disabled={busy}>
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
          <Field label={sprintLabel} disabled={busy}>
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
        className="sticky bottom-6 z-30 mx-auto mt-4 flex h-12 w-fit items-center gap-3 whitespace-nowrap rounded-full border border-border bg-surface px-4 shadow-[0_8px_24px_rgba(16,24,40,0.12)]"
      >
        <span className="text-sm font-semibold text-foreground" aria-live="polite">
          {count} selected
        </span>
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
          className="rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-danger-ink transition-colors hover:bg-danger-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
        >
          Delete
        </button>
        <Divider />
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear selection"
          className="flex items-center justify-center rounded p-1 text-muted-foreground transition-colors hover:bg-surface-sunken hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <MaterialSymbol name="close:opsz=24" size={16} />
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
  children,
}: {
  label: string;
  disabled: boolean;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" disabled={disabled} className={FIELD} aria-label={`Set ${label.toLowerCase()}`}>
          <span>{label}</span>
          <span className="text-muted-foreground">
            <MaterialSymbol name="arrow_drop_down:opsz=24" size={16} />
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" side="top">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
