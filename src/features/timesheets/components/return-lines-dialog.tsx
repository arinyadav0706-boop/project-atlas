"use client";

import { useState } from "react";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";
import { clockLabel, dayHeading, hoursLabel } from "@/features/timesheets/lib/format";
import type { TimesheetRowDto } from "@/features/timesheets/types/timesheet.types";

// Stitch 29c: return lines over the approver's view (21h), one required reason
// per line (≤ 500) and an optional comment (≤ 1000) — the fields the API takes
// (37 BR-26, 38 BR-12). Stitch's #E5484D under white is 3.91:1; the button
// sits at #D83B43. Loaded on first open (PERF-16).

const FIELD =
  "w-full resize-none rounded-[10px] border border-[#D0D5DD] bg-surface px-2.5 py-2 text-[13px] leading-[1.4] text-[#0B0D12] outline-none focus-visible:border-[#2F7EDA] focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border-strong dark:text-foreground";
const LABEL = "text-xs font-semibold text-[#0B0D12] dark:text-foreground";
const COUNT = "text-right text-[11px] tabular-nums text-[#5F6672] dark:text-muted-foreground";

function firstName(name: string): string {
  return name.split(/\s+/)[0] ?? name;
}

export function ReturnLinesDialog({
  open,
  onOpenChange,
  ownerName,
  rows,
  busy,
  onReturn,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ownerName: string;
  rows: TimesheetRowDto[];
  busy: boolean;
  onReturn: (rows: { rowId: string; reason: string }[], comment: string | undefined) => void;
}) {
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [comment, setComment] = useState("");
  const n = rows.length;
  const lines = `${n} line${n === 1 ? "" : "s"}`;
  const complete = n > 0 && rows.every((r) => (reasons[r.id!] ?? "").trim().length > 0);
  const who = firstName(ownerName);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeButton={false}
        overlayClassName="bg-[rgba(15,23,42,0.24)]"
        className="flex w-[520px] max-w-[calc(100vw-2rem)] flex-col gap-4 rounded-2xl border-0 bg-popover p-6 shadow-[0_12px_40px_rgba(15,23,42,0.16)]"
      >
        <div className="flex flex-col gap-1.5">
          <DialogTitle className="text-lg font-bold leading-[1.3] text-[#0B0D12] dark:text-foreground">
            Return {lines} to {ownerName}
          </DialogTitle>
          <DialogDescription className="mt-0 text-sm leading-[1.45] text-[#5F6672] dark:text-muted-foreground">
            Say what needs to change. {who} can change only the returned lines, then resubmits.
          </DialogDescription>
        </div>
        <div className="flex max-h-[50vh] flex-col gap-3 overflow-y-auto">
          {rows.map((r) => {
            const days = r.cells.filter((c) => c.minutes > 0);
            const reason = reasons[r.id!] ?? "";
            return (
              <div key={r.id} className="flex flex-col gap-2.5 rounded-xl border border-[#E8EAED] p-3 dark:border-border">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn(
                          "flex size-6 shrink-0 items-center justify-center rounded-md",
                          r.kind === "ISSUE"
                            ? "bg-[#EAF3FD] text-[#2F7EDA] dark:bg-accent-tint dark:text-primary-ink"
                            : "bg-warning-tint text-[#EF6200] dark:text-[#FF9F5A]",
                        )}
                      >
                        <MaterialSymbol name={r.kind === "ISSUE" ? ms.check_box_fill1 : ms.work_outline_fill1} size={14} />
                      </span>
                      {r.issue && <span className="shrink-0 font-mono text-xs text-[#5F6672] dark:text-muted-foreground">{r.issue.key}</span>}
                      <span className="truncate text-[13px] font-medium text-[#0B0D12] dark:text-foreground">
                        {r.issue?.title ?? r.activity?.name ?? "Activity"}
                      </span>
                    </div>
                    <span className="shrink-0 text-[13px] font-semibold tabular-nums text-[#0B0D12] dark:text-foreground">
                      {hoursLabel(r.totalMinutes)}
                    </span>
                  </div>
                  {days.length > 0 && (
                    <div className="pl-8 text-xs tabular-nums text-[#5F6672] dark:text-muted-foreground">
                      {days.map((c) => `${dayHeading(c.date).weekday} ${clockLabel(c.minutes)}`).join(" · ")}
                    </div>
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`reason-${r.id}`} className={LABEL}>
                    Reason (required)
                  </label>
                  <textarea
                    id={`reason-${r.id}`}
                    rows={2}
                    maxLength={500}
                    className={FIELD}
                    value={reason}
                    onChange={(e) => setReasons((x) => ({ ...x, [r.id!]: e.target.value }))}
                  />
                  <div className={COUNT}>{reason.length} / 500</div>
                </div>
              </div>
            );
          })}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="return-comment" className={LABEL}>
              Comment for {who} (optional)
            </label>
            <textarea
              id="return-comment"
              rows={2}
              maxLength={1000}
              className={FIELD}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
            <div className={COUNT}>{comment.length} / 1000</div>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2.5 pt-1">
          <DialogClose className="h-9 rounded-full border border-[#D0D5DD] bg-surface px-4 text-[13px] font-medium text-[#0B0D12] transition-colors hover:bg-[#F8F9FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-border-strong dark:text-foreground dark:hover:bg-muted">
            Cancel
          </DialogClose>
          <button
            type="button"
            disabled={busy || !complete}
            onClick={() =>
              onReturn(
                rows.map((r) => ({ rowId: r.id!, reason: reasons[r.id!]!.trim() })),
                comment.trim() || undefined,
              )
            }
            className="h-9 rounded-full bg-[#D83B43] px-[18px] text-[13px] font-semibold text-white transition-colors hover:bg-[#C2333B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Return {lines}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
