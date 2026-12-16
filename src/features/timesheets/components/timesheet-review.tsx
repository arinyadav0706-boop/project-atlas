"use client";

import { useState } from "react";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { TimesheetGrid } from "@/features/timesheets/components/timesheet-grid";
import { ApprovalHistoryDialog } from "@/features/timesheets/components/timesheet-dialogs";
import {
  DIALOG,
  DIALOG_TITLE,
  OUTLINE,
  PageHeader,
  PRIMARY,
  ReviewInfo,
  SummaryTiles,
} from "@/features/timesheets/components/timesheet-parts";
import { timesheetApi } from "@/features/timesheets/api/timesheet-api";
import { periodLabel } from "@/features/timesheets/lib/format";
import type { TimesheetWeekDto } from "@/features/timesheets/types/timesheet.types";

// Someone else's week, opened from a TIMESHEET_* notification, ported from
// Stitch 21h (approver) and 21i (org admin unlocking). Read-only; an approver
// whose turn it is can approve or return lines (BR-26, BR-30a), and an org
// admin can unlock a week a person locked (BR-34). The approvals inbox is TS-9.

const FOOT_BUTTON =
  "h-[38px] rounded-full border border-line bg-background px-[18px] text-[13px] font-medium text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";
const FIELD =
  "w-full resize-none rounded-[14px] border border-border-strong bg-background p-3 text-[13px] text-[#16181D] outline-none focus-visible:ring-2 focus-visible:ring-brand dark:text-foreground";
const FIELD_LABEL = "text-[12px] font-semibold text-[#16181D] dark:text-foreground";

export function TimesheetReview({ initialWeek, ownerName }: { initialWeek: TimesheetWeekDto; ownerName: string }) {
  const [week, setWeek] = useState(initialWeek);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [returnOpen, setReturnOpen] = useState(false);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [unlockReason, setUnlockReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function act(action: () => Promise<TimesheetWeekDto>, done: string) {
    setBusy(true);
    try {
      setWeek(await action());
      toast.success(done);
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const chosenRows = week.rows.filter((r) => r.id && selected.has(r.id));
  const reasonsComplete = chosenRows.every((r) => (reasons[r.id!] ?? "").trim().length > 0);
  const ids = week.rows.filter((r) => r.id).map((r) => r.id!);

  return (
    <div className="-my-1 flex flex-col gap-4">
      <PageHeader title={`${ownerName}’s timesheet`} week={week} breadcrumb="Timesheets / Review">
        <span className="inline-flex h-9 items-center rounded-full border border-line bg-surface-sunken px-3.5 text-[13px] font-medium tabular-nums text-foreground-soft">
          {periodLabel(week.periodStart, week.periodEnd)}
        </span>
      </PageHeader>
      <ReviewInfo week={week} />
      <SummaryTiles week={week} />
      <div className="overflow-x-auto rounded-[14px] border border-line bg-background shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <TimesheetGrid
          rows={week.rows}
          days={week.days}
          canEdit={false}
          canOverrideBillable={false}
          highlightRowId={null}
          selectable={week.permissions.canDecide}
          selected={selected}
          onToggleSelected={(id) =>
            setSelected((s) => {
              const next = new Set(s);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              return next;
            })
          }
          onToggleAll={() => setSelected((s) => (ids.every((id) => s.has(id)) ? new Set() : new Set(ids)))}
        />
      </div>
      <div className="flex w-full flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2">
          {week.id && (
            <button type="button" className={OUTLINE} onClick={() => setHistoryOpen(true)}>
              View approval history
            </button>
          )}
        </div>
        <div className="flex items-center gap-2.5">
          {week.permissions.canUnlock && (
            <button type="button" className={FOOT_BUTTON} onClick={() => setUnlockOpen(true)}>
              Unlock week
            </button>
          )}
          {week.permissions.canDecide && (
            <>
              <button
                type="button"
                disabled={selected.size === 0}
                onClick={() => setReturnOpen(true)}
                className="h-[38px] rounded-full border border-danger bg-background px-[18px] text-[13px] font-semibold text-danger-text transition-colors hover:bg-danger-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-not-allowed disabled:opacity-50 dark:text-[#F4A3A1]"
              >
                Return {selected.size > 0 ? `${selected.size} line${selected.size === 1 ? "" : "s"}` : "lines"}
              </button>
              <button type="button" className={PRIMARY} disabled={busy} onClick={() => void act(() => timesheetApi.approve(week.id!), "Approved")}>
                Approve
              </button>
            </>
          )}
        </div>
      </div>

      {/* Not drawn in Stitch: the reasons for returning lines, in 21i's dialog. */}
      <Dialog open={returnOpen} onOpenChange={setReturnOpen}>
        <DialogContent closeButton={false} overlayClassName="bg-[rgba(15,23,42,0.24)]" className={cn(DIALOG, "w-[520px]")}>
          <DialogTitle className={cn(DIALOG_TITLE, "font-bold text-[#16181D] dark:text-foreground")}>Return lines</DialogTitle>
          <DialogDescription className="mt-0 text-[14px] leading-normal text-quiet">
            Say what needs to change on each line. {ownerName} can edit only these.
          </DialogDescription>
          <div className="flex max-h-80 flex-col gap-3 overflow-y-auto">
            {chosenRows.map((r) => (
              <div key={r.id} className="flex flex-col gap-1.5">
                <label htmlFor={`reason-${r.id}`} className={FIELD_LABEL}>
                  {r.issue ? `${r.issue.key} ${r.issue.title}` : r.activity?.name}
                </label>
                <textarea
                  id={`reason-${r.id}`}
                  rows={2}
                  className={FIELD}
                  maxLength={500}
                  value={reasons[r.id!] ?? ""}
                  onChange={(e) => setReasons((x) => ({ ...x, [r.id!]: e.target.value }))}
                />
              </div>
            ))}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="return-comment" className={FIELD_LABEL}>
                Overall comment (optional)
              </label>
              <textarea id="return-comment" rows={2} className={FIELD} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <DialogClose className={FOOT_BUTTON}>Cancel</DialogClose>
            <button
              type="button"
              className={PRIMARY}
              disabled={busy || !reasonsComplete}
              onClick={async () => {
                const ok = await act(
                  () =>
                    timesheetApi.returnLines(
                      week.id!,
                      chosenRows.map((r) => ({ rowId: r.id!, reason: reasons[r.id!]!.trim() })),
                      comment.trim() || undefined,
                    ),
                  "Returned for changes",
                );
                if (ok) {
                  setReturnOpen(false);
                  setSelected(new Set());
                }
              }}
            >
              Return
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Stitch 21i */}
      <Dialog open={unlockOpen} onOpenChange={setUnlockOpen}>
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
              onClick={async () => {
                if (await act(() => timesheetApi.unlock(week.id!, unlockReason.trim()), "Week unlocked")) setUnlockOpen(false);
              }}
            >
              Unlock
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <ApprovalHistoryDialog key={historyOpen ? "open" : "closed"} timesheetId={historyOpen ? week.id : null} onOpenChange={setHistoryOpen} />
    </div>
  );
}
