import Link from "next/link";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";
import type { TimesheetStatusDto } from "@/features/timesheets/types/timesheet.types";

// Pieces the Approvals inbox (29, 29e, 29f) and Team (29d, 29h) share, ported
// from Stitch 29. Every text pair below was checked against WCAG 2.x 4.5:1;
// where Stitch's own shade failed, the nearest passing one of the same hue
// stands in (scratchpad a11y/wcag.py nearest_true) and is named in a comment.

/** The white 14px card under the tables and the empty block. */
export const CARD =
  "overflow-hidden rounded-[14px] border border-[#E8EAED] bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-border";

/** The 40px head row: #F8F9FA, 12px/600 uppercase, 0.04em. */
export const HEAD =
  "h-10 border-b border-[#E8EAED] bg-[#F8F9FA] text-left text-xs font-semibold uppercase tracking-[0.04em] text-[#5F6672] dark:border-border dark:bg-surface-sunken dark:text-muted-foreground";

/** Stitch's 34px white filter pill and 36px outline control. */
export const PILL =
  "inline-flex h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E8EAED] bg-surface px-3 text-[13px] font-medium text-[#2E3440] transition-colors hover:bg-[#F8F9FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50 dark:border-border dark:text-foreground-soft dark:hover:bg-muted";

const CHIP = "inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold leading-none";

export type ChipTone = "grey" | "amber" | "blue" | "coral" | "green" | "umber";

const TONES: Record<ChipTone, string> = {
  grey: "bg-[#F1F3F5] text-[#5F6672] dark:bg-muted dark:text-muted-foreground",
  amber: "bg-[#FFF4DB] text-[#8A5A00] dark:bg-[#3A2A10] dark:text-[#F5C26B]",
  blue: "bg-[#EAF2FD] text-[#1C64C8] dark:bg-accent-tint dark:text-primary-ink",
  coral: "bg-[#FDECEA] text-[#C0392B] dark:bg-danger-tint dark:text-[#F4A3A1]",
  green: "bg-[#E9F7EC] text-[#1E7B34] dark:bg-success-tint dark:text-[#7FD98F]",
  umber: "bg-[#F6EDE6] text-[#7A4E2D] dark:bg-[#33272A] dark:text-[#D9B8B3]",
};

export function Chip({ tone, children }: { tone: ChipTone; children: React.ReactNode }) {
  return <span className={cn(CHIP, TONES[tone])}>{children}</span>;
}

/** Late / Overdue (coral) and Resubmitted (blue): white with a 1px edge. */
export function OutlineChip({ tone, children }: { tone: "coral" | "blue"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        CHIP,
        "border bg-surface",
        tone === "coral"
          ? "border-[#E5484D] text-[#C0392B] dark:text-[#F4A3A1]"
          : "border-[#2F7EDA] text-[#1C64C8] dark:border-primary dark:text-primary-ink",
      )}
    >
      {children}
    </span>
  );
}

export function StatusChip({ status, autoApproved = false }: { status: "NOT_STARTED" | TimesheetStatusDto; autoApproved?: boolean }) {
  switch (status) {
    case "NOT_STARTED":
      return <Chip tone="grey">Not started</Chip>;
    case "DRAFT":
      return <Chip tone="amber">Draft</Chip>;
    case "SUBMITTED":
      return <Chip tone="blue">Submitted</Chip>;
    case "RETURNED":
      return <Chip tone="coral">Returned</Chip>;
    case "APPROVED":
      return <Chip tone="green">{autoApproved ? "Approved automatically" : "Approved"}</Chip>;
  }
}

/**
 * Logged over expected. Over plan, the hours turn coral and bold and the
 * expected greys (29, 29d). Otherwise the inbox (29, 29f) prints the pair in
 * one ink, while Team (29d) bolds the hours and greys the expected.
 */
export function LoggedOverExpected({
  logged,
  expected,
  over,
  variant = "inbox",
}: {
  logged: string;
  expected: string | null;
  over: boolean;
  variant?: "inbox" | "team";
}) {
  const split = over || variant === "team";
  return (
    <span className="whitespace-nowrap text-[13px]">
      <span
        className={cn(
          over
            ? "font-semibold text-[#C0392B] dark:text-[#F4A3A1]"
            : cn(variant === "team" ? "font-semibold" : "font-medium", "text-[#0B0D12] dark:text-foreground"),
        )}
      >
        {logged}
      </span>
      {expected !== null && (
        <span className={split ? "text-[#5F6672] dark:text-muted-foreground" : "font-medium text-[#0B0D12] dark:text-foreground"}>
          {" "}
          / {expected}
        </span>
      )}
    </span>
  );
}

/**
 * Stitch 29's KPI tile: 96px, a 40px tinted icon, the label, the number and a
 * quiet note. Team's five tiles (29d) are 88px and filter the table.
 */
export function KpiTile({
  icon,
  tint,
  label,
  value,
  note,
  noteTone = "quiet",
  pressed,
  onClick,
  className,
}: {
  icon: MaterialSymbolName;
  tint: string;
  label: string;
  value: string;
  note?: string;
  noteTone?: "quiet" | "coral";
  /** A filter tile: set when it's the one in force. */
  pressed?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  const body = (
    <>
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-[10px]", tint)}>
        <MaterialSymbol name={icon} size={20} />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5 text-left">
        <span className="whitespace-nowrap text-xs font-medium text-[#5F6672] dark:text-muted-foreground">{label}</span>
        <span className="flex items-baseline gap-2">
          <span
            className={cn(
              "font-semibold leading-[1.2] tabular-nums text-[#0B0D12] dark:text-foreground",
              onClick ? "text-xl" : "text-[22px]",
            )}
          >
            {value}
          </span>
          {note && (
            <span
              className={cn(
                "whitespace-nowrap tabular-nums",
                noteTone === "coral"
                  ? "text-[11px] font-semibold text-[#C0392B] dark:text-[#F4A3A1]"
                  : "text-xs text-[#5F6672] dark:text-muted-foreground",
              )}
            >
              {note}
            </span>
          )}
        </span>
      </span>
    </>
  );
  const frame =
    "flex items-center gap-3.5 rounded-[14px] border bg-surface px-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-border";
  if (!onClick) return <div className={cn(frame, "h-24 border-[#E8EAED]", className)}>{body}</div>;
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        frame,
        "h-[88px] gap-3 px-4 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 motion-reduce:transition-none",
        // Stitch's 2px edge, drawn inside so the tile doesn't grow.
        pressed
          ? "border-[#2F7EDA] ring-1 ring-inset ring-[#2F7EDA] dark:border-primary dark:ring-primary"
          : "border-[#E8EAED] hover:border-[#D0D5DD]",
        className,
      )}
    >
      {body}
    </button>
  );
}

/** 29e: the "all caught up" block, reused by a Team search that finds nobody. */
export function EmptyBlock({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: { label: string; href?: string; onClick?: () => void };
}) {
  const link =
    "mt-1 text-sm font-medium text-[#2777D2] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink";
  return (
    <div className={cn(CARD, "flex h-80 flex-col items-center justify-center gap-2.5 p-6 text-center")}>
      <span className="mb-1 flex size-14 items-center justify-center rounded-full bg-[#E9F7EC] text-[#40C057] dark:bg-success-tint dark:text-[#7FD98F]">
        <MaterialSymbol name={ms.check_circle_fill1} size={28} />
      </span>
      <p className="text-lg font-semibold text-[#0B0D12] dark:text-foreground">{title}</p>
      <p className="text-sm text-[#5F6672] dark:text-muted-foreground">{body}</p>
      {action &&
        (action.href ? (
          <Link href={action.href} className={link}>
            {action.label}
          </Link>
        ) : (
          <button type="button" onClick={action.onClick} className={link}>
            {action.label}
          </button>
        ))}
    </div>
  );
}

/** Stitch's 16px checkbox: a #C4C9D0 edge, #2F7EDA with a white tick when on. */
export function TickBox({
  checked,
  indeterminate = false,
  onChange,
  label,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={checked}
      ref={(el) => {
        if (el) el.indeterminate = indeterminate;
      }}
      onChange={onChange}
      onClick={(e) => e.stopPropagation()}
      className="size-4 cursor-pointer appearance-none rounded border-[1.5px] border-[#C4C9D0] bg-surface bg-center bg-no-repeat align-middle checked:border-[#2F7EDA] checked:bg-[#2F7EDA] checked:bg-[url('data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20viewBox%3D%220%200%2016%2016%22%3E%3Cpath%20d%3D%22M4%208.5l2.5%202.5L12%205.5%22%20fill%3D%22none%22%20stroke%3D%22white%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22/%3E%3C/svg%3E')] indeterminate:border-[#2F7EDA] indeterminate:bg-[#2F7EDA] indeterminate:bg-[url('data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20viewBox%3D%220%200%2016%2016%22%3E%3Cpath%20d%3D%22M4.5%208h7%22%20stroke%3D%22white%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22/%3E%3C/svg%3E')] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-1 dark:border-border-strong"
    />
  );
}
