"use client";

import { Button } from "@/shared/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { hoursText } from "@/features/home/lib/home-display";
import type { TimesheetApprovalQueueItemDto } from "@/features/timesheets/types/timesheet.types";

// The approvals panel's "Approve all" confirmation (BR-25). Loaded apart from
// Home by `ApprovalsCard` (PERF-26).
export function ApproveAllDialog({
  items,
  open,
  busy,
  onOpenChange,
  onApprove,
}: {
  items: TimesheetApprovalQueueItemDto[];
  open: boolean;
  busy: string | null;
  onOpenChange: (open: boolean) => void;
  onApprove: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => busy === null && onOpenChange(next)}>
      <DialogContent className="rounded-2xl p-6">
        <DialogTitle>Approve {items.length} timesheets?</DialogTitle>
        <DialogDescription>
          Each one is approved as it was when this page loaded. Any that changed since are left for you to review.
        </DialogDescription>
        <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto text-[13px] text-foreground-soft">
          {items.map((i) => (
            <li key={i.timesheetId} className="flex justify-between gap-3">
              <span className="truncate">
                {i.owner.name} · {i.periodLabel}
              </span>
              <span className="tabular-nums">{hoursText(i.visibleMinutes)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" disabled={busy !== null} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={busy === "all"} onClick={onApprove}>
            Approve {items.length}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
