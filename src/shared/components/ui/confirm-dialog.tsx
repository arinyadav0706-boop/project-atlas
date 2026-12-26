"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { cn } from "@/shared/lib/utils";

// One confirmation for an action that is hard to take back (audit S-2, S-14,
// S-18): it names what happens, and the button names the action. Styled as
// Stitch 22's "Remove member?" dialog, which these replace a bare click with.

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  busyLabel,
  tone = "danger",
  onConfirm,
  onOpenChange,
}: {
  open: boolean;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  /** Shown on the button while the action runs, e.g. "Deleting…". */
  busyLabel?: string;
  tone?: "danger" | "primary";
  /** Resolves true when done (the dialog closes); false keeps it open. */
  onConfirm: () => Promise<boolean>;
  onOpenChange: (open: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      if (await onConfirm()) onOpenChange(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent
        closeButton={false}
        overlayClassName="bg-[rgba(16,24,40,0.24)]"
        className="max-w-[480px] rounded-[28px] border-0 bg-surface p-6 shadow-[0_24px_48px_rgba(16,24,40,0.16)]"
      >
        <DialogTitle className="mb-2 text-lg font-semibold tracking-normal text-[#0B0D12] dark:text-foreground">{title}</DialogTitle>
        <DialogDescription className="mb-6 mt-0 text-[13px] leading-[1.55] text-[#5F6672] dark:text-muted-foreground">
          {description}
        </DialogDescription>
        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={busy}
            className="h-9 rounded-full px-4 text-[13px] font-medium text-[#2E3440] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-foreground-soft dark:hover:bg-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void confirm()}
            disabled={busy}
            className={cn(
              "h-9 rounded-full px-[18px] text-[13px] font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:opacity-60",
              tone === "danger" ? "bg-[#C55051] hover:bg-[#B4413F]" : "bg-[#1F63B8] hover:bg-[#1A56A0]",
            )}
          >
            {busy && busyLabel ? busyLabel : confirmLabel}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
