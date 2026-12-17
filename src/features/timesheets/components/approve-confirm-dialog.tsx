"use client";

import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { cn } from "@/shared/lib/utils";
import { PRIMARY } from "@/features/timesheets/components/timesheet-parts";
import { OutlineChip } from "@/features/timesheets/components/approvals-parts";
import { hoursLabel, weekEndOf, weekRangeLabel } from "@/features/timesheets/lib/format";
import type { TimesheetApprovalQueueItemDto } from "@/features/timesheets/types/timesheet.types";

// Stitch 29b: "Approve 2 timesheets?" naming each person and week (38 BR-11).
// Loaded on first open (PERF-16).

export function ApproveConfirmDialog({
  open,
  onOpenChange,
  items,
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: TimesheetApprovalQueueItemDto[];
  busy: boolean;
  onConfirm: () => void;
}) {
  const n = items.length;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeButton={false}
        overlayClassName="bg-[rgba(15,23,42,0.24)]"
        className="flex w-[480px] max-w-[calc(100vw-2rem)] flex-col gap-4 rounded-2xl border-0 bg-popover p-6 shadow-[0_12px_40px_rgba(15,23,42,0.16)]"
      >
        <DialogTitle className="text-lg font-bold leading-[1.3] text-[#0B0D12] dark:text-foreground">
          Approve {n} timesheet{n === 1 ? "" : "s"}?
        </DialogTitle>
        <ul className="flex max-h-72 flex-col gap-3 overflow-y-auto">
          {items.map((item) => (
            <li
              key={item.timesheetId}
              className="flex items-center justify-between gap-3 rounded-xl border border-[#E8EAED] px-3 py-2.5 dark:border-border"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <UserAvatar name={item.owner.name} src={item.owner.avatarUrl} className="size-7 text-[11px] font-semibold" />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-sm font-semibold text-[#0B0D12] dark:text-foreground">{item.owner.name}</span>
                  <span className="text-[13px] tabular-nums text-[#5F6672] dark:text-muted-foreground">
                    {weekRangeLabel(item.periodStart, weekEndOf(item.periodStart)).replace(/ \d{4}$/, "")} · {hoursLabel(item.visibleMinutes)}
                  </span>
                </div>
              </div>
              {item.submittedLate && <OutlineChip tone="coral">Late</OutlineChip>}
            </li>
          ))}
        </ul>
        <DialogDescription className="mt-0 text-sm leading-normal text-[#5F6672] dark:text-muted-foreground">
          Each week is approved on its own. If one changed since you loaded this page, it&apos;s skipped and stays in your list.
        </DialogDescription>
        <div className="mt-1 flex items-center justify-end gap-2.5">
          <DialogClose className="h-9 rounded-full border border-[#E8EAED] bg-surface px-4 text-[13px] font-semibold text-[#0B0D12] transition-colors hover:bg-[#F8F9FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-border dark:text-foreground dark:hover:bg-muted">
            Cancel
          </DialogClose>
          <button type="button" disabled={busy} onClick={onConfirm} className={cn(PRIMARY, "h-9 px-[18px] tabular-nums")}>
            Approve {n}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
