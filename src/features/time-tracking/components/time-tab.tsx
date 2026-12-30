"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type SubmitEvent,
} from "react";
import { Loader2 } from "lucide-react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";
import { pageWindow } from "@/shared/lib/pagination";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { formatDuration, parseDuration } from "@/features/time-tracking/lib/duration";
import { summaryView } from "@/features/time-tracking/lib/summary";
import { EstimateEditor } from "@/features/time-tracking/components/estimate-editor";
import { UsageBar } from "@/features/time-tracking/components/usage-bar";
import { useTimeTracking } from "@/features/time-tracking/components/time-tracking-provider";
import {
  createWorkLogSchema,
  updateWorkLogSchema,
  WORK_LOG_NOTE_MAX,
  FUTURE_WORK_DATE_MESSAGE,
  isFutureWorkDate,
} from "@/features/time-tracking/validation/work-log.schemas";
import { useOrgTodayIso } from "@/shared/hooks/use-org-today";
import type { WorkLogDto } from "@/features/time-tracking/types/time-tracking.types";

const PAGE_SIZES = [5, 10, 25] as const;

const CARD =
  "rounded-card border border-border bg-surface shadow-[0_1px_3px_rgba(0,0,0,0.03)]";
const FIELD =
  "h-9 rounded-control border-border-strong bg-surface-sunken px-3 text-[13px] font-medium focus-visible:bg-surface focus-visible:ring-focus/15";
const LABEL = "text-[12px] font-medium leading-4 text-foreground-soft";
// Member, date, duration, note, actions (Stitch 10c). The note column takes
// what is left, so the table fits a 560px drawer and the 760px page column.
const GRID = "grid grid-cols-[minmax(0,140px)_72px_75px_minmax(0,1fr)_36px] items-center";

// The Time tab of the issue drawer and page (Stitch 10c). Needs a
// <TimeTrackingProvider>. The form takes focus when `autoFocusForm` is set or
// when the sidebar card's "+ Log time" asked for it.
export function TimeTab({
  autoFocusForm = false,
  className,
}: {
  autoFocusForm?: boolean;
  className?: string;
}) {
  const { canLog, logFormFocusRequested, clearLogFormFocusRequest } = useTimeTracking();
  const [editing, setEditing] = useState<WorkLogDto | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const durationRef = useRef<HTMLInputElement>(null);
  // Set when Edit is chosen: the form remounts with that log, then takes focus.
  const focusAfterRender = useRef(autoFocusForm);

  const focusForm = useCallback(() => {
    formRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    durationRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!focusAfterRender.current) return;
    focusAfterRender.current = false;
    focusForm();
  }, [editing, focusForm]);

  useEffect(() => {
    if (!logFormFocusRequested) return;
    clearLogFormFocusRequest();
    focusForm();
  }, [logFormFocusRequested, clearLogFormFocusRequest, focusForm]);

  function startEdit(log: WorkLogDto) {
    // Same log again: nothing remounts, so focus now.
    if (editing?.id === log.id) return focusForm();
    focusAfterRender.current = true;
    setEditing(log);
  }

  return (
    <div className={cn("flex flex-col gap-5", className)}>
      <SummaryCard />
      {(canLog || editing) && (
        <LogForm
          key={editing?.id ?? "new"}
          editing={editing}
          onDone={() => setEditing(null)}
          formRef={formRef}
          durationRef={durationRef}
        />
      )}
      <WorkLogCard onEdit={startEdit} />
    </div>
  );
}

function SummaryCard() {
  const { summary } = useTimeTracking();
  const view = summaryView(summary);
  const titleId = useId();
  const { estimateMinutes, loggedMinutes, remainingMinutes } = summary;

  return (
    <section aria-labelledby={titleId} className={cn(CARD, "p-5")}>
      <div className="mb-4 flex items-center justify-between">
        <h2
          id={titleId}
          className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
        >
          Time tracking
        </h2>
        <EstimateEditor withIcon className="text-xs font-medium" />
      </div>

      <dl className="grid grid-cols-3 gap-4 border-b border-border-subtle pb-4">
        <Stat
          label="Original estimate"
          value={estimateMinutes === null ? "—" : formatDuration(estimateMinutes)}
        />
        <Stat label="Logged" value={formatDuration(loggedMinutes)} tone="logged" />
        <Stat
          label={view.over ? "Over by" : "Remaining"}
          value={
            remainingMinutes === null ? "—" : formatDuration(Math.abs(remainingMinutes))
          }
          tone={view.over ? "over" : "plain"}
        />
      </dl>

      <div className="pt-4">
        <UsageBar view={view} className="rounded-[4px]" fillClassName="rounded-[4px]" />
        <div className="mt-2 flex items-center justify-between text-[12px] leading-4">
          {view.hasEstimate ? (
            <>
              <span
                className={cn(
                  "font-medium",
                  view.over ? "text-danger-ink" : "text-accent",
                )}
              >
                {view.usedPercent}% of estimate used
              </span>
              <span className="text-muted-foreground">
                {view.over ? "Over estimate" : `${view.leftPercent}% remaining`}
              </span>
            </>
          ) : (
            <span className="text-muted-foreground">No estimate set</span>
          )}
        </div>
      </div>
    </section>
  );
}

function Stat({
  label,
  value,
  tone = "plain",
}: {
  label: string;
  value: string;
  tone?: "plain" | "logged" | "over";
}) {
  return (
    <div className="min-w-0">
      <dt className="mb-1 text-[12px] font-medium leading-4 text-muted-foreground">
        {label}
      </dt>
      <dd
        className={cn(
          "truncate text-[20px] font-semibold leading-7 tracking-tight",
          tone === "plain" && "text-foreground",
          tone === "logged" && "text-accent",
          tone === "over" && "text-danger-ink",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

type FieldErrors = Partial<Record<"minutes" | "workDate" | "note", string>>;

const UNREADABLE_DURATION = "Enter a duration like 45m, 2h or 1h 30m, up to 24h.";

function LogForm({
  editing,
  onDone,
  formRef,
  durationRef,
}: {
  editing: WorkLogDto | null;
  onDone: () => void;
  formRef: RefObject<HTMLFormElement | null>;
  durationRef: RefObject<HTMLInputElement | null>;
}) {
  const { logTime, editLog } = useTimeTracking();
  const id = useId();
  // Stitch 10c's one field, "1h 30m". It is read into minutes here, so the
  // schema and the API see exactly what the two number fields used to send.
  const [duration, setDuration] = useState(editing ? formatDuration(editing.minutes) : "");
  // The organization's today, as the server checks it (ADR-0095).
  const today = useOrgTodayIso();
  const [date, setDate] = useState(editing?.workDate ?? today);
  const [note, setNote] = useState(editing?.note ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const dateRef = useRef<HTMLInputElement>(null);

  function reset() {
    setDuration("");
    setDate(today);
    setNote("");
    setErrors({});
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    const parsedMinutes = parseDuration(duration);
    if (parsedMinutes === null && duration.trim()) {
      setErrors({ minutes: UNREADABLE_DURATION });
      return;
    }
    // Empty reads as 0, which the schema refuses with its own message.
    const minutes = parsedMinutes ?? 0;
    const fields = { minutes, workDate: date, note: note.trim() || undefined };
    // The same schemas the route handlers parse with (Coding Standards §3).
    const parsed = editing
      ? updateWorkLogSchema.safeParse({ ...fields, expectedVersion: editing.version })
      : createWorkLogSchema.safeParse(fields);
    if (parsed.success && isFutureWorkDate(date, today) && date !== editing?.workDate) {
      setErrors({ workDate: FUTURE_WORK_DATE_MESSAGE });
      return;
    }
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if ((key === "minutes" || key === "workDate" || key === "note") && !next[key]) {
          next[key] = issue.message;
        }
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setBusy(true);
    const ok = editing ? await editLog(editing, fields) : await logTime(fields);
    setBusy(false);
    if (!ok) return;
    if (editing) onDone();
    else reset();
  }

  function cancel() {
    if (editing) onDone();
    else reset();
  }

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      noValidate
      aria-labelledby={`${id}-title`}
      className={cn(CARD, "scroll-mt-4 p-5")}
    >
      <div className="mb-4 flex items-center gap-2">
        <div className="flex size-6 items-center justify-center rounded-lg bg-accent-tint text-eagle">
          <MaterialSymbol name={ms.timer} size={15} />
        </div>
        <h3 id={`${id}-title`} className="text-sm font-semibold text-foreground">
          {editing ? "Edit time log" : "Log time"}
        </h3>
      </div>

      <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
        <div>
          <label htmlFor={`${id}-duration`} className={cn(LABEL, "mb-1.5 block")}>
            Duration <span className="text-danger-text">*</span>
          </label>
          <Input
            ref={durationRef}
            id={`${id}-duration`}
            type="text"
            inputMode="text"
            autoComplete="off"
            placeholder="1h 30m"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            aria-invalid={Boolean(errors.minutes) || undefined}
            aria-describedby={`${id}-duration-help`}
            className={FIELD}
          />
          <Help id={`${id}-duration-help`} error={errors.minutes}>
            e.g. 45m, 2h, 1h 30m
          </Help>
        </div>

        <div>
          <label htmlFor={`${id}-date`} className={cn(LABEL, "mb-1.5 block")}>
            Date <span className="text-danger-text">*</span>
          </label>
          <div className="relative flex items-center">
            <button
              type="button"
              aria-label="Choose a date"
              onClick={() => {
                const el = dateRef.current;
                if (!el) return;
                // showPicker is missing in older Safari; there the field still
                // takes a typed date.
                if (typeof el.showPicker === "function") el.showPicker();
                else el.focus();
              }}
              className="absolute left-1.5 z-10 flex size-6 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <MaterialSymbol name={ms.calendar_today} size={16} />
            </button>
            <Input
              ref={dateRef}
              id={`${id}-date`}
              type="date"
              value={date}
              max={today}
              onChange={(e) => setDate(e.target.value)}
              aria-invalid={Boolean(errors.workDate) || undefined}
              aria-describedby={`${id}-date-help`}
              className={cn(FIELD, "pl-9 [&::-webkit-calendar-picker-indicator]:hidden")}
            />
          </div>
          <Help id={`${id}-date-help`} error={errors.workDate}>
            Date performed
          </Help>
        </div>
      </div>

      <div className="mb-4">
        <div className="mb-1.5 flex items-center justify-between">
          <label htmlFor={`${id}-note`} className={LABEL}>
            Work description (optional)
          </label>
          <span className="font-mono text-[11px] text-muted-foreground" aria-hidden>
            {note.length}/{WORK_LOG_NOTE_MAX}
          </span>
        </div>
        <Textarea
          id={`${id}-note`}
          rows={3}
          maxLength={WORK_LOG_NOTE_MAX}
          placeholder="What did you work on?"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          aria-invalid={Boolean(errors.note) || undefined}
          className="min-h-0 resize-none rounded-control border-border-strong bg-surface-sunken p-3 text-[13px] focus-visible:bg-surface focus-visible:ring-focus/15"
        />
        {errors.note && <Help error={errors.note} />}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-border-subtle pt-1">
        <button
          type="button"
          onClick={cancel}
          disabled={busy}
          className="h-9 rounded-control px-4 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy || !duration.trim()}
          aria-busy={busy || undefined}
          className="flex h-9 items-center gap-1.5 rounded-field bg-gradient-to-r from-[#3B8BEB] to-[#2569C9] px-4 text-xs font-semibold text-white shadow-sm transition-all hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100"
        >
          {busy ? (
            <Loader2 aria-hidden className="size-[15px] animate-spin" />
          ) : (
            !editing && <MaterialSymbol name={ms.add} size={15} />
          )}
          {editing ? "Save" : "Log time"}
        </button>
      </div>
    </form>
  );
}

function Help({
  id,
  error,
  children,
}: {
  id?: string;
  error?: string;
  children?: ReactNode;
}) {
  return (
    <p
      id={id}
      role={error ? "alert" : undefined}
      className={cn(
        "mt-1 text-[11px] leading-4",
        error ? "text-danger-text" : "text-muted-foreground",
      )}
    >
      {error ?? children}
    </p>
  );
}

function WorkLogCard({ onEdit }: { onEdit: (log: WorkLogDto) => void }) {
  const { logs, totalCount, summary, hasMore, loading, ensureLoaded } = useTimeTracking();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES[0]);
  const [removing, setRemoving] = useState<WorkLogDto | null>(null);
  const titleId = useId();

  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));
  // A delete can shrink the list under the page being looked at.
  const current = Math.min(page, pageCount);
  const from = (current - 1) * pageSize;
  const to = from + pageSize;
  const rows = logs.slice(from, to);

  // Fill the page from the server when the held logs don't reach it yet. Runs
  // again only when the window or the buffer changes, so a failed read doesn't
  // retry in a loop.
  useEffect(() => {
    if (logs.length < to && hasMore) void ensureLoaded(to);
  }, [to, logs.length, hasMore, ensureLoaded]);

  return (
    <section aria-labelledby={titleId} className={cn(CARD, "overflow-hidden")}>
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
        <div className="flex items-center gap-2">
          <h3 id={titleId} className="text-sm font-semibold text-foreground">
            Work log
          </h3>
          <span
            className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold leading-4 text-muted-foreground"
            aria-label={`${totalCount} ${totalCount === 1 ? "entry" : "entries"}`}
          >
            {totalCount}
          </span>
        </div>
        <span className="text-[12px] leading-4 text-muted-foreground">
          Total logged: {formatDuration(summary.loggedMinutes)}
        </span>
      </div>

      {totalCount === 0 ? (
        <p className="px-5 py-6 text-[13px] text-muted-foreground">No time logged yet.</p>
      ) : (
        <>
          <div role="table" aria-labelledby={titleId} aria-rowcount={totalCount + 1}>
            <div role="rowgroup">
              <div
                role="row"
                className={cn(
                  GRID,
                  "border-b border-border bg-surface-sunken px-4 py-2.5 text-[11px] font-semibold uppercase leading-4 tracking-wider text-muted-foreground",
                )}
              >
                <span role="columnheader">Member</span>
                <span role="columnheader">Date</span>
                <span role="columnheader">Duration</span>
                <span role="columnheader">Note</span>
                <span role="columnheader" className="sr-only">
                  Actions
                </span>
              </div>
            </div>
            <div
              role="rowgroup"
              className="divide-y divide-border-subtle text-[13px]"
              aria-busy={loading || undefined}
            >
              {rows.map((log, i) => (
                <LogRow
                  key={log.id}
                  log={log}
                  rowIndex={from + i + 2}
                  onEdit={() => onEdit(log)}
                  onDelete={() => setRemoving(log)}
                />
              ))}
              {rows.length === 0 && loading && (
                <div
                  role="row"
                  className="flex items-center gap-2 px-5 py-6 text-muted-foreground"
                >
                  <Loader2 aria-hidden className="size-4 animate-spin" />
                  <span role="cell">Loading…</span>
                </div>
              )}
            </div>
          </div>

          <Pager
            from={from}
            shown={rows.length}
            total={totalCount}
            page={current}
            pageCount={pageCount}
            pageSize={pageSize}
            onPage={setPage}
            onPageSize={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </>
      )}

      <DeleteDialog log={removing} onClose={() => setRemoving(null)} />
    </section>
  );
}

// Work dates are calendar days (YYYY-MM-DD); read and print them in UTC so the
// day never shifts with the viewer's timezone.
function formatWorkDate(workDate: string): string {
  const date = new Date(`${workDate}T00:00:00Z`);
  const sameYear = date.getUTCFullYear() === new Date().getUTCFullYear();
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
    timeZone: "UTC",
  });
}

function LogRow({
  log,
  rowIndex,
  onEdit,
  onDelete,
}: {
  log: WorkLogDto;
  rowIndex: number;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const date = formatWorkDate(log.workDate);
  // Edit moves focus to the form and Delete to its dialog; the menu must not
  // pull it back to the ⋯ button as it closes.
  const handedOff = useRef(false);
  return (
    <div
      role="row"
      aria-rowindex={rowIndex}
      className={cn(GRID, "group px-4 py-3 transition-colors hover:bg-surface-sunken")}
    >
      <div role="cell" className="flex min-w-0 items-center gap-2 pr-2">
        <UserAvatar name={log.user.name} src={log.user.avatarUrl} />
        <span className="truncate font-medium text-foreground">{log.user.name}</span>
      </div>
      <span role="cell" className="text-[12px] text-muted-foreground">
        {date}
      </span>
      <span role="cell" className="font-semibold text-foreground">
        {formatDuration(log.minutes)}
      </span>
      <div
        role="cell"
        className="truncate pr-2 text-foreground-soft"
        title={log.note ?? undefined}
      >
        {log.note ?? ""}
      </div>
      <div role="cell" className="flex justify-end">
        {(log.canEdit || log.canDelete) && (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`Actions for ${log.user.name}'s ${formatDuration(log.minutes)} on ${date}`}
              className="flex size-6 items-center justify-center rounded text-muted-foreground transition-all hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus data-[state=open]:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0"
            >
              <MaterialSymbol name={ms.more_horiz} size={16} />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              onCloseAutoFocus={(event) => {
                if (handedOff.current) event.preventDefault();
                handedOff.current = false;
              }}
            >
              {log.canEdit && (
                <DropdownMenuItem
                  onSelect={() => {
                    handedOff.current = true;
                    onEdit();
                  }}
                >
                  Edit
                </DropdownMenuItem>
              )}
              {log.canDelete && (
                <DropdownMenuItem
                  onSelect={() => {
                    handedOff.current = true;
                    onDelete();
                  }}
                  className="text-danger-ink"
                >
                  Delete
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
}

function DeleteDialog({ log, onClose }: { log: WorkLogDto | null; onClose: () => void }) {
  const { deleteLog } = useTimeTracking();
  const [busy, setBusy] = useState(false);
  // Only a lead can delete someone else's log; the author is told (BR-4).
  const someoneElse = log !== null && !log.canEdit;

  async function confirm() {
    if (!log || busy) return;
    setBusy(true);
    const ok = await deleteLog(log);
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Dialog open={log !== null} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogTitle>Delete this time log?</DialogTitle>
        {log && (
          <DialogDescription>
            {someoneElse
              ? `${formatDuration(log.minutes)} logged by ${log.user.name} on ${formatWorkDate(log.workDate)} will be removed, and ${log.user.name} will be notified.`
              : `${formatDuration(log.minutes)} on ${formatWorkDate(log.workDate)} will be removed from this issue and your timesheet.`}
          </DialogDescription>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="destructive" size="sm" onClick={confirm} loading={busy}>
            Delete
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// Stitch 10c keeps a disabled arrow's button and greys only the arrow.
const PAGER_BUTTON =
  "flex size-7 items-center justify-center rounded border border-border bg-surface text-foreground-soft transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:text-[#9FA0B5] disabled:hover:bg-surface";

function Pager({
  from,
  shown,
  total,
  page,
  pageCount,
  pageSize,
  onPage,
  onPageSize,
}: {
  from: number;
  shown: number;
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
}) {
  const sizeId = useId();
  return (
    <nav
      aria-label="Work log pages"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-[#FAFBFD] px-5 py-3 text-xs text-muted-foreground dark:bg-surface-sunken"
    >
      <span aria-live="polite" className="tabular-nums">
        {shown === 0
          ? `${total} ${total === 1 ? "entry" : "entries"}`
          : `Showing ${from + 1}–${from + shown} of ${total} ${total === 1 ? "entry" : "entries"}`}
      </span>
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-1.5">
          <label htmlFor={sizeId}>Rows:</label>
          <div className="relative inline-flex items-center">
            <select
              id={sizeId}
              value={pageSize}
              onChange={(e) => onPageSize(Number(e.target.value))}
              className="cursor-pointer appearance-none rounded-md border border-border-strong bg-surface py-1 pl-2.5 pr-6 text-xs font-medium text-foreground focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/30"
            >
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size} / page
                </option>
              ))}
            </select>
            <MaterialSymbol
              name={ms.expand_more}
              size={14}
              className="pointer-events-none absolute right-1.5 text-muted-foreground"
            />
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => onPage(page - 1)}
            className={PAGER_BUTTON}
          >
            <MaterialSymbol name={ms.chevron_left} size={14} />
          </button>
          {pageWindow(page, pageCount).map((n, i) =>
            n === null ? (
              <span key={`gap-${i}`} aria-hidden className="px-1">
                …
              </span>
            ) : (
              <button
                key={n}
                type="button"
                aria-label={`Page ${n}`}
                aria-current={n === page ? "page" : undefined}
                onClick={() => onPage(n)}
                className={cn(
                  PAGER_BUTTON,
                  "tabular-nums",
                  n === page
                    ? "border-transparent bg-accent-tint font-semibold text-accent hover:bg-accent-tint"
                    : "font-medium",
                )}
              >
                {n}
              </button>
            ),
          )}
          <button
            type="button"
            aria-label="Next page"
            disabled={page >= pageCount}
            onClick={() => onPage(page + 1)}
            className={PAGER_BUTTON}
          >
            <MaterialSymbol name={ms.chevron_right} size={14} />
          </button>
        </div>
      </div>
    </nav>
  );
}
