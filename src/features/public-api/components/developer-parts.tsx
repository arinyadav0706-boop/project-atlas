"use client";

import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { CopyPill } from "@/shared/components/ui/copy-pill";
import { cn } from "@/shared/lib/utils";
import { scopeTone, type ScopeTone } from "@/features/public-api/lib/developer-display";
import type { ApiScope, WebhookDeliveryStatusDto } from "@/features/public-api/types/public-api.types";

// Pieces the Developer page's cards and dialogs share (Stitch 26–26g,
// ADR-0082). Colours are Stitch's; where its words fell under 4.5:1 the
// nearest passing shade of the same hue stands in (UI-75 a).

export const INK = "text-[#0B0D12] dark:text-foreground";
export const MUTED = "text-[#5F6672] dark:text-muted-foreground";
export const SOFT = "text-[#2E3440] dark:text-foreground-soft";

/** A card: white, #E8EAED, radius 14, 20px in. */
export const DEV_CARD =
  "flex flex-col rounded-[14px] border border-[#E8EAED] bg-surface p-5 shadow-[0_1px_2px_rgba(11,13,18,0.03)] dark:border-border";

/** The table frame inside a card. */
export const TABLE_FRAME = "overflow-hidden rounded-xl border border-[#E8EAED] dark:border-border";

/** A table's 40px head row: #F8F9FA, 12px/600 uppercase. */
export const HEAD_ROW =
  "h-10 border-b border-[#E8EAED] bg-[#F8F9FA] px-4 text-xs font-semibold uppercase text-[#5F6672] dark:border-border dark:bg-surface-sunken dark:text-muted-foreground";

/** "+ New token": Stitch's gradient pill, solid #2373CF so the white label passes. */
export const PRIMARY_PILL =
  "inline-flex h-[34px] shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-[#2373CF] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#1F63B8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";

/** A dialog's main action: Stitch's #276ECA (5.0:1 under white). */
export const DIALOG_PRIMARY =
  "inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-[#276ECA] px-[18px] text-[13px] font-semibold text-white transition-colors hover:bg-[#1F63B8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

/** A dialog's Cancel: a #E8EAED-edged pill. */
export const DIALOG_CANCEL =
  "inline-flex h-9 shrink-0 items-center justify-center rounded-full border border-[#E8EAED] px-4 text-[13px] font-semibold text-[#2E3440] transition-colors hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-60 dark:border-border dark:text-foreground dark:hover:bg-muted";

/** 26b/26c/26e: the 520–560px dialog, radius 28, 28px in. */
export const DIALOG_SHELL =
  "flex max-h-[92vh] max-w-none flex-col gap-5 overflow-y-auto rounded-[28px] border-0 bg-surface p-7 shadow-[0_24px_48px_rgba(11,13,18,0.16),0_4px_12px_rgba(11,13,18,0.06)]";

/** Stitch's overlay: #16181D at 24%. */
export const DIALOG_OVERLAY = "bg-[rgba(22,24,29,0.24)]";

/** The 32px round × in a dialog's corner. */
export const DIALOG_CLOSE =
  "flex size-8 shrink-0 items-center justify-center rounded-full text-[#5F6672] transition-colors hover:bg-[#F1F3F5] hover:text-[#0B0D12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground";

/** A 40px field: radius 12, #E8EAED edge. */
export const DIALOG_FIELD =
  "h-10 w-full rounded-xl border border-[#E8EAED] bg-surface px-3.5 text-[13px] text-[#0B0D12] outline-none placeholder:text-[#5F6672] focus-visible:border-[#2F7EDA] focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border dark:text-foreground dark:placeholder:text-muted-foreground";

export const DIALOG_LABEL = "block text-[13px] font-semibold text-[#0B0D12] dark:text-foreground";

/** Enter motion: fade and rise 8px on Stitch's ease-out; none under reduced motion. */
export const RISE =
  "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:fill-mode-backwards motion-safe:duration-300 motion-safe:ease-[cubic-bezier(.2,.8,.2,1)]";

/** The KPI strip's tile: a duotone 40px icon, a label and a number. */
export function KpiTile({
  icon,
  tint,
  label,
  value,
  of,
  style,
}: {
  icon: MaterialSymbolName;
  tint: string;
  label: string;
  value: number;
  /** "of 20": the cap the number counts toward. */
  of?: number;
  style?: React.CSSProperties;
}) {
  return (
    <div
      style={style}
      className={cn(
        "flex items-center gap-3.5 rounded-[14px] border border-[#E8EAED] bg-surface p-5 shadow-[0_1px_2px_rgba(11,13,18,0.03)] dark:border-border",
        RISE,
      )}
    >
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", tint)}>
        <MaterialSymbol name={icon} size={20} />
      </span>
      <div>
        <p className={cn("mb-0.5 text-xs font-medium", MUTED)}>{label}</p>
        <p className={cn("text-[22px] font-semibold leading-[1.2] tabular-nums", INK)}>
          {value}
          {of !== undefined && (
            <span className={cn("text-[13px] font-medium", MUTED)}> of {of}</span>
          )}
        </p>
      </div>
    </div>
  );
}

const SCOPE_TINT: Record<ScopeTone, string> = {
  // #2F7EDA on #EAF3FD is 3.66:1 → #1C6EC9.
  read: "bg-[#EAF3FD] text-[#1C6EC9] dark:bg-cat-blue-tint dark:text-cat-blue-ink",
  // #F76707 on #FFF4E6 is 2.8:1 → #BF4D00.
  write: "bg-[#FFF4E6] text-[#BF4D00] dark:bg-cat-orange-tint dark:text-cat-orange-ink",
  // #7950F2 on #F1EDFB is 4.3:1 → #764CEE.
  manage: "bg-[#F1EDFB] text-[#764CEE] dark:bg-cat-violet-tint dark:text-cat-violet-ink",
};

const CHIP = "whitespace-nowrap rounded-full px-[9px] py-[3px] font-mono text-[11px] font-medium";

export function ScopeChip({ scope }: { scope: ApiScope }) {
  return <span className={cn(CHIP, SCOPE_TINT[scopeTone(scope)])}>{scope}</span>;
}

/** Events share one neutral tint. */
export function EventChip({ event, className }: { event: string; className?: string }) {
  return (
    <span className={cn(CHIP, "bg-[#F1F3F5] text-[#2E3440] dark:bg-muted dark:text-foreground-soft", className)}>
      {event}
    </span>
  );
}

const STATUS: Record<WebhookDeliveryStatusDto, { label: string; tint: string }> = {
  // #2B8A3E on #EBFBEE is 4.07:1 → #218237.
  SUCCEEDED: {
    label: "Delivered",
    tint: "bg-[#EBFBEE] text-[#218237] dark:bg-success-tint dark:text-success-ink",
  },
  // Slow 2s pulse only while a retry is pending; none under reduced motion.
  PENDING: {
    label: "Retrying",
    tint: "bg-[#F1F3F5] text-[#5F6672] motion-safe:animate-[pulse_2s_ease-in-out_infinite] dark:bg-muted dark:text-muted-foreground",
  },
  // #E64980 on #FFF0F3 is 3.38:1 → #CD2F6B.
  FAILED: {
    label: "Failed",
    tint: "bg-[#FFF0F3] text-[#CD2F6B] dark:bg-danger-tint dark:text-danger-text",
  },
};

export function DeliveryStatusPill({ status }: { status: WebhookDeliveryStatusDto }) {
  const { label, tint } = STATUS[status];
  return (
    <span className={cn("inline-block rounded-full px-[9px] py-0.5 text-[11px] font-semibold", tint)}>
      {label}
    </span>
  );
}

/** The dark #16181D code surface with a white Copy pill. */
export function CodeBlock({
  value,
  label,
  children,
  className,
  codeClassName,
}: {
  /** What Copy puts on the clipboard. */
  value: string;
  /** For the accessible name: "Copy token". */
  label: string;
  /** What is drawn; defaults to the value. */
  children?: React.ReactNode;
  className?: string;
  codeClassName?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 bg-[#16181D] dark:bg-black/40 dark:ring-1 dark:ring-border",
        className,
      )}
    >
      <code
        className={cn(
          "min-w-0 whitespace-nowrap font-mono text-[13px] text-[#E6E8EC]",
          codeClassName,
        )}
      >
        {children ?? value}
      </code>
      <CopyPill
        value={value}
        label={label}
        className="h-[30px] bg-white text-[#0B0D12] hover:bg-[#F1F3F5]"
      />
    </div>
  );
}

/** 26b's checklist: one bordered row per option, its description under it. */
export function CheckList<T extends string>({
  name,
  options,
  selected,
  onChange,
  describe,
}: {
  name: string;
  options: readonly T[];
  selected: T[];
  onChange: (next: T[]) => void;
  describe: Record<T, string>;
}) {
  return (
    <div role="group" aria-label={name} className="flex flex-col gap-2">
      {options.map((option) => {
        const on = selected.includes(option);
        return (
          <label
            key={option}
            // Stitch 26b keeps a ticked row white; the checkbox carries the state.
            className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#E8EAED] bg-surface px-3 py-2.5 transition-colors hover:bg-[#F8F9FA] dark:border-border dark:hover:bg-muted"
          >
            <input
              type="checkbox"
              checked={on}
              onChange={() =>
                onChange(on ? selected.filter((s) => s !== option) : [...selected, option])
              }
              className="mt-0.5 size-4 shrink-0 cursor-pointer accent-[#276ECA]"
            />
            <span className="min-w-0">
              <span className={cn("block font-mono text-xs font-medium leading-[1.3]", INK)}>
                {option}
              </span>
              <span className={cn("mt-0.5 block text-xs leading-[1.3]", MUTED)}>
                {describe[option]}
              </span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** 26c/26e's amber never-again note. */
export function NeverAgainNote({ children, compact }: { children: React.ReactNode; compact?: boolean }) {
  return (
    <p
      className={cn(
        "flex gap-2.5 rounded-xl bg-[#FFF8EB] px-3.5 dark:bg-warning-tint",
        compact
          ? "items-center py-2.5 text-xs font-medium text-[#9A5B0B] dark:text-warning-ink"
          : "items-start py-3 text-[12.5px] leading-[1.45] text-[#92400E] dark:text-warning-ink",
      )}
    >
      <MaterialSymbol
        name={ms.warning}
        size={compact ? 16 : 18}
        className={cn(
          "shrink-0",
          compact ? "text-[#9A5B0B]" : "mt-px text-[#D97706]",
          "dark:text-warning-ink",
        )}
      />
      <span>{children}</span>
    </p>
  );
}
