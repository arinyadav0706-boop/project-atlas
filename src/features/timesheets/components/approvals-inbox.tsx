"use client";

import { Suspense, lazy, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { reviewHref } from "@/features/timesheets/lib/review-href";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import { FilterPill } from "@/features/admin/components/admin-parts";
import { timesheetApi } from "@/features/timesheets/api/timesheet-api";
import { PRIMARY } from "@/features/timesheets/components/timesheet-parts";
import {
  CARD,
  Chip,
  EmptyBlock,
  HEAD,
  KpiTile,
  LoggedOverExpected,
  OutlineChip,
  PILL,
  StatusChip,
  TickBox,
} from "@/features/timesheets/components/approvals-parts";
import { useCursorPages } from "@/features/timesheets/hooks/use-cursor-pages";
import { useIsClient } from "@/features/timesheets/hooks/use-is-client";
import { hoursLabel, stampLabel, weekEndOf, weekRangeLabel, weekShortLabel } from "@/features/timesheets/lib/format";
import type {
  TimesheetApprovalQueueDto,
  TimesheetApprovalQueueItemDto,
} from "@/features/timesheets/types/timesheet.types";

// The approvals inbox, Stitch 29 (Waiting), 29b (confirm), 29e (empty) and 29f
// (Decided); 38_timesheet_approvals BR-9–BR-13. Bulk approve only — returning
// lines needs a reason each, so it happens in the week (21h, 29c). The view
// and filters live in the URL; "Load more" and the Decided pages are local.

const ApproveConfirmDialog = lazy(() =>
  import("@/features/timesheets/components/approve-confirm-dialog").then((m) => ({ default: m.ApproveConfirmDialog })),
);

export interface InboxFilters {
  view: "waiting" | "decided";
  week: string;
  person: string;
  /** Waiting only: the Late or Resubmitted tile in force. */
  flag: "" | "late" | "resubmitted";
}

const RELATION = { REPORTING: "Reporting manager", FUNCTIONAL: "Functional manager", PROJECT: "Project lead" } as const;

function myPart(item: TimesheetApprovalQueueItemDto): string {
  return item.slots
    .map((s) =>
      s.standIn
        ? "Stand-in for an admin"
        : s.relation === "PROJECT" && s.project
          ? `${RELATION.PROJECT} · ${s.project}`
          : RELATION[s.relation],
    )
    .filter((v, i, all) => all.indexOf(v) === i)
    .join(", ");
}

// The review's breadcrumb comes back to this list as it was filtered (T-9).
function useReviewHref(): (item: TimesheetApprovalQueueItemDto) => string {
  const params = useSearchParams();
  const qs = params.toString();
  const back = qs ? `/timesheets/approvals?${qs}` : "/timesheets/approvals";
  return (item) => reviewHref(item.timesheetId, back);
}

export function ApprovalsInbox({
  data,
  filters,
  waiting,
}: {
  data: TimesheetApprovalQueueDto;
  filters: InboxFilters;
  /** Everything waiting, for the switch's "Waiting (n)". */
  waiting: number;
}) {
  const router = useRouter();
  const params = useSearchParams();

  function setParams(next: Partial<Record<keyof InboxFilters, string | undefined>>) {
    const sp = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(next)) {
      if (!value || (key === "view" && value === "waiting")) sp.delete(key);
      else sp.set(key, value);
    }
    const qs = sp.toString();
    router.push(qs ? `/timesheets/approvals?${qs}` : "/timesheets/approvals");
  }

  const filtered = filters.week !== "" || filters.person !== "" || filters.flag !== "";
  const summary = data.summary;
  // Each period's own end: a period need not be seven days (T-12).
  const ends = new Map<string, string>([
    ...data.items.map((i) => [i.periodStart, i.periodEnd] as const),
    ...(summary?.weeks.map((w) => [w.periodStart, w.periodEnd] as const) ?? []),
  ]);

  // Waiting draws its options from the summary (everything waiting); Decided
  // from the rows in hand, plus whatever is chosen (UI-77).
  const weekOptions = (summary?.weeks.map((w) => w.periodStart) ?? data.items.map((i) => i.periodStart))
    .concat(filters.week ? [filters.week] : [])
    .filter((v, i, all) => all.indexOf(v) === i)
    .sort((a, b) => b.localeCompare(a))
    .map((start) => ({ value: start, label: weekRangeLabel(start, ends.get(start) ?? weekEndOf(start)) }));
  const people = new Map((summary?.people ?? data.items.map((i) => ({ id: i.owner.id, name: i.owner.name }))).map((p) => [p.id, p.name]));
  const personOptions = [...people.entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
  if (filters.person && !people.has(filters.person)) personOptions.push({ value: filters.person, label: "This person" });

  // Switching between Waiting and Decided keeps the week and person (T-13);
  // the tile filter belongs to Waiting only.
  function switchHref(v: "waiting" | "decided"): string {
    const sp = new URLSearchParams();
    if (v === "decided") sp.set("view", "decided");
    if (filters.week) sp.set("week", filters.week);
    if (filters.person) sp.set("person", filters.person);
    const qs = sp.toString();
    return qs ? `/timesheets/approvals?${qs}` : "/timesheets/approvals";
  }

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2.5">
      <div role="tablist" aria-label="Approvals view" className="inline-flex shrink-0 items-center rounded-full bg-[#F1F3F5] p-[3px] dark:bg-muted">
        {(["waiting", "decided"] as const).map((v) => {
          const on = filters.view === v;
          return (
            <Link
              key={v}
              role="tab"
              aria-selected={on}
              href={switchHref(v)}
              className={cn(
                "inline-flex h-7 items-center whitespace-nowrap rounded-full px-3 text-[13px] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                // #2F7EDA on white is 4.10:1 → #2777D2.
                on
                  ? "bg-surface font-semibold text-[#2777D2] shadow-[0_1px_2px_rgba(16,24,40,0.06)] dark:text-primary-ink"
                  : "font-medium text-[#5F6672] hover:text-[#2E3440] dark:text-muted-foreground dark:hover:text-foreground",
              )}
            >
              {v === "waiting" ? `Waiting (${waiting.toLocaleString("en-US")})` : "Decided"}
            </Link>
          );
        })}
      </div>
      <FilterPill label="Week" value={filters.week} options={weekOptions} onChange={(v) => setParams({ week: v })} />
      <FilterPill label="Person" value={filters.person} options={personOptions} onChange={(v) => setParams({ person: v })} />
    </div>
  );

  if (filters.view === "decided") {
    return (
      <div className="flex flex-col gap-4">
        {toolbar}
        <DecidedList key={JSON.stringify(filters)} initial={data} filters={filters} onClear={() => setParams({ week: undefined, person: undefined })} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <KpiTile
          icon={ms.inbox_fill1}
          tint="bg-[#EAF3FD] text-[#2F7EDA] dark:bg-accent-tint dark:text-primary-ink"
          label="Waiting for me"
          value={`${(summary?.waiting ?? 0).toLocaleString("en-US")}${data.totalCapped ? "+" : ""}`}
          pressed={filters.flag === ""}
          onClick={() => setParams({ flag: undefined })}
        />
        <KpiTile
          icon={ms.schedule_fill1}
          tint="bg-[#FFF0F6] text-[#E64980] dark:bg-[color-mix(in_srgb,#E64980_18%,transparent)] dark:text-[#F783AC]"
          label="Late"
          value={(summary?.late ?? 0).toLocaleString("en-US")}
          note="submitted after the deadline"
          pressed={filters.flag === "late"}
          onClick={() => setParams({ flag: filters.flag === "late" ? undefined : "late" })}
        />
        <KpiTile
          icon={ms.replay_fill1}
          tint="bg-[#F3F0FF] text-[#7950F2] dark:bg-cat-violet-tint dark:text-cat-violet-ink"
          label="Resubmitted"
          value={(summary?.resubmitted ?? 0).toLocaleString("en-US")}
          note="sent again after a return or recall"
          pressed={filters.flag === "resubmitted"}
          onClick={() => setParams({ flag: filters.flag === "resubmitted" ? undefined : "resubmitted" })}
        />
      </div>
      {toolbar}
      <WaitingList
        key={JSON.stringify(filters)}
        initial={data}
        filters={filters}
        ends={ends}
        onClear={() => setParams({ week: undefined, person: undefined, flag: undefined })}
        filtered={filtered}
      />
    </div>
  );
}

function WaitingList({
  initial,
  filters,
  filtered,
  ends,
  onClear,
}: {
  initial: TimesheetApprovalQueueDto;
  filters: InboxFilters;
  /** periodStart → periodEnd, for labels. */
  ends: Map<string, string>;
  filtered: boolean;
  onClear: () => void;
}) {
  const router = useRouter();
  const hrefFor = useReviewHref();
  const isClient = useIsClient();
  const [more, setMore] = useState<TimesheetApprovalQueueItemDto[]>([]);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [confirmMounted, setConfirmMounted] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const seen = new Set<string>();
  const items = [...initial.items, ...more].filter((i) => {
    if (seen.has(i.timesheetId) || gone.has(i.timesheetId)) return false;
    seen.add(i.timesheetId);
    return true;
  });
  const chosen = items.filter((i) => selected.has(i.timesheetId));

  if (items.length === 0) {
    return filtered ? (
      <EmptyBlock title="Nothing matches these filters" body="Nothing waiting for you fits this week and person." action={{ label: "Clear filters", onClick: onClear }} />
    ) : (
      <EmptyBlock
        title="You're all caught up"
        body="Nothing is waiting for your approval."
        action={{ label: "See what you decided →", href: "/timesheets/approvals?view=decided" }}
      />
    );
  }

  const groups = new Map<string, TimesheetApprovalQueueItemDto[]>();
  for (const item of items) groups.set(item.periodStart, [...(groups.get(item.periodStart) ?? []), item]);
  const weekTotal = new Map(initial.summary?.weeks.map((w) => [w.periodStart, w.count]) ?? []);

  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function loadMore() {
    if (!cursor) return;
    setLoading(true);
    try {
      const page = await timesheetApi.queue({
        view: "waiting",
        periodStart: filters.week || undefined,
        userId: filters.person || undefined,
        flag: filters.flag || undefined,
        cursor,
        limit: "50",
      });
      setMore((m) => [...m, ...page.items]);
      setCursor(page.nextCursor);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load more.");
    } finally {
      setLoading(false);
    }
  }

  async function approve() {
    setBusy(true);
    try {
      const { results } = await timesheetApi.approveMany(chosen.map((i) => ({ timesheetId: i.timesheetId, round: i.round })));
      const done = results.filter((r) => r.outcome === "APPROVED" || r.outcome === "SLOT_APPROVED").map((r) => r.timesheetId);
      const left = results.filter((r) => r.outcome === "CONFLICT" || r.outcome === "NOT_FOUND").map((r) => r.timesheetId);
      setGone((g) => new Set([...g, ...done]));
      setSkipped(new Set(left));
      setSelected(new Set(left));
      setConfirmOpen(false);
      if (done.length) toast.success(`Approved ${done.length} timesheet${done.length === 1 ? "" : "s"}`);
      if (left.length) toast.error(`${left.length} changed since you loaded this page — left in your list.`);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not approve.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {[...groups.entries()]
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([start, rows]) => {
          const open = !collapsed.has(start);
          const ids = rows.map((r) => r.timesheetId);
          const all = ids.every((id) => selected.has(id));
          const some = ids.some((id) => selected.has(id));
          // The summary counts everything waiting, so under a person or tile filter count what is shown.
          const count = filters.person || filters.flag ? rows.length : (weekTotal.get(start) ?? rows.length);
          const range = weekRangeLabel(start, ends.get(start) ?? weekEndOf(start));
          return (
            <section key={start} className={CARD} aria-label={range}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() =>
                  setCollapsed((c) => {
                    const next = new Set(c);
                    if (next.has(start)) next.delete(start);
                    else next.add(start);
                    return next;
                  })
                }
                className={cn(
                  "flex h-[46px] w-full items-center gap-2 px-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
                  open && "border-b border-[#E8EAED] dark:border-border",
                )}
              >
                <MaterialSymbol
                  name={ms.expand_more}
                  size={18}
                  className={cn("text-[#5F6672] transition-transform motion-reduce:transition-none dark:text-muted-foreground", !open && "-rotate-90")}
                />
                <span className="text-sm font-semibold tabular-nums text-[#0B0D12] dark:text-foreground">
                  {range}
                </span>
                <span className="text-[13px] tabular-nums text-[#5F6672] dark:text-muted-foreground">{count} waiting</span>
              </button>
              {open && (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[1000px] table-fixed border-collapse tabular-nums">
                      <colgroup>
                        <col className="w-11" />
                        <col className="w-[280px]" />
                        <col className="w-[180px]" />
                        <col className="w-[170px]" />
                        <col className="w-[120px]" />
                        <col className="w-[170px]" />
                        <col className="w-[160px]" />
                        <col className="w-11" />
                      </colgroup>
                      <thead>
                        <tr className={HEAD}>
                          <th scope="col" className="px-1 text-center">
                            <TickBox
                              label={`Select every week of ${range}`}
                              checked={all}
                              indeterminate={some && !all}
                              onChange={() =>
                                setSelected((s) => {
                                  const next = new Set(s);
                                  for (const id of ids) {
                                    if (all) next.delete(id);
                                    else next.add(id);
                                  }
                                  return next;
                                })
                              }
                            />
                          </th>
                          <th scope="col" className="px-3">Person</th>
                          <th scope="col" className="px-3">Team</th>
                          <th scope="col" className="px-3">Logged / expected</th>
                          <th scope="col" className="px-3">Billable</th>
                          <th scope="col" className="px-3">My part</th>
                          <th scope="col" className="px-3">Submitted</th>
                          <th scope="col">
                            <span className="sr-only">Open</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((item) => {
                          const on = selected.has(item.timesheetId);
                          return (
                            <tr
                              key={item.timesheetId}
                              onClick={() => router.push(hrefFor(item))}
                              className={cn(
                                "h-14 cursor-pointer border-b border-[#E8EAED] last:border-b-0 dark:border-border",
                                on ? "bg-[#F3F8FE] dark:bg-accent-tint/40" : "hover:bg-[#F8F9FA] dark:hover:bg-surface-sunken",
                                skipped.has(item.timesheetId) && "motion-safe:animate-flash-amber",
                              )}
                            >
                              <td className="text-center">
                                <TickBox label={`Select ${item.owner.name}`} checked={on} onChange={() => toggle(item.timesheetId)} />
                              </td>
                              <td className="px-3">
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <UserAvatar name={item.owner.name} src={item.owner.avatarUrl} className="size-7 text-[11px] font-semibold" />
                                  <Link
                                    href={hrefFor(item)}
                                    onClick={(e) => e.stopPropagation()}
                                    className="truncate text-[13px] font-semibold text-[#0B0D12] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-foreground"
                                  >
                                    {item.owner.name}
                                  </Link>
                                  {item.resubmitted && <OutlineChip tone="blue">Resubmitted</OutlineChip>}
                                  {item.submittedLate && <OutlineChip tone="coral">Late</OutlineChip>}
                                </div>
                              </td>
                              <td className="truncate px-3 text-[13px] text-[#2E3440] dark:text-foreground-soft">{item.team ?? "—"}</td>
                              <td className="px-3">
                                <LoggedOverExpected
                                  logged={hoursLabel(item.visibleMinutes)}
                                  expected={item.expectedMinutes === null ? null : hoursLabel(item.expectedMinutes)}
                                  over={item.expectedMinutes !== null && item.visibleMinutes > item.expectedMinutes}
                                />
                              </td>
                              <td className="px-3 text-[13px] text-[#2E3440] dark:text-foreground-soft">{hoursLabel(item.visibleBillableMinutes)}</td>
                              <td className="truncate px-3 text-[13px] text-[#5F6672] dark:text-muted-foreground">{myPart(item)}</td>
                              <td className="px-3 text-[13px] text-[#5F6672] dark:text-muted-foreground">
                                {isClient && item.submittedAt ? stampLabel(item.submittedAt) : ""}
                              </td>
                              <td className="text-center">
                                <MaterialSymbol name={ms.chevron_right} size={18} className="text-[#5F6672] dark:text-muted-foreground" />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex h-10 items-center border-t border-[#E8EAED] px-4 text-xs tabular-nums text-[#5F6672] dark:border-border dark:text-muted-foreground">
                    Showing {rows.length} of {Math.max(count, rows.length)}
                  </div>
                </>
              )}
            </section>
          );
        })}

      {cursor && (
        <button type="button" disabled={loading} onClick={() => void loadMore()} className={cn(PILL, "self-center")}>
          {loading ? "Loading…" : "Load more"}
        </button>
      )}

      {selected.size > 0 && (
        <div className="sticky bottom-4 z-10 flex h-14 w-full items-center justify-between rounded-[14px] border border-[#E8EAED] bg-surface px-4 shadow-[0_4px_16px_rgba(15,23,42,0.08)] motion-safe:animate-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-150 dark:border-border">
          <div className="flex items-center gap-3.5">
            <span className="text-[13px] font-semibold tabular-nums text-[#0B0D12] dark:text-foreground">{selected.size} selected</span>
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              className="text-[13px] font-medium text-[#5F6672] hover:text-[#2E3440] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-muted-foreground"
            >
              Clear
            </button>
          </div>
          <button
            type="button"
            disabled={busy || chosen.length === 0}
            onClick={() => {
              setConfirmMounted(true);
              setConfirmOpen(true);
            }}
            className={cn(PRIMARY, "h-9 px-[18px] tabular-nums")}
          >
            Approve selected ({chosen.length})
          </button>
        </div>
      )}
      <p className="pl-1 text-xs text-[#5F6672] dark:text-muted-foreground">
        To return lines, open the week — each line needs its own reason.
      </p>

      {confirmMounted && (
        <Suspense fallback={null}>
          <ApproveConfirmDialog open={confirmOpen} onOpenChange={setConfirmOpen} items={chosen} busy={busy} onConfirm={() => void approve()} />
        </Suspense>
      )}
    </>
  );
}

function DecidedList({
  initial,
  filters,
  onClear,
}: {
  initial: TimesheetApprovalQueueDto;
  filters: InboxFilters;
  onClear: () => void;
}) {
  const router = useRouter();
  const hrefFor = useReviewHref();
  const isClient = useIsClient();
  const { data, page, size, busy, goTo, resize } = useCursorPages({
    initial,
    initialSize: 25,
    load: (cursor, limit) =>
      timesheetApi.queue({
        view: "decided",
        periodStart: filters.week || undefined,
        userId: filters.person || undefined,
        cursor,
        limit: String(limit),
      }),
  });

  if (data.items.length === 0) {
    return filters.week || filters.person ? (
      <EmptyBlock title="Nothing matches these filters" body="You haven't decided a week that fits." action={{ label: "Clear filters", onClick: onClear }} />
    ) : (
      <EmptyBlock title="Nothing decided yet" body="Weeks you approve or return show up here." />
    );
  }

  const pages = Math.max(1, Math.ceil(initial.total / size));
  const from = (page - 1) * size + 1;
  const to = (page - 1) * size + data.items.length;
  return (
    <div className={cn(CARD, "transition-opacity duration-150 motion-reduce:transition-none", busy && "opacity-60")}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1000px] table-fixed border-collapse tabular-nums">
          <colgroup>
            <col className="w-[240px]" />
            <col className="w-[130px]" />
            <col className="w-[160px]" />
            <col className="w-[180px]" />
            <col className="w-[160px]" />
            <col className="w-[250px]" />
            <col className="w-12" />
          </colgroup>
          <thead>
            <tr className={HEAD}>
              <th scope="col" className="px-4">Person</th>
              <th scope="col" className="px-3">Week</th>
              <th scope="col" className="px-3">Logged / expected</th>
              <th scope="col" className="px-3">My decision</th>
              <th scope="col" className="px-3">Decided</th>
              <th scope="col" className="px-3">Status now</th>
              <th scope="col">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((item) => (
              <tr
                key={`${item.timesheetId}:${item.decidedAt}`}
                onClick={() => router.push(hrefFor(item))}
                className="h-[52px] cursor-pointer border-b border-[#E8EAED] hover:bg-[#F8F9FA] dark:border-border dark:hover:bg-surface-sunken"
              >
                <td className="px-4">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <UserAvatar name={item.owner.name} src={item.owner.avatarUrl} className="size-7 text-[11px] font-semibold" />
                    <Link
                      href={hrefFor(item)}
                      onClick={(e) => e.stopPropagation()}
                      className="truncate text-[13px] font-semibold text-[#0B0D12] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-foreground"
                    >
                      {item.owner.name}
                    </Link>
                  </div>
                </td>
                <td className="px-3 text-[13px] text-[#2E3440] dark:text-foreground-soft">
                  {weekShortLabel(item.periodStart, item.periodEnd)}
                </td>
                <td className="px-3">
                  <LoggedOverExpected
                    logged={hoursLabel(item.visibleMinutes)}
                    expected={item.expectedMinutes === null ? null : hoursLabel(item.expectedMinutes)}
                    over={item.expectedMinutes !== null && item.visibleMinutes > item.expectedMinutes}
                  />
                </td>
                <td className="px-3">
                  {item.decision === "RETURNED" ? (
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#C0392B] dark:text-[#F4A3A1]">
                      <MaterialSymbol name={ms.undo} size={16} />
                      Returned
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#1E7B34] dark:text-[#7FD98F]">
                      <MaterialSymbol name={ms.check} size={16} />
                      Approved
                    </span>
                  )}
                </td>
                <td className="px-3 text-[13px] text-[#5F6672] dark:text-muted-foreground">
                  {isClient && item.decidedAt ? stampLabel(item.decidedAt) : ""}
                </td>
                <td className="px-3">
                  <div className="flex items-center gap-1.5">
                    <StatusChip status={item.status} />
                    {item.locked && <Chip tone="umber">Locked</Chip>}
                    {item.status === "SUBMITTED" && item.round > 1 && (
                      <span className="ml-0.5 text-xs text-[#5F6672] dark:text-muted-foreground">round {item.round}</span>
                    )}
                  </div>
                </td>
                <td className="text-center">
                  <MaterialSymbol name={ms.chevron_right} size={18} className="text-[#5F6672] dark:text-muted-foreground" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PillPagination
        label="Decided pages"
        noun="Weeks"
        page={page}
        pages={pages}
        from={from}
        to={to}
        total={initial.total}
        pageSize={size}
        onPage={goTo}
        onPageSize={resize}
        sizes={[10, 25, 50]}
        caret="glyph"
        className="border-t border-[#E8EAED] px-4 dark:border-border"
      />
    </div>
  );
}
