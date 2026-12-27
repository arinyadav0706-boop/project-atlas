"use client";

import { useState } from "react";
import { cn } from "@/shared/lib/utils";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { DIALOG, PRIMARY } from "@/features/timesheets/components/timesheet-parts";

// Stitch 21i: an org admin unlocks a week a person locked (BR-34). Loaded
// apart from the week by `TimesheetReview` (PERF-26).

const FOOT_BUTTON =
  "h-[38px] rounded-full border border-line bg-background px-[18px] text-[13px] font-medium text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";
const FIELD =
  "w-full resize-none rounded-[14px] border border-border-strong bg-background p-3 text-[13px] text-[#16181D] outline-none focus-visible:ring-2 focus-visible:ring-brand dark:text-foreground";
const FIELD_LABEL = "text-[12px] font-semibold text-[#16181D] dark:text-foreground";

export function UnlockWeekDialog({
  open,
  onOpenChange,
  ownerName,
  busy,
  onUnlock,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ownerName: string;
  busy: boolean;
  onUnlock: (reason: string) => Promise<void>;
}) {
  const [unlockReason, setUnlockReason] = useState("");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeButton={false} overlayClassName="bg-[rgba(15,23,42,0.24)]" className={cn(DIALOG, "w-[480px]")}>
        <div className="flex items-center gap-3.5">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#FDF3E3] text-[#9A5B0B] dark:bg-[#3A2A10] dark:text-[#F5C26B]">
            <svg aria-hidden fill="none" height="20" width="20" viewBox="0 0 24 24" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2">
              <rect height="11" rx="2" ry="2" width="18" x="3" y="11" />
              <path d="M7 11V7a5 5 0 0 1 9.9-1" />
            </svg>
          </div>
          <DialogTitle className="text-[18px] font-bold text-[#16181D] dark:text-foreground">Unlock this week?</DialogTitle>
        </div>
        <DialogDescription className="mt-0 text-[14px] leading-normal text-quiet">
          {ownerName} will be told, with your reason. If they change anything, the week goes back for approval.
        </DialogDescription>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="unlock-reason" className={FIELD_LABEL}>
            Reason (required)
          </label>
          <textarea
            id="unlock-reason"
            rows={3}
            className={FIELD}
            maxLength={500}
            value={unlockReason}
            onChange={(e) => setUnlockReason(e.target.value)}
          />
        </div>
        <div className="flex items-center justify-end gap-2 pt-1">
          <DialogClose className={FOOT_BUTTON}>Cancel</DialogClose>
          <button
            type="button"
            className={PRIMARY}
            disabled={busy || !unlockReason.trim()}
            onClick={() => void onUnlock(unlockReason.trim())}
          >
            Unlock
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
