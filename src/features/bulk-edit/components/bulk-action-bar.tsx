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
 * The v1 control set: status, priority, and assignee limited to me/unassigned.
 *
 * A full assignee picker needs a people list scoped to the selection, and a
 * sprint picker needs the sprints of whichever projects are selected — both
 * are meaningless for a cross-project selection until there is a control that
 * can express "per project". The API supports all four fields today; the UI
 * offers the three that can be answered unambiguously. Tracked in the module
 * doc's Future Scope rather than shipped as a picker that is wrong half the
 * time.
 */
export function BulkActionBar({
  count,
  currentUserId,
  statuses,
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
      ? { assigneeId: assignee === "__unassigned__" ? null : currentUserId }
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
      {statuses.length > 0 && (
      <Field
        label="Set status"
        value={status}
        onChange={setStatus}
        options={[
          { value: NONE, label: "Status…" },
          ...statuses.map((s) => ({ value: s.id, label: s.name })),
        ]}
      />
      )}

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
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="h-8 w-auto min-w-[8.5rem]">
        <SelectValue />
      </SelectTrigger>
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
