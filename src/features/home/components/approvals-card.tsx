"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "@/shared/lib/toast";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { Button } from "@/shared/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { timesheetApi } from "@/features/timesheets/api/timesheet-api";
import { CountPill, HomePanel } from "@/features/home/components/home-panel";
import { hoursText } from "@/features/home/lib/home-display";
import type { ApprovalOutcome, TimesheetApprovalQueueDto, TimesheetApprovalQueueItemDto } from "@/features/timesheets/types/timesheet.types";

// Timesheet approvals (BR-25). Every approve goes through the bulk endpoint
// with the round the row showed, so a week resubmitted meanwhile is never
// approved unseen: it comes back CONFLICT and the panel reloads.

const SHOWN = 5;

function summarise(results: { outcome: ApprovalOutcome }[]): string {
  const done = results.filter((r) => r.outcome === "APPROVED" || r.outcome === "SLOT_APPROVED").length;
  const skipped = results.length - done;
  const approved = `Approved ${done} ${done === 1 ? "timesheet" : "timesheets"}`;
  return skipped === 0 ? approved : `${approved}; ${skipped} changed or went away and ${skipped === 1 ? "was" : "were"} left as they are`;
}

export function ApprovalsCard({ queue }: { queue: TimesheetApprovalQueueDto }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const shown = queue.items.slice(0, SHOWN);

  async function approve(items: TimesheetApprovalQueueItemDto[], key: string) {
    setBusy(key);
    try {
      const { results } = await timesheetApi.approveMany(items.map((i) => ({ timesheetId: i.timesheetId, round: i.round })));
      const failed = results.some((r) => r.outcome === "CONFLICT" || r.outcome === "NOT_FOUND");
      if (items.length === 1 && failed) toast.warning(`${items[0]!.owner.name}'s week changed since this loaded. Have another look.`);
      else if (failed) toast.warning(summarise(results));
      else toast.success(items.length === 1 ? `Approved ${items[0]!.owner.name}'s ${items[0]!.periodLabel}` : summarise(results));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
      setConfirming(false);
      router.refresh();
    }
  }

  return (
    <HomePanel
      id="home-approvals"
      hide="approvals"
      title="Timesheet approvals"
      count={<CountPill tone="accent">{queue.total} pending</CountPill>}
      link={{ href: "/timesheets/approvals", label: "View all →" }}
      className="h-full"
      footer={
        <>
          {/* H-15: the whole queue, with each week's detail, not only the
              first person's timesheet. */}
          <Link
            href="/timesheets/approvals"
            className="rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            Review details
          </Link>
          {queue.items.length > 1 && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => setConfirming(true)}
              className="rounded-sm font-semibold text-accent hover:underline disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Approve all ({queue.items.length})
            </button>
          )}
        </>
      }
    >
      <ul className="my-3 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
        {shown.map((item) => (
          <li key={item.timesheetId} className="flex items-center justify-between gap-2">
            <Link
              href={`/timesheets?timesheet=${item.timesheetId}`}
              className="flex min-w-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <UserAvatar name={item.owner.name} src={item.owner.avatarUrl} className="size-8 shrink-0 text-[11px]" />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-[13px] font-semibold text-foreground hover:underline">{item.owner.name}</span>
                <span className="truncate text-[11.5px] text-muted-foreground">
                  {item.periodLabel} · <b className="font-medium text-foreground tabular-nums">{hoursText(item.visibleMinutes)}</b>
                </span>
              </span>
            </Link>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void approve([item], item.timesheetId)}
              aria-label={`Approve ${item.owner.name}'s ${item.periodLabel}`}
              className="h-7 shrink-0 rounded-full border border-cat-blue-ink px-3 text-[12px] font-semibold text-cat-blue-ink transition-colors hover:bg-cat-blue-tint disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {busy === item.timesheetId ? "Approving…" : "Approve"}
            </button>
          </li>
        ))}
      </ul>

      <Dialog open={confirming} onOpenChange={(open) => busy === null && setConfirming(open)}>
        <DialogContent className="rounded-2xl p-6">
          <DialogTitle>Approve {queue.items.length} timesheets?</DialogTitle>
          <DialogDescription>
            Each one is approved as it was when this page loaded. Any that changed since are left for you to review.
          </DialogDescription>
          <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto text-[13px] text-foreground-soft">
            {queue.items.map((i) => (
              <li key={i.timesheetId} className="flex justify-between gap-3">
                <span className="truncate">
                  {i.owner.name} · {i.periodLabel}
                </span>
                <span className="tabular-nums">{hoursText(i.visibleMinutes)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" disabled={busy !== null} onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button loading={busy === "all"} onClick={() => void approve(queue.items, "all")}>
              Approve {queue.items.length}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </HomePanel>
  );
}
