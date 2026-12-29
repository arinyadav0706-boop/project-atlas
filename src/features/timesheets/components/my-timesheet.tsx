"use client";

import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/shared/lib/toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { TimesheetGrid, rowDomId, type RowAction } from "@/features/timesheets/components/timesheet-grid";
import { cellDomId } from "@/features/timesheets/components/timesheet-cell";
import type { AddRowKind } from "@/features/timesheets/components/add-row-dialog";
import { useOpenedOnce } from "@/shared/hooks/use-opened-once";
import { preloadWhenIdle } from "@/shared/lib/preload";
import {
  ApproversAndDeadline,
  HoverTip,
  HrHint,
  MENU_ITEM,
  OUTLINE,
  PageHeader,
  POPOVER,
  PRIMARY,
  PRIMARY_OFF,
  SummaryTiles,
  type ProjectOption,
} from "@/features/timesheets/components/timesheet-parts";
import { TimesheetApiError, timesheetApi } from "@/features/timesheets/api/timesheet-api";
import { dayHeading, periodLabel } from "@/features/timesheets/lib/format";
import { cn } from "@/shared/lib/utils";
import { addDays } from "@/features/timesheets/lib/period";
import type { TimesheetProblemDto, TimesheetRowDto, TimesheetWeekDto } from "@/features/timesheets/types/timesheet.types";

// The four dialogs open on a click and load apart from the week, when the page
// is idle (PERF-26). Each is keyed per opening already, so loading on first
// use changes nothing else.
const loadAddRow = () => import("@/features/timesheets/components/add-row-dialog");
const loadDialogs = () => import("@/features/timesheets/components/timesheet-dialogs");
const AddRowDialog = lazy(() => loadAddRow().then((m) => ({ default: m.AddRowDialog })));
const EditRowDialog = lazy(() => loadDialogs().then((m) => ({ default: m.EditRowDialog })));
const ManageRecurringDialog = lazy(() => loadDialogs().then((m) => ({ default: m.ManageRecurringDialog })));
const ApprovalHistoryDialog = lazy(() => loadDialogs().then((m) => ({ default: m.ApprovalHistoryDialog })));

// Screen 1, "My timesheet" (docs/02_Modules/37_timesheets.md §5), ported
// from Stitch 21 and its states (ADR-0075). Every function is wired to the API.

type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "saved"; at: Date } | { kind: "error"; message: string };

export function MyTimesheet({
  initialWeek,
  currentPeriodStart,
  projects,
}: {
  initialWeek: TimesheetWeekDto;
  currentPeriodStart: string;
  projects: ProjectOption[];
}) {
  const router = useRouter();
  const [week, setWeek] = useState(initialWeek);
  const [save, setSave] = useState<SaveState>({ kind: "idle" });
  const [problems, setProblems] = useState<TimesheetProblemDto[] | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [addKind, setAddKind] = useState<AddRowKind | null>(null);
  const [editRow, setEditRow] = useState<TimesheetRowDto | null>(null);
  const [recurringOpen, setRecurringOpen] = useState(false);
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const addMounted = useOpenedOnce(addKind !== null);
  const editMounted = useOpenedOnce(editRow !== null);
  const recurringMounted = useOpenedOnce(recurringOpen);
  const historyMounted = useOpenedOnce(historyFor !== null);
  useEffect(() => {
    const cancelAdd = preloadWhenIdle(loadAddRow);
    const cancelDialogs = preloadWhenIdle(loadDialogs);
    return () => {
      cancelAdd();
      cancelDialogs();
    };
  }, []);
  const [submitting, setSubmitting] = useState(false);

  const p = week.periodStart;

  const refresh = useCallback(async () => {
    try {
      setWeek(await timesheetApi.getWeek(p));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }, [p]);

  // Every write goes through here: one place to show "Saving…", surface the
  // server's message, and re-read the week so totals, flags and problems are
  // always the server's, never a client guess.
  const run = useCallback(
    async (action: () => Promise<unknown>, success?: string): Promise<boolean> => {
      setSave({ kind: "saving" });
      try {
        await action();
        await refresh();
        setSave({ kind: "saved", at: new Date() });
        if (success) toast.success(success);
        return true;
      } catch (e) {
        const message = (e as Error).message;
        setSave({ kind: "error", message });
        toast.error(message);
        // A conflict means our copy is stale: show the current state.
        if (e instanceof TimesheetApiError && e.status === 409) await refresh();
        return false;
      }
    },
    [refresh],
  );

  function go(date: string) {
    router.push(`/timesheets?date=${date}`);
  }

  async function onSaveCell(row: TimesheetRowDto, date: string, duration: string, note?: string | null) {
    const cell = row.cells.find((c) => c.date === date);
    return run(() =>
      timesheetApi.saveCell(p, row.id!, date, {
        duration,
        ...(note !== undefined ? { note } : {}),
        ...(cell?.version !== null && cell?.version !== undefined ? { expectedVersion: cell.version } : {}),
      }),
    );
  }

  function onRowAction(row: TimesheetRowDto, action: RowAction) {
    const id = row.id!;
    if (action === "edit") setEditRow(row);
    else if (action === "pin") void run(() => timesheetApi.pinRow(id), "Pinned — it will appear in every new week");
    else if (action === "unpin") void run(() => timesheetApi.unpinRow(id), "No longer recurring");
    else if (action === "duplicate") void run(() => timesheetApi.duplicateRow(id));
    else if (action === "up" || action === "down") void run(() => timesheetApi.moveRow(id, action));
    else if (action === "remove") {
      const hours = row.totalMinutes > 0 ? " and its hours" : "";
      if (window.confirm(`Remove this line${hours} from the week?`)) void run(() => timesheetApi.removeRow(id));
    }
  }

  async function submit() {
    setSubmitting(true);
    try {
      setWeek(await timesheetApi.submit(p, week.version));
      setProblems(null);
      toast.success("Submitted for approval");
    } catch (e) {
      if (e instanceof TimesheetApiError && e.problems.length > 0) setProblems(e.problems);
      else toast.error((e as Error).message);
      await refresh();
    } finally {
      setSubmitting(false);
    }
  }

  // 37 BR-25a: withdraw a submitted week until it is approved.
  async function recall() {
    setSubmitting(true);
    try {
      setWeek(await timesheetApi.recall(p, week.version));
      toast.success("Recalled — the week is a draft again");
    } catch (e) {
      toast.error((e as Error).message);
      await refresh();
    } finally {
      setSubmitting(false);
    }
  }

  function goToProblem(problem: TimesheetProblemDto) {
    if (problem.rowId && problem.date) {
      const el = document.getElementById(cellDomId(problem.rowId, problem.date));
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
      el?.focus();
    } else if (problem.rowId) {
      document.getElementById(rowDomId(problem.rowId))?.scrollIntoView({ block: "center", behavior: "smooth" });
      setHighlight(problem.rowId);
      setTimeout(() => setHighlight(null), 2500);
    }
  }

  const editable = week.permissions.canEdit;
  const returnedOnly = week.status === "RETURNED";
  const isCurrent = p === currentPeriodStart;
  const panelOpen = problems !== null;
  const returnedBy = week.approvals.find((a) => a.status === "RETURNED")?.approver.name;

  const emptyState = (
    <div className="flex h-[260px] flex-col items-center justify-center p-6 text-center">
      <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-[#E6F5F4] text-[#1A9C95] dark:bg-[color-mix(in_srgb,#1A9C95_18%,transparent)] dark:text-[#5CCFC8]">
        <MaterialSymbol name={ms.schedule} size={28} />
      </div>
      <p className="mb-1.5 text-[15px] font-semibold text-foreground">Nothing logged this week yet</p>
      <p className="mb-5 max-w-[420px] text-[13px] text-muted-foreground">
        Add the issues and activities you worked on, or start from last week&apos;s rows.
      </p>
      {editable && (
        <div className="flex items-center gap-2.5">
          <button type="button" className={cn(PRIMARY, "h-9 px-4")} onClick={() => setAddKind("ISSUE")}>
            + Add issue
          </button>
          <button type="button" className={cn(OUTLINE, "px-4")} onClick={() => setAddKind("ACTIVITY")}>
            + Add activity
          </button>
          <button
            type="button"
            className={cn(OUTLINE, "px-4")}
            onClick={() => void run(() => timesheetApi.copyPrevious(p))}
          >
            Copy last week
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="-my-1 flex items-start gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <PageHeader title="My timesheet" week={week}>
          <button type="button" aria-label="Previous week" onClick={() => go(addDays(p, -1))} className={cn(OUTLINE, "w-9 px-0 text-foreground-soft")}>
            <MaterialSymbol name={ms.chevron_left} size={18} />
          </button>
          <button
            type="button"
            aria-label="Next week"
            onClick={() => go(addDays(week.periodEnd, 1))}
            className={cn(OUTLINE, "w-9 px-0 text-foreground-soft")}
          >
            <MaterialSymbol name={ms.chevron_right} size={18} />
          </button>
          <label className={cn(OUTLINE, "relative cursor-pointer text-foreground focus-within:ring-2 focus-within:ring-brand tabular-nums")}>
            <span>{periodLabel(p, week.periodEnd)}</span>
            <span aria-hidden className="text-[11px] text-muted-foreground">
              ▾
            </span>
            <input
              type="date"
              aria-label="Pick a week"
              className="absolute inset-0 cursor-pointer opacity-0"
              value={p}
              onChange={(e) => e.target.value && go(e.target.value)}
            />
          </label>
          <button type="button" disabled={isCurrent} onClick={() => router.push("/timesheets")} className={cn(OUTLINE, "text-foreground")}>
            This week
          </button>
        </PageHeader>

        <HrHint week={week} />

        {returnedOnly && (
          <div
            role="alert"
            className="flex items-center gap-2.5 rounded-xl border border-[#F5C2C0] bg-danger-tint px-4 py-2.5 text-[13px] text-foreground-soft dark:border-[#5A2A2A]"
          >
            <MaterialSymbol name={ms.error_fill1} size={18} className="text-danger-text dark:text-[#F4A3A1]" />
            <div>
              <span className="font-semibold text-[#C1413F] dark:text-[#F4A3A1]">Returned for changes</span>{" "}
              <span className="ml-1.5">
                {week.returnComment
                  ? `${returnedBy ? `${returnedBy}: ` : ""}${week.returnComment}`
                  : "Only the highlighted lines can be changed. Resubmit when they’re fixed."}
              </span>
            </div>
          </div>
        )}

        {/* Not drawn in Stitch: who unlocked the week and why (BR-34). */}
        {week.unlockedBy && !week.locked && week.status !== "SUBMITTED" && (
          <div className="flex items-center gap-2 rounded-xl bg-surface-sunken px-4 py-2.5 text-[13px] text-foreground-soft">
            <MaterialSymbol name={ms.info} size={18} className="text-muted-foreground" />
            <span>
              Unlocked by <span className="font-semibold">{week.unlockedBy.name}</span> — “{week.unlockedBy.reason}”. Changes send
              it back for approval.
            </span>
          </div>
        )}

        <ApproversAndDeadline week={week} />
        <SummaryTiles week={week} compact={panelOpen} />

        <div className="overflow-x-auto rounded-[14px] border border-line bg-background shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <TimesheetGrid
            rows={week.rows}
            days={week.days}
            canEdit={editable}
            canOverrideBillable={week.permissions.canOverrideBillable}
            highlightRowId={highlight}
            compact={panelOpen}
            emptyState={emptyState}
            onSaveCell={onSaveCell}
            onToggleBillable={(row) =>
              void run(() => timesheetApi.updateRow(row.id!, { billableOverride: !row.billable, expectedVersion: row.version }))
            }
            onRowAction={onRowAction}
          />
        </div>

        {/* Action bar (§5.4) */}
        <div className="flex w-full flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {/* Hidden on an empty week, whose own call-to-action already offers them. */}
            {editable && !returnedOnly && week.rows.length > 0 && (
              <>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button type="button" className={OUTLINE}>
                      + Add row <span aria-hidden>▾</span>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" side="top" sideOffset={8} className={cn("flex w-44 min-w-0 flex-col gap-0.5", POPOVER)}>
                    <DropdownMenuItem className={MENU_ITEM} onSelect={() => setAddKind("ISSUE")}>
                      Issue
                    </DropdownMenuItem>
                    <DropdownMenuItem className={MENU_ITEM} onSelect={() => setAddKind("ACTIVITY")}>
                      Activity
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <button
                  type="button"
                  className={OUTLINE}
                  onClick={() => void run(() => timesheetApi.copyPrevious(p), "Copied last week’s rows")}
                >
                  Copy last week
                </button>
              </>
            )}
            {week.id && week.status !== "DRAFT" && (
              <button type="button" className={OUTLINE} onClick={() => setHistoryFor(week.id)}>
                View approval history
              </button>
            )}
            <button type="button" className={OUTLINE} onClick={() => setRecurringOpen(true)}>
              Manage recurring
            </button>
          </div>

          <div className="ml-auto flex items-center gap-4">
            <SaveStatus state={save} />
            {panelOpen && week.problems.length > 0 ? (
              <button type="button" disabled className={PRIMARY_OFF}>
                Fix issues to submit
              </button>
            ) : week.permissions.canSubmit ? (
              <button type="button" className={PRIMARY} disabled={submitting} onClick={() => void submit()}>
                {week.status === "RETURNED" ? "Resubmit" : "Submit timesheet"}
              </button>
            ) : week.permissions.canRecall ? (
              // Instead of a dead "Edit timesheet" while it waits (audit T-2).
              <HoverTip id="ts-recall-tip" text="Take it back to fix something; it leaves your approvers' queues until you submit again">
                <button
                  type="button"
                  aria-describedby="ts-recall-tip"
                  className={OUTLINE}
                  disabled={submitting}
                  onClick={() => void recall()}
                >
                  {submitting ? "Recalling…" : "Recall to edit"}
                </button>
              </HoverTip>
            ) : (
              <HoverTip
                id="ts-edit-tip"
                text={
                  week.locked
                    ? "This week is locked — an admin can unlock it"
                    : week.status === "APPROVED"
                      ? "Approved — an approved week can't be edited"
                      : "Waiting for approval"
                }
              >
                <button type="button" disabled aria-describedby="ts-edit-tip" className={PRIMARY_OFF}>
                  Edit timesheet
                </button>
              </HoverTip>
            )}
          </div>
        </div>
      </div>

      {/* Submit blocked (§5.5, Stitch 21b) */}
      {panelOpen && (
        <aside
          aria-label="Can't submit timesheet"
          className="flex w-[320px] shrink-0 flex-col gap-4 rounded-2xl border border-line bg-background p-5 shadow-[0_4px_16px_rgba(16,24,40,0.06)] motion-safe:animate-in motion-safe:slide-in-from-right-4 motion-safe:fade-in-0"
        >
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-foreground">Can&apos;t submit timesheet</h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setProblems(null)}
                className="flex size-7 items-center justify-center rounded-full text-[18px] leading-none text-muted-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                ×
              </button>
            </div>
            <p className="text-[13px] leading-[1.4] text-muted-foreground">Please resolve the following before submitting.</p>
          </div>
          {/* The server's current list, so a fixed problem disappears at
              once; the panel never shows a stale item beside "all fixed". */}
          {week.problems.map((problem, i) => (
            <div
              key={`${problem.code}-${problem.rowId}-${problem.date}-${i}`}
              className="flex items-start gap-2.5 rounded-xl border border-l-[3px] border-line border-l-danger bg-background px-3.5 py-3"
            >
              <MaterialSymbol name={ms.error_fill1} size={18} className="mt-px text-danger" />
              <div className="flex min-w-0 flex-col gap-1">
                <div className="text-[13px] font-semibold text-foreground">{PROBLEM_TITLE[problem.code]}</div>
                <div className="text-[12px] text-muted-foreground">{problemWhere(problem, week.rows)}</div>
                {problem.rowId && (
                  <button
                    type="button"
                    onClick={() => goToProblem(problem)}
                    className="mt-0.5 self-start text-[12px] font-semibold text-eagle hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:text-primary-ink"
                  >
                    {problem.date ? "Go to cell" : "Go to row"}
                  </button>
                )}
              </div>
            </div>
          ))}
          {week.problems.length === 0 && (
            <div className="flex items-center gap-2.5 rounded-xl border border-l-[3px] border-line border-l-success bg-background px-3.5 py-3 text-[13px] text-foreground">
              <MaterialSymbol name={ms.check_circle_fill1} size={18} className="text-[#18A53D] dark:text-[#69DB7C]" />
              All fixed — you can submit now.
            </div>
          )}
        </aside>
      )}

      {addMounted && (
        <Suspense fallback={null}>
          <AddRowDialog
            key={`add-${addKind ?? "closed"}`}
            open={addKind !== null}
            kind={addKind ?? "ISSUE"}
            periodStart={p}
            projects={projects}
            onOpenChange={(open) => !open && setAddKind(null)}
            onAdd={(input) => run(() => timesheetApi.addRow(p, input))}
          />
        </Suspense>
      )}
      {editMounted && (
        <Suspense fallback={null}>
          <EditRowDialog
            key={`edit-${editRow?.id ?? "none"}`}
            row={editRow}
            projects={projects}
            canOverrideBillable={week.permissions.canOverrideBillable}
            onOpenChange={(open) => !open && setEditRow(null)}
            onSave={(row, input) => run(() => timesheetApi.updateRow(row.id!, { ...input, expectedVersion: row.version }))}
          />
        </Suspense>
      )}
      {recurringMounted && (
        <Suspense fallback={null}>
          <ManageRecurringDialog key={`recurring-${recurringOpen}`} open={recurringOpen} onOpenChange={setRecurringOpen} />
        </Suspense>
      )}
      {historyMounted && (
        <Suspense fallback={null}>
          <ApprovalHistoryDialog key={`history-${historyFor ?? "none"}`} timesheetId={historyFor} onOpenChange={(open) => !open && setHistoryFor(null)} />
        </Suspense>
      )}
    </div>
  );
}

// Stitch names the line and the day ("Hiring & interviews, Tue 17 Nov");
// the server's sentence is kept for problems without a cell.
function problemWhere(problem: TimesheetProblemDto, rows: TimesheetRowDto[]): string {
  const row = problem.rowId ? rows.find((r) => r.id === problem.rowId) : undefined;
  const name = row?.issue ? `${row.issue.key} ${row.issue.title}` : row?.activity?.name;
  if (!name || !problem.date) return problem.message;
  const d = dayHeading(problem.date);
  return `${name}, ${d.weekday} ${d.day}`;
}

const PROBLEM_TITLE: Record<TimesheetProblemDto["code"], string> = {
  NOTE_REQUIRED: "Missing required note",
  PROJECT_REQUIRED: "Project is required",
  CLIENT_REQUIRED: "Client is required",
  DAY_OVER_24H: "More than 24 hours in a day",
  EMPTY_WEEK: "Nothing logged",
};

function SaveStatus({ state }: { state: SaveState }) {
  if (state.kind === "idle") return null;
  return (
    <span
      aria-live="polite"
      className={cn("text-[12px]", state.kind === "error" ? "text-danger-text dark:text-[#F4A3A1]" : "text-muted-foreground")}
    >
      {state.kind === "saving" ? "Saving…" : state.kind === "saved" ? "Autosaved just now ✓" : "Couldn’t save"}
    </span>
  );
}
