"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { BulkBar } from "@/shared/components/ui/bulk-bar";
import { Button } from "@/shared/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";
import type { BulkEditChanges } from "@/features/bulk-edit/validation/bulk-edit.schemas";

// The bulk action bar (23_bulk_edit.md §5).
const NONE = "__none__";

// Labels are "Set …", not "Status"/"Priority": the filter bar above already
// owns those names, and two controls sharing an accessible name on one page is
// ambiguous to a screen reader (and to a test — which is how it was noticed).

/**
 * Status, priority and assignee for the selection.
 *
 * Statuses and members are per project, so with one project selected the bar
 * offers that project's statuses and people; across projects, status is shown
 * disabled with the reason, and assignee is me or nobody, the two answers that
 * hold in every project (audit I-18). A sprint picker stays in the module
 * doc's Future Scope: it needs a control that can say "per project".
 */
export function BulkActionBar({
  count,
  currentUserId,
  statuses,
  members,
  applying,
  onApply,
  onClear,
}: {
  count: number;
  currentUserId: string;
  /**
   * The statuses on offer, or empty.
   *
   * Statuses are per-project now (30_workflow BR-1), so one id means nothing to
   * a selection spanning two projects. The workspace passes them only when a
   * single project is in scope; otherwise the control is hidden rather than
   * shown with options that would be refused per issue — the same reasoning
   * that already keeps assignee and sprint out of a cross-project selection.
   */
  statuses: WorkflowStatusDto[];
  /** The one selected project's members, or empty across projects. */
  members: { userId: string; name: string }[];
  applying: boolean;
  onApply: (changes: BulkEditChanges) => void;
  onClear: () => void;
}) {
  const [status, setStatus] = useState<string>(NONE);
  const [priority, setPriority] = useState<string>(NONE);
  const [assignee, setAssignee] = useState<string>(NONE);

  const changes: BulkEditChanges = {
    ...(status !== NONE ? { statusId: status } : {}),
    ...(priority !== NONE ? { priority: priority as BulkEditChanges["priority"] } : {}),
    ...(assignee !== NONE
      ? {
          assigneeId:
            assignee === "__unassigned__"
              ? null
              : assignee === "__me__"
                ? currentUserId
                : assignee,
        }
      : {}),
  };
  const hasChanges = Object.keys(changes).length > 0;

  function reset() {
    setStatus(NONE);
    setPriority(NONE);
    setAssignee(NONE);
  }

  return (
    <BulkBar
      count={count}
      onClear={onClear}
      busy={applying}
      trailing={
        <Button
          size="sm"
          disabled={!hasChanges}
          loading={applying}
          onClick={() => {
            onApply(changes);
            reset();
          }}
        >
          {!applying && <Check className="size-3.5" aria-hidden />}
          Apply to {count}
        </Button>
      }
    >
      <Field
        label="Set status"
        value={status}
        onChange={setStatus}
        disabledReason={
          statuses.length === 0
            ? "Each project has its own statuses. Select issues from one project to set a status."
            : undefined
        }
        options={[
          { value: NONE, label: "Status…" },
          ...statuses.map((s) => ({ value: s.id, label: s.name })),
        ]}
      />

      <Field
        label="Set priority"
        value={priority}
        onChange={setPriority}
        options={[
          { value: NONE, label: "Priority…" },
          { value: "HIGHEST", label: "Highest" },
          { value: "HIGH", label: "High" },
          { value: "MEDIUM", label: "Medium" },
          { value: "LOW", label: "Low" },
          { value: "LOWEST", label: "Lowest" },
        ]}
      />

      <Field
        label="Set assignee"
        value={assignee}
        onChange={setAssignee}
        options={[
          { value: NONE, label: "Assignee…" },
          { value: "__me__", label: "Assign to me" },
          { value: "__unassigned__", label: "Unassign" },
          ...members
            .filter((m) => m.userId !== currentUserId)
            .map((m) => ({ value: m.userId, label: m.name })),
        ]}
      />
    </BulkBar>
  );
}

function Field({
  label,
  value,
  onChange,
  options,
  disabledReason,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  /** Shown disabled, saying why, rather than hidden (I-18). */
  disabledReason?: string;
}) {
  const trigger = (
    <SelectTrigger
      aria-label={disabledReason ? `${label}: ${disabledReason}` : label}
      disabled={Boolean(disabledReason)}
      className="h-8 w-auto min-w-[8.5rem]"
    >
      <SelectValue />
    </SelectTrigger>
  );
  return (
    <Select value={value} onValueChange={onChange}>
      {/* A disabled button gets no pointer events, so the reason sits on a wrapper. */}
      {disabledReason ? <span title={disabledReason}>{trigger}</span> : trigger}
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
