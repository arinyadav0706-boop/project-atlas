"use client";

import Link from "next/link";
import { Suspense, lazy, useState } from "react";
import { useOpenedOnce } from "@/shared/hooks/use-opened-once";
import { toast } from "@/shared/lib/toast";
import { TimesheetGrid } from "@/features/timesheets/components/timesheet-grid";

// The dialogs load on first use, apart from the week (PERF-16, PERF-26). The
// /timesheets page bundles this view with My timesheet, so what it imports
// statically every person's week loads too.
const ReturnLinesDialog = lazy(() =>
  import("@/features/timesheets/components/return-lines-dialog").then((m) => ({ default: m.ReturnLinesDialog })),
);
const UnlockWeekDialog = lazy(() =>
  import("@/features/timesheets/components/unlock-week-dialog").then((m) => ({ default: m.UnlockWeekDialog })),
);
const ApprovalHistoryDialog = lazy(() =>
  import("@/features/timesheets/components/timesheet-dialogs").then((m) => ({ default: m.ApprovalHistoryDialog })),
);
import {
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
// admin can unlock a week a person locked (BR-34). Return lines is Stitch 29c.

const FOOT_BUTTON =
  "h-[38px] rounded-full border border-line bg-background px-[18px] text-[13px] font-medium text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

export function TimesheetReview({
  initialWeek,
  ownerName,
  back,
}: {
  initialWeek: TimesheetWeekDto;
  ownerName: string;
  /** The list this week was opened from (audit T-9); null when the viewer has none. */
  back: { label: string; href: string } | null;
}) {
  const [week, setWeek] = useState(initialWeek);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnMounted, setReturnMounted] = useState(false);
  // A fresh dialog (empty reasons) after each successful return.
  const [returnKey, setReturnKey] = useState(0);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const unlockMounted = useOpenedOnce(unlockOpen);
  const historyMounted = useOpenedOnce(historyOpen);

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
  const ids = week.rows.filter((r) => r.id).map((r) => r.id!);

  return (
    <div className="-my-1 flex flex-col gap-4">
      <PageHeader title={`${ownerName}’s timesheet`} week={week} breadcrumb={
          <>
            <Link href="/timesheets" className="rounded hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
              Timesheets
            </Link>
            {back && (
              <>
                {" / "}
                <Link href={back.href} className="rounded hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
                  {back.label}
                </Link>
              </>
            )}
            {" / "}
            <span aria-current="page">Review</span>
          </>
        }
      >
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
                onClick={() => {
                  setReturnMounted(true);
                  setReturnOpen(true);
                }}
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

      {returnMounted && (
        <Suspense fallback={null}>
          <ReturnLinesDialog
            key={returnKey}
            open={returnOpen}
            onOpenChange={setReturnOpen}
            ownerName={ownerName}
            rows={chosenRows}
            busy={busy}
            onReturn={async (rows, comment) => {
              const ok = await act(() => timesheetApi.returnLines(week.id!, rows, comment), "Returned for changes");
              if (ok) {
                setReturnOpen(false);
                setSelected(new Set());
                setReturnKey((k) => k + 1);
              }
            }}
          />
        </Suspense>
      )}

      {unlockMounted && (
        <Suspense fallback={null}>
          <UnlockWeekDialog
            open={unlockOpen}
            onOpenChange={setUnlockOpen}
            ownerName={ownerName}
            busy={busy}
            onUnlock={async (reason) => {
              if (await act(() => timesheetApi.unlock(week.id!, reason), "Week unlocked")) setUnlockOpen(false);
            }}
          />
        </Suspense>
      )}

      {historyMounted && (
        <Suspense fallback={null}>
          <ApprovalHistoryDialog key={historyOpen ? "open" : "closed"} timesheetId={historyOpen ? week.id : null} onOpenChange={setHistoryOpen} />
        </Suspense>
      )}
    </div>
  );
}
