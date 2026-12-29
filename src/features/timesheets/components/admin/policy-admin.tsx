"use client";

import Link from "next/link";
import { Suspense, lazy, useState } from "react";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import { RISE, stagger } from "@/shared/components/settings/settings-parts";
import { LIST_CARD } from "@/features/admin/components/admin-parts";
import { timesheetAdminApi } from "@/features/timesheets/api/timesheet-admin-api";
import { useIsClient } from "@/features/timesheets/hooks/use-is-client";
import { dateLabel, stampLabel } from "@/features/timesheets/lib/format";
import { WEEKDAYS, describe } from "@/features/timesheets/lib/policy-change";
import type {
  PolicyHistoryPageDto,
  PolicyHistoryState,
  PolicyRowDto,
  PolicyValuesDto,
  TimesheetPolicyViewDto,
} from "@/features/timesheets/types/timesheet-admin.types";
import { POLICY_HISTORY_PAGE_SIZE } from "@/features/timesheets/types/timesheet-admin.types";
import { SECONDARY_PILL, timeZoneLabel } from "@/features/timesheets/components/admin/timesheet-admin-parts";

// Admin → Timesheets → Policy (Stitch 30e/30g, 39 §5.3). The policy in force
// is read-only; one scheduled change starts at the next period (39 BR-19) and
// can be edited or cancelled until then.

const PolicyChangePanel = lazy(() =>
  import("./policy-change-panel").then((m) => ({ default: m.PolicyChangePanel })),
);

const ON = "bg-[#E9F7EC] text-[#1E7B34] dark:bg-success-tint dark:text-success-ink";
const OFF = "bg-[#F1F3F5] text-[#5F6672] dark:bg-muted dark:text-muted-foreground";

function Toggle({ on }: { on: boolean }) {
  return (
    <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", on ? ON : OFF)}>{on ? "On" : "Off"}</span>
  );
}

function valuesOf(p: PolicyRowDto): PolicyValuesDto {
  return {
    timezone: p.timezone,
    weekStartDay: p.weekStartDay,
    dueWeekday: p.dueWeekday,
    dueTime: p.dueTime,
    autoLockOnApproval: p.autoLockOnApproval,
    lockAfterDays: p.lockAfterDays,
    overtimeDailyMinutes: p.overtimeDailyMinutes,
    notesRequired: p.notesRequired,
    defaultBillable: p.defaultBillable,
    employeesMayOverrideBillable: p.employeesMayOverrideBillable,
    approverRelations: p.approverRelations,
    approvalMode: p.approvalMode,
  };
}

function Saved({ by, at }: { by: string | null; at: string }) {
  const mounted = useIsClient();
  return (
    <>
      Saved by {by ?? "System"}
      {mounted ? ` · ${stampLabel(at)}` : ""}
    </>
  );
}

export function PolicyAdmin({
  initial,
  history,
}: {
  initial: TimesheetPolicyViewDto;
  /** Given when the page opened on ?view=history (30g). */
  history: PolicyHistoryPageDto | null;
}) {
  const [view, setView] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  if (history) return <PolicyHistory initial={history} />;

  const { current, scheduled } = view;
  const working = view.workingMinutesPerDay;
  const d = (f: keyof PolicyValuesDto) => describe(f, current, working);

  async function cancel() {
    if (!scheduled) return;
    const values = valuesOf(scheduled);
    setBusy(true);
    try {
      setView(await timesheetAdminApi.cancelPolicy());
      toast.success("Scheduled change cancelled", {
        action: {
          label: "Undo",
          // An undo that fails says so, rather than leaving the change looking restored (T-24).
          onClick: () =>
            void timesheetAdminApi.schedulePolicy(values).then(
              (next) => {
                setView(next);
                toast.success("Scheduled change restored");
              },
              (e: unknown) => toast.error(e instanceof Error ? e.message : "Couldn't restore the scheduled change."),
            ),
        },
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't cancel it.");
    } finally {
      setBusy(false);
    }
  }

  const relations = current.approverRelations;
  const cards: { title: string; icon: MaterialSymbolName; tint: string; rows: React.ReactNode[] }[] = [
    {
      title: "Week and deadline",
      icon: ms.calendar_month_fill1,
      tint: "bg-[#EAF3FD] text-[#2F7EDA] dark:bg-accent-tint dark:text-primary-ink",
      rows: [
        <Row key="w" label="Week starts on" value={WEEKDAYS[current.weekStartDay]} />,
        <Row key="tz" label="Time zone" value={timeZoneLabel(current.timezone)} />,
        <Row key="d" label="Deadline" value={`${WEEKDAYS[current.dueWeekday]} ${current.dueTime}, for the week before`} />,
      ],
    },
    {
      title: "Locking",
      icon: ms.lock_fill1,
      tint: "bg-[#F3F0FF] text-[#7950F2] dark:bg-cat-violet-tint dark:text-cat-violet-ink",
      rows: [
        <Row key="a" label="Lock a week when it's approved" value={<Toggle on={current.autoLockOnApproval} />} />,
        <Row
          key="o"
          label="Lock weeks older than"
          value={
            current.lockAfterDays === null ? (
              <Toggle on={false} />
            ) : (
              <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums", ON)}>
                {current.lockAfterDays} days
              </span>
            )
          }
        />,
      ],
    },
    {
      title: "Hours and notes",
      icon: ms.schedule_fill1,
      tint: "bg-[#FFF4E6] text-[#F76707] dark:bg-cat-orange-tint dark:text-cat-orange-ink",
      rows: [
        <Row key="ot" label="Overtime above" value={d("overtimeDailyMinutes")} />,
        <Row
          key="n"
          label="Notes required"
          value={d("notesRequired")}
          note={current.notesRequired === "ALL" ? undefined : "Activities can still require notes"}
        />,
        <Row key="b" label="Default billable" value={d("defaultBillable")} />,
        <Row key="c" label="People may change billable" value={d("employeesMayOverrideBillable")} />,
      ],
    },
    {
      title: "Approvers",
      icon: ms.how_to_reg_fill1,
      tint: "bg-[#E9F7EC] text-[#40C057] dark:bg-success-tint dark:text-success-ink",
      rows: [
        <Row key="r" label="Reporting manager" value={<Toggle on={relations.includes("REPORTING")} />} note="Their team's manager" />,
        <Row key="f" label="Functional manager" value={<Toggle on={relations.includes("FUNCTIONAL")} />} />,
        <Row key="p" label="Project lead" value={<Toggle on={relations.includes("PROJECT")} />} />,
        <p key="m" className="pt-3 text-xs text-[#5F6672] dark:text-muted-foreground">
          {relations.length === 1
            ? "One approver, so no order to set."
            : current.approvalMode === "SEQUENTIAL"
              ? "They approve one after another, in this order."
              : "They approve at the same time; every one must approve."}
        </p>,
      ],
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm tabular-nums text-[#2E3440] dark:text-foreground-soft">
          In force since {dateLabel(current.effectiveFrom)}
        </span>
        <div className="flex items-center gap-4">
          <Link
            href="/admin/timesheets/policy?view=history"
            className="rounded text-[13px] font-medium text-[#1C6EC9] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink"
          >
            View history
          </Link>
          <button type="button" className={cn(SECONDARY_PILL, "h-[34px] font-medium text-[#0B0D12]")} onClick={() => setEditing(true)}>
            {scheduled ? "Edit scheduled change" : "Schedule a change"}
          </button>
        </div>
      </div>

      {scheduled && (
        <section
          aria-label="Scheduled change"
          className={cn(
            RISE,
            "flex flex-col gap-3.5 rounded-[14px] border border-[#CFE0F7] bg-[#EAF2FD] p-5 dark:border-primary/30 dark:bg-accent-tint",
          )}
        >
          <p className="flex items-center gap-2 text-sm text-[#2E3440] dark:text-foreground-soft">
            <MaterialSymbol name={ms.event_upcoming_fill1} size={18} className="text-[#2F7EDA] dark:text-primary-ink" />
            <span>
              <strong className="font-semibold text-[#0B0D12] dark:text-foreground">Scheduled change</strong> · takes
              effect{" "}
              <strong className="font-semibold tabular-nums text-[#0B0D12] dark:text-foreground">
                {dateLabel(scheduled.effectiveFrom)}
              </strong>
            </span>
          </p>
          <dl className="flex flex-col gap-2 text-sm">
            {scheduled.changes.length === 0 ? (
              <p className="text-[#5F6672] dark:text-muted-foreground">Same rules as today.</p>
            ) : (
              scheduled.changes.map((c) => (
                <div key={c.field} className="flex flex-wrap gap-3">
                  <dt className="min-w-[170px] text-[#2E3440] dark:text-foreground-soft">{c.label}</dt>
                  <dd className="flex flex-wrap gap-3">
                    <span className="text-[#5F6672] dark:text-muted-foreground">
                      {c.field === "timezone" ? timeZoneLabel(c.from) : c.from}
                    </span>
                    <span aria-label="becomes" className="text-[#5F6672] dark:text-muted-foreground">
                      →
                    </span>
                    <span className="font-semibold tabular-nums text-[#0B0D12] dark:text-foreground">
                      {c.field === "timezone" ? timeZoneLabel(c.to) : c.to}
                    </span>
                  </dd>
                </div>
              ))
            )}
          </dl>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
            <span className="text-xs tabular-nums text-[#5F6672] dark:text-muted-foreground">
              <Saved by={scheduled.savedBy} at={scheduled.savedAt} />
            </span>
            <span className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="h-[30px] rounded-full border border-[#CFE0F7] bg-surface px-3.5 text-xs font-medium text-[#0B0D12] hover:bg-[#F8F9FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-border dark:text-foreground dark:hover:bg-muted"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={cancel}
                disabled={busy}
                className="rounded px-1.5 py-1 text-xs font-medium text-[#C0392B] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60 dark:text-danger-text"
              >
                Cancel change
              </button>
            </span>
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {cards.map((c, i) => (
          <section
            key={c.title}
            aria-label={c.title}
            style={stagger(i, 60)}
            className={cn(
              RISE,
              "flex flex-col gap-4 rounded-[14px] border border-[#E8EAED] bg-surface p-5 shadow-[0_1px_2px_rgba(11,13,18,0.02)] dark:border-border",
            )}
          >
            <div className="flex items-center gap-3">
              <span className={cn("flex size-10 items-center justify-center rounded-xl", c.tint)}>
                <MaterialSymbol name={c.icon} size={20} />
              </span>
              <h3 className="text-base font-semibold text-[#0B0D12] dark:text-foreground">{c.title}</h3>
            </div>
            <div className="flex flex-col">{c.rows}</div>
          </section>
        ))}
      </div>

      <Suspense fallback={null}>
        {editing && (
          <PolicyChangePanel
            view={view}
            onClose={() => setEditing(false)}
            onSaved={(next) => {
              setView(next);
              setEditing(false);
            }}
          />
        )}
      </Suspense>
    </div>
  );
}

function Row({ label, value, note }: { label: string; value: React.ReactNode; note?: string }) {
  return (
    <div className="flex flex-col gap-1 border-b border-[#F1F3F5] py-3 first:pt-0 last:border-b-0 last:pb-0 dark:border-border">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-[#5F6672] dark:text-muted-foreground">{label}</span>
        <span className="text-right text-sm font-medium tabular-nums text-[#0B0D12] dark:text-foreground">{value}</span>
      </div>
      {note && <span className="text-xs text-[#5F6672] dark:text-muted-foreground">{note}</span>}
    </div>
  );
}

const STATE: Record<PolicyHistoryState, { label: string; tone: string }> = {
  SCHEDULED: { label: "Scheduled", tone: "bg-[#EAF2FD] text-[#1C64C8] dark:bg-accent-tint dark:text-primary-ink" },
  IN_FORCE: { label: "In force", tone: ON },
  ENDED: { label: "Ended", tone: OFF },
  CANCELLED: { label: "Cancelled", tone: OFF },
};

// 30g: every policy row, newest first, keyset pages of 25.
function PolicyHistory({ initial }: { initial: PolicyHistoryPageDto }) {
  const [page, setPage] = useState(initial);
  const [pageNo, setPageNo] = useState(1);
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined, initial.nextCursor ?? undefined]);
  const mounted = useIsClient();

  async function go(n: number) {
    try {
      let at = Math.min(n, cursors.length) - 1;
      const seen = [...cursors];
      let result = await timesheetAdminApi.policyHistory(seen[at]);
      while (at + 1 < n && result.nextCursor) {
        seen[at + 1] = result.nextCursor;
        at += 1;
        result = await timesheetAdminApi.policyHistory(result.nextCursor);
      }
      if (result.nextCursor) seen[at + 1] = result.nextCursor;
      setCursors(seen);
      setPage(result);
      setPageNo(at + 1);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't load the history.");
    }
  }

  const from = page.total === 0 ? 0 : (pageNo - 1) * POLICY_HISTORY_PAGE_SIZE + 1;
  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/admin/timesheets/policy"
        className="w-fit rounded text-sm font-medium text-[#1C6EC9] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink"
      >
        ← Back to policy
      </Link>
      <h3 className="text-base font-semibold text-[#0B0D12] dark:text-foreground">Policy history</h3>
      <div className={LIST_CARD}>
        <table className="w-full border-collapse text-left tabular-nums">
          <thead>
            <tr className="h-10 border-b border-[#E8EAED] bg-[#F8F9FA] text-xs font-semibold uppercase tracking-[0.04em] text-[#5F6672] dark:border-border dark:bg-surface-sunken dark:text-muted-foreground">
              <th scope="col" className="px-4 font-semibold">Effective from</th>
              <th scope="col" className="px-4 font-semibold">State</th>
              <th scope="col" className="px-4 font-semibold">Saved</th>
              <th scope="col" className="px-4 font-semibold">Changes</th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((r) => (
              <tr key={r.id} className="h-16 border-b border-[#E8EAED] last:border-b-0 dark:border-border">
                <td className="px-4 py-3 text-sm text-[#0B0D12] dark:text-foreground">{dateLabel(r.effectiveFrom)}</td>
                <td className="px-4 py-3">
                  <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold", STATE[r.state].tone)}>
                    {STATE[r.state].label}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className="block text-sm text-[#0B0D12] dark:text-foreground">{r.savedBy ?? "System"}</span>
                  <span className="block text-xs text-[#5F6672] dark:text-muted-foreground">
                    {mounted ? stampLabel(r.savedAt) : " "}
                  </span>
                </td>
                <td className="px-4 py-3 text-[13px] text-[#2E3440] dark:text-foreground-soft">
                  {r.changes.length === 0
                    ? "Created with the defaults"
                    : r.changes.map((c) => (
                        <span key={c.field} className="block">
                          {c.label}: {c.from} → {c.to}
                        </span>
                      ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <PillPagination
          label="Policy history pages"
          noun="Rows"
          page={pageNo}
          pages={Math.max(1, Math.ceil(page.total / POLICY_HISTORY_PAGE_SIZE))}
          from={from}
          to={from === 0 ? 0 : from + page.items.length - 1}
          total={page.total}
          pageSize={POLICY_HISTORY_PAGE_SIZE}
          onPage={(n) => void go(n)}
          onPageSize={() => undefined}
          // One fixed size: a picker with a single choice does nothing (T-23).
          sizes={[]}
          caret="glyph"
          className="border-t border-[#E8EAED] dark:border-border"
        />
      </div>
    </div>
  );
}
