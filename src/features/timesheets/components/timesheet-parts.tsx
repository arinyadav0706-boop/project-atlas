"use client";

import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { deadlineLabel, dateTimeLabel, minutesLabel, percent } from "@/features/timesheets/lib/format";
import { cn } from "@/shared/lib/utils";
import { useIsClient } from "@/features/timesheets/hooks/use-is-client";
import type { TimesheetApprovalDto, TimesheetWeekDto } from "@/features/timesheets/types/timesheet.types";

// Header facts shared by the owner's screen and the approver's view, ported
// from Stitch 21 (docs/05_UI/stitch/21-timesheets, ADR-0075). Colours are
// Stitch's; where a pair fails WCAG the shade is the computed nearest that
// passes (UI-48), so a few hexes differ from the HTML by a step.

// Stitch's 36px outline pill (week controls, footer actions).
export const OUTLINE =
  "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-background px-3.5 text-[13px] font-medium text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-[#9AA0A6]";
// The 38px primary: Stitch's gradient, started at #2B74D1 so white passes (UI-48).
export const PRIMARY =
  "inline-flex h-[38px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-action-stitch px-5 text-[13px] font-semibold text-white shadow-[0_1px_2px_rgba(16,24,40,0.08)] transition hover:bg-action-stitch-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70";
// Stitch's disabled primary (21b "Fix issues to submit", 21d/21e "Edit timesheet").
export const PRIMARY_OFF =
  "inline-flex h-[38px] shrink-0 cursor-not-allowed items-center justify-center whitespace-nowrap rounded-full border border-line bg-muted px-5 text-[13px] font-semibold text-[#9AA0A6]";
// Stitch's white 16px popover (row menu, Add row menu, panels).
export const POPOVER =
  "rounded-2xl border border-line bg-popover p-1.5 shadow-[0_8px_24px_rgba(16,24,40,0.10)]";
export const MENU_ITEM =
  "cursor-pointer rounded-[10px] px-3 py-2 text-[13px] font-medium text-foreground-soft outline-none data-[highlighted]:bg-accent-tint data-[highlighted]:text-[#266DC9] dark:data-[highlighted]:text-primary-ink data-[disabled]:pointer-events-none data-[disabled]:opacity-40";
// Stitch's 28px dialog card (21g, 21g2, 21i).
export const DIALOG =
  "flex max-w-none flex-col gap-4 rounded-[28px] border-0 bg-popover p-6 shadow-[0_24px_48px_rgba(16,24,40,0.16)]";
export const DIALOG_TITLE = "text-[18px] font-semibold leading-normal tracking-[-0.01em] text-foreground";
export const DIALOG_BUTTON =
  "inline-flex h-[38px] items-center justify-center rounded-full border border-line bg-background px-4 text-[13px] font-medium text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

// The projects an activity row can be tagged with (Stitch 21g2 shows the key).
export type ProjectOption = { id: string; key: string; name: string };

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

const CHIP = "inline-flex items-center gap-1 rounded-full px-2.5 py-[3px] text-[12px] font-semibold";

export function StatusChips({ week }: { week: TimesheetWeekDto }) {
  const pill = {
    DRAFT: <span className={cn(CHIP, "bg-[#FDF3E3] text-[#9A5B0B] dark:bg-[#3A2A10] dark:text-[#F5C26B]")}>Draft</span>,
    SUBMITTED: <span className={cn(CHIP, "bg-accent-tint text-[#266DC9] dark:text-primary-ink")}>Submitted</span>,
    RETURNED: <span className={cn(CHIP, "bg-danger-tint text-[#C1413F] dark:text-[#F4A3A1]")}>Returned</span>,
    APPROVED: (
      <span className={cn(CHIP, "bg-success-tint text-[#218237] dark:text-[#7FD98F]")}>
        {week.autoApproved ? "Approved automatically" : "Approved"}
      </span>
    ),
  }[week.status];
  return (
    <>
      {pill}
      {week.locked && (
        <span className={cn(CHIP, "bg-[#F5EEED] text-[#845C58] dark:bg-[#33272A] dark:text-[#D9B8B3]")}>
          <MaterialSymbol name={ms.lock} size={13} />
          Locked
        </span>
      )}
      {/* Not drawn in Stitch; the brief's outline chip. */}
      {week.submittedLate && week.status !== "DRAFT" && (
        <span className={cn(CHIP, "border border-line font-medium text-muted-foreground")}>Submitted late</span>
      )}
    </>
  );
}

// The page header: module tile, title, status chips; the review view puts
// "Timesheets / Review" above it (21h).
export function PageHeader({
  title,
  week,
  breadcrumb,
  children,
}: {
  title: string;
  week: TimesheetWeekDto;
  breadcrumb?: React.ReactNode;
  children: React.ReactNode;
}) {
  const head = (
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#E6F5F4] text-[#1A9C95] dark:bg-[color-mix(in_srgb,#1A9C95_18%,transparent)] dark:text-[#5CCFC8]">
        <MaterialSymbol name={ms.schedule} size={22} />
      </div>
      <h1 className="truncate text-[22px] font-semibold tracking-[-0.01em] text-foreground">{title}</h1>
      <StatusChips week={week} />
    </div>
  );
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-3">
      {breadcrumb ? (
        <div className="flex min-w-0 flex-col gap-1">
          <nav aria-label="Breadcrumb" className="text-[12px] font-medium text-muted-foreground">
            {breadcrumb}
          </nav>
          {head}
        </div>
      ) : (
        head
      )}
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

// BR-14: the basis and the caveat are part of the number.
export function HrHint({ week }: { week: TimesheetWeekDto }) {
  if (week.hrConnected) return null;
  const days = week.days.filter((d) => d.kind !== "WEEKEND").length;
  return (
    <div
      role="note"
      className="flex items-center justify-between rounded-xl bg-accent-tint px-4 py-2.5 text-[13px] text-foreground-soft"
    >
      <div className="flex items-center gap-2">
        <MaterialSymbol name={ms.info} size={18} className="text-brand" />
        <span>
          Leave &amp; holidays aren&apos;t synced from HR (HROne). Expected hours are calculated for a full working week (
          {days} {days === 1 ? "day" : "days"}).
        </span>
      </div>
      {/* The HR integration screen is later (TS-7). Rather than a link that
          goes nowhere, it says so. */}
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="ml-3 whitespace-nowrap rounded-md font-semibold text-[#266DC9] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:text-primary-ink"
          >
            Integrate HR →
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className={cn("w-72 p-4 text-[13px]", POPOVER)}>
          <p className="font-semibold text-foreground">HROne integration is coming soon</p>
          <p className="mt-1 text-muted-foreground">
            Once connected, holidays and approved leave come off your expected hours automatically. Until then, expected
            hours assume a full working week.
          </p>
        </PopoverContent>
      </Popover>
    </div>
  );
}

const LABEL = "text-[12px] font-medium text-muted-foreground";
const VALUE = "text-[13px] font-medium text-foreground";

const DECISION_WORD = { APPROVED: "Approved", RETURNED: "Returned", PENDING: "Waiting", SKIPPED: "Not needed" } as const;

// One approver as Stitch draws them: initials, name, then the decision (21c
// returned, 21d approved with its time, 21e/21h waiting as a grey pill).
function ApproverChip({ approval, isClient }: { approval: TimesheetApprovalDto; isClient: boolean }) {
  const { status } = approval;
  const avatar = {
    APPROVED: "size-[22px] bg-success-tint text-[#218237] dark:text-[#7FD98F]",
    RETURNED: "size-5 bg-accent-tint text-[#1C6EC9] dark:text-primary-ink",
    PENDING: "size-5 bg-solid-blue text-white",
    SKIPPED: "size-5 bg-muted text-muted-foreground",
  }[status];
  return (
    <div className={cn("flex items-center", status === "RETURNED" ? "gap-1.5" : "gap-2")}>
      <span className={cn("inline-flex shrink-0 items-center justify-center rounded-full text-[10px] font-semibold", avatar)}>
        {initials(approval.approver.name)}
      </span>
      <span className={VALUE}>{approval.approver.name}</span>
      {status === "PENDING" || status === "SKIPPED" ? (
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
          {DECISION_WORD[status]}
        </span>
      ) : (
        <span
          className={cn(
            "text-[12px] font-semibold",
            status === "APPROVED" ? "text-[#218237] dark:text-[#7FD98F]" : "text-danger-text dark:text-[#F4A3A1]",
          )}
        >
          {DECISION_WORD[status]}
        </span>
      )}
      {status === "APPROVED" && approval.decidedAt && isClient && (
        <span className="text-[12px] tabular-nums text-muted-foreground">{dateTimeLabel(approval.decidedAt)}</span>
      )}
      {approval.project && <span className="text-[12px] text-muted-foreground">· {approval.project.name}</span>}
    </div>
  );
}


// The info row under the header (21, 21c–21e): approvers, and while the week
// is still open, the deadline.
export function ApproversAndDeadline({ week }: { week: TimesheetWeekDto }) {
  const isClient = useIsClient();
  const deadline = isClient ? deadlineLabel(week.dueAt) : null;
  // Once the deadline is counted in hours the chip turns coral (21c "due in 1 hour").
  const soon = Boolean(deadline && /hours?$/.test(deadline.relative));
  const showDeadline = week.status === "DRAFT" || week.status === "RETURNED";
  const decided = week.approvals.length > 0;

  return (
    <div className="flex flex-wrap items-center gap-x-10 gap-y-2 px-1 py-0.5">
      <div className={cn("flex flex-col", decided ? "gap-1" : "gap-0.5")}>
        <span className={LABEL}>Approvers</span>
        {decided ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {week.approvals.map((a, i) => (
              <ApproverChip key={`${a.approver.id}-${i}`} approval={a} isClient={isClient} />
            ))}
          </div>
        ) : (
          <span className={VALUE}>{week.autoApproved ? "No other approver was available" : "Chosen when you submit"}</span>
        )}
      </div>
      {showDeadline && (
        <div className="flex flex-col gap-0.5">
          <span className={LABEL}>Deadline</span>
          <div className="flex min-h-5 items-center gap-2">
            {deadline && (
              <>
                <span className={cn(VALUE, "tabular-nums")}>{deadline.when}</span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                    deadline.overdue || soon
                      ? "bg-danger-tint text-[#C1413F] dark:text-[#F4A3A1]"
                      : "bg-[#FDF3E3] text-[#9A5B0B] dark:bg-[#3A2A10] dark:text-[#F5C26B]",
                  )}
                >
                  {deadline.relative}
                </span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// The approver's info row (21h, 21i): when it was submitted, and who decides.
export function ReviewInfo({ week }: { week: TimesheetWeekDto }) {
  const isClient = useIsClient();
  const decided = week.approvals.some((a) => a.status !== "PENDING");
  return (
    <div className="flex flex-wrap items-center gap-x-10 gap-y-2 px-1 py-0.5">
      {week.status === "SUBMITTED" && week.submittedAt && (
        <div className="flex flex-col gap-0.5">
          <span className={LABEL}>Submitted</span>
          <span className={cn(VALUE, "tabular-nums")}>{isClient ? dateTimeLabel(week.submittedAt) : " "}</span>
        </div>
      )}
      {week.approvals.length > 0 && (
        <div className="flex flex-col gap-0.5">
          <span className={LABEL}>{week.approvals.length === 1 ? "Approver" : "Approvers"}</span>
          {decided ? (
            week.approvals.map((a, i) => (
              <span key={`${a.approver.id}-${i}`} className={cn(VALUE, "tabular-nums")}>
                {[
                  a.approver.name,
                  DECISION_WORD[a.status],
                  a.decidedAt && isClient ? dateTimeLabel(a.decidedAt) : null,
                  a.project?.name,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            ))
          ) : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {week.approvals.map((a, i) => (
                <ApproverChip key={`${a.approver.id}-${i}`} approval={a} isClient={isClient} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const TILE = "rounded-[14px] border border-line bg-background p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]";
const TILE_ICON = "flex shrink-0 items-center justify-center rounded-[10px]";
const TILE_VALUE = "text-[20px] font-semibold tabular-nums text-foreground";

// The KPI strip (BR-16): Logged against expected, Billable, Non-billable.
// `compact` is 21b's narrower strip beside the submit panel.
export function SummaryTiles({ week, compact = false }: { week: TimesheetWeekDto; compact?: boolean }) {
  const { loggedMinutes, expectedMinutes, expectedToDateMinutes, billableMinutes, nonBillableMinutes } = week.totals;
  // Mid-week, "expected" alone makes Wednesday look behind (36 BR-8, audit T-1).
  const midWeek = expectedToDateMinutes < expectedMinutes;
  // A project-only approver sees some lines of the week: against the whole
  // week's expected they would read as a shortfall that isn't one (T-10).
  const partial = week.projectLinesOnly;
  const ratio = expectedMinutes > 0 ? loggedMinutes / expectedMinutes : 0;
  const over = ratio > 1;
  const icon = compact ? "size-8" : "size-10";
  return (
    <div className="grid grid-cols-3 gap-4">
      <div className={cn(TILE, "flex flex-col gap-3")}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <div className={cn(TILE_ICON, icon, "bg-accent-tint text-brand")}>
              <MaterialSymbol name={ms.schedule_fill1_opsz20} size={20} />
            </div>
            <div className="flex min-w-0 flex-col">
              <span className={LABEL}>Logged</span>
              <div className={cn("flex tabular-nums", compact ? "flex-col gap-0.5 whitespace-nowrap" : "items-baseline gap-1.5")}>
                <span className={TILE_VALUE}>{minutesLabel(loggedMinutes)}</span>
                <span className="text-[13px] text-muted-foreground">
                  {partial ? (
                    "on your projects only"
                  ) : (
                    <>
                      / {minutesLabel(expectedMinutes)} expected
                      {midWeek && <span className="whitespace-nowrap"> · {minutesLabel(expectedToDateMinutes)} to date</span>}
                    </>
                  )}
                </span>
              </div>
            </div>
          </div>
          {!partial && (
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-[12px] font-semibold tabular-nums",
                over ? "bg-danger-tint text-[#C1413F] dark:text-[#F4A3A1]" : "bg-accent-tint text-[#1C6EC9] dark:text-primary-ink",
              )}
            >
              {percent(loggedMinutes, expectedMinutes)}
              {over && <span className="sr-only"> — over expected</span>}
            </span>
          )}
        </div>
        {!partial && (
          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label="Logged against expected"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(100, Math.round(ratio * 100))}
          >
            <div
              className={cn(
                "h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none",
                over ? "bg-[#DE6766]" : "bg-brand",
              )}
              style={{ width: `${Math.min(100, ratio * 100)}%` }}
            />
          </div>
        )}
      </div>
      <div className={cn(TILE, "flex items-center gap-3")}>
        <div className={cn(TILE_ICON, icon, "bg-success-tint text-[#18A53D] dark:text-[#69DB7C]")}>
          <MaterialSymbol name={ms.attach_money_fill1} size={20} />
        </div>
        <div className="flex flex-col">
          <span className={LABEL}>Billable</span>
          <span className={TILE_VALUE}>{minutesLabel(billableMinutes)}</span>
        </div>
      </div>
      <div className={cn(TILE, "flex items-center gap-3")}>
        <div className={cn(TILE_ICON, icon, "bg-warning-tint text-[#EF6200] dark:text-[#FF9F5A]")}>
          <MaterialSymbol name={ms.work_outline_fill1} size={20} />
        </div>
        <div className="flex flex-col">
          <span className={LABEL}>Non-billable</span>
          <span className={TILE_VALUE}>{minutesLabel(nonBillableMinutes)}</span>
        </div>
      </div>
    </div>
  );
}

// Stitch's dark hover label (21d, 21e): shown on hover, and read out with the
// button it describes.
export function HoverTip({ id, text, children }: { id: string; text: string; children: React.ReactNode }) {
  return (
    <div className="group relative inline-flex items-center">
      <div
        id={id}
        role="tooltip"
        className="pointer-events-none absolute right-full mr-2 whitespace-nowrap rounded-lg bg-[#1F242D] px-2.5 py-1.5 text-[12px] font-medium text-white opacity-0 shadow-[0_4px_12px_rgba(16,24,40,0.16)] transition-opacity duration-150 group-hover:opacity-100"
      >
        {text}
        <span
          aria-hidden
          className="absolute left-full top-1/2 size-0 -translate-y-1/2 border-y-[5px] border-l-[5px] border-y-transparent border-l-[#1F242D]"
        />
      </div>
      {children}
    </div>
  );
}
