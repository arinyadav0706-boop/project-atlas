import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { PillSelect } from "@/shared/components/settings/settings-parts";
import { cn } from "@/shared/lib/utils";

// Pieces the Stitch 24 admin sections share (ADR-0080). Colours are Stitch's;
// where its words fell under 4.5:1 the nearest passing shade of the same hue
// stands in (UI-73 a).

/** Stitch 24's 40px pill field: #E8EAED edge, 14px. */
export const ADMIN_FIELD =
  "h-10 w-full rounded-full border border-[#E8EAED] bg-surface px-4 text-sm text-[#0B0D12] outline-none placeholder:text-[#5F6672] focus-visible:border-[#2F7EDA] focus-visible:ring-2 focus-visible:ring-focus/30 aria-[invalid=true]:border-[#E8706E] dark:border-border dark:text-foreground dark:placeholder:text-muted-foreground";

export const ADMIN_LABEL = "text-[13px] font-medium text-[#2E3440] dark:text-foreground-soft";

/** A refusal under a field: Stitch 24c's error icon and #C2413F words. */
export function FieldError({ message, id }: { message?: string; id?: string }) {
  if (!message) return null;
  return (
    <p
      id={id}
      role="alert"
      className="mt-1.5 flex items-center gap-1.5 text-xs text-[#C2413F] dark:text-danger-text"
    >
      <MaterialSymbol name={ms.error} size={15} className="text-[#E8706E] dark:text-danger-text" />
      <span>{message}</span>
    </p>
  );
}

export type AdminPillTone = "green" | "grey" | "orange" | "violet";

const TONE: Record<AdminPillTone, string> = {
  // #2B8A3E on #EBFBEE is 4.07:1 → #218237.
  green: "bg-[#EBFBEE] text-[#218237] dark:bg-success-tint dark:text-success-ink",
  grey: "bg-[#F1F3F5] text-[#5F6672] dark:bg-muted dark:text-muted-foreground",
  // #D9480F on #FFF4E6 is 3.96:1 → #CC3F00.
  orange: "bg-[#FFF4E6] text-[#CC3F00] dark:bg-cat-orange-tint dark:text-cat-orange-ink",
  // #7950F2 on #F3F0FF is 4.41:1 → #784EF0.
  violet: "bg-[#F3F0FF] text-[#784EF0] dark:bg-cat-violet-tint dark:text-cat-violet-ink",
};

/** Active / Deactivated / Invited / Admin: 12px/500 on a tint. */
export function AdminPill({
  tone,
  children,
  className,
}: {
  tone: AdminPillTone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium",
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Stitch 24b–24e's toolbar search: a 34–36px grey pill with the glass. */
export function SearchPill({
  className,
  inputClassName,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { inputClassName?: string }) {
  return (
    <span className={cn("relative flex w-60 items-center", className)}>
      <MaterialSymbol
        name={ms.search}
        size={17}
        className="pointer-events-none absolute left-3 text-[#5F6672] dark:text-muted-foreground"
      />
      <input
        type="text"
        {...props}
        className={cn(
          "h-[34px] w-full rounded-full border border-[#E8EAED] bg-[#F8F9FA] pl-9 pr-3 text-[13px] text-[#0B0D12] outline-none placeholder:text-[#5F6672] focus-visible:border-[#2F7EDA] focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border dark:bg-surface-sunken dark:text-foreground dark:placeholder:text-muted-foreground",
          inputClassName,
        )}
      />
    </span>
  );
}

/** "Invite user" / "+ New team": Stitch's gradient pill, solid #2373CF so the white label passes. */
export const ADMIN_PRIMARY =
  "inline-flex h-[34px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#2373CF] px-4 text-[13px] font-semibold text-white shadow-[0_1px_2px_rgba(16,24,40,0.08)] transition-colors hover:bg-[#1F63B8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";

/** The list card: white, #E8EAED, radius 14. */
export const LIST_CARD =
  "overflow-hidden rounded-[14px] border border-[#E8EAED] bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-border";

/** The table head row: 40px, #F8F9FA, 12px/600 uppercase. */
export const HEAD_ROW =
  "h-10 border-b border-[#E8EAED] bg-[#F8F9FA] text-left text-xs font-semibold uppercase text-[#5F6672] dark:border-border dark:bg-surface-sunken dark:text-muted-foreground";

/** A 56px body row with the #E8EAED rule. */
export const BODY_ROW = "h-14 border-b border-[#E8EAED] last:border-b-0 dark:border-border";

/**
 * Stitch 24b/25d's filter pill: "Role: All" ▾. In force it turns blue and
 * trades its caret for a clear × (25e). #2F7EDA words on #EAF3FD are 4.06:1,
 * so they sit at the passing #1C6EC9.
 */
export function FilterPill({
  label,
  value,
  options,
  onChange,
  clearable = false,
  className,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  /** 25e: blue in force, with a ×. 24b keeps the plain pill. */
  clearable?: boolean;
  className?: string;
}) {
  // A native select under Stitch's pill, so the choice keeps the platform's
  // keyboard and screen-reader behaviour.
  const on = clearable && value !== "";
  const current = options.find((o) => o.value === value)?.label ?? "All";
  return (
    <span className={cn("relative inline-flex items-center", className)}>
      {/* A select is as wide as its longest option; Stitch's pill fits the
          chosen one, so a hidden copy of that label sets the width. */}
      <span
        aria-hidden
        className="invisible h-[34px] whitespace-nowrap border pl-3.5 pr-8 text-[13px] font-semibold leading-[32px]"
      >
        {label}: {current}
      </span>
      <PillSelect
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        icon={ms.arrow_drop_down}
        className="absolute inset-0"
        iconClassName={cn("right-3 text-[#5F6672] dark:text-muted-foreground", on && "invisible")}
        selectClassName={cn(
          "h-[34px] min-w-0 border pl-3.5 pr-8 text-[13px]",
          on
            ? "border-[#BBD8FB] bg-[#EAF3FD] font-semibold text-[#1C6EC9] dark:border-primary/40 dark:bg-accent-tint dark:text-primary-ink"
            : "border-[#E8EAED] bg-surface font-medium text-[#2E3440] hover:bg-[#F8F9FA] dark:border-border dark:text-foreground-soft dark:hover:bg-muted",
        )}
      >
        <option value="">{label}: All</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {label}: {o.label}
          </option>
        ))}
      </PillSelect>
      {on && (
        <button
          type="button"
          aria-label={`Clear ${label.toLowerCase()} filter`}
          onClick={() => onChange("")}
          className="absolute right-2 flex size-5 items-center justify-center rounded-full text-[#1C6EC9] hover:bg-[#D6E7FB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink dark:hover:bg-muted"
        >
          <MaterialSymbol name={ms.close} size={16} />
        </button>
      )}
    </span>
  );
}

/** Stitch 25's KPI tile: white, #E8EAED, radius 14, 20px in, a tinted 40px icon. */
export function StatTile({
  icon,
  tint,
  label,
  value,
  note,
  className,
  style,
  pressed,
  onClick,
}: {
  icon: MaterialSymbolName;
  /** The icon tile's background and ink. */
  tint: string;
  label: string;
  value: number;
  /** Stitch 30's small line under the number ("in 4 categories"). */
  note?: string;
  className?: string;
  style?: React.CSSProperties;
  /** A filter tile: set when it's the one in force. */
  pressed?: boolean;
  onClick?: () => void;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      {...(onClick ? { type: "button" as const, onClick, "aria-pressed": pressed } : {})}
      style={style}
      className={cn(
        "flex items-center gap-3.5 rounded-[14px] border border-[#E8EAED] bg-surface p-5 text-left shadow-[0_1px_2px_rgba(11,13,18,0.02)] dark:border-border",
        onClick && "transition-colors hover:bg-[#F8F9FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:hover:bg-muted/50",
        pressed && "border-[#2F7EDA] ring-1 ring-[#2F7EDA] dark:border-primary-ink dark:ring-primary-ink",
        className,
      )}
    >
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", tint)}>
        <MaterialSymbol name={icon} size={20} />
      </span>
      <span>
        <span className="mb-0.5 block text-xs font-medium text-[#5F6672] dark:text-muted-foreground">{label}</span>
        <span className="block text-[22px] font-semibold leading-[1.2] tabular-nums text-[#0B0D12] dark:text-foreground">
          {value.toLocaleString("en-US")}
        </span>
        {note && (
          <span className="mt-0.5 block text-xs text-[#5F6672] dark:text-muted-foreground">{note}</span>
        )}
      </span>
    </Tag>
  );
}

/** Stitch 25's 40×22 switch with an 18px thumb, #2F7EDA on, #D1D5DB off. */
export function AdminSwitch({
  checked,
  onCheckedChange,
  disabled,
  label,
  className,
}: {
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "inline-flex h-[22px] w-10 shrink-0 items-center rounded-full p-0.5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none",
        // The off track is #D1D5DB in Stitch; the 3:1 control-off token in dark.
        checked ? "bg-[#2F7EDA] dark:bg-brand" : "bg-[#D1D5DB] dark:bg-control-off",
        className,
      )}
    >
      <span
        className={cn(
          "block size-[18px] rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.15)] transition-transform duration-150 motion-reduce:transition-none",
          checked ? "translate-x-[18px]" : "translate-x-0",
        )}
      />
    </button>
  );
}

/** A grey 12px chip (owner, events to tick, options). */
export function GreyChip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-block whitespace-nowrap rounded-full bg-[#F1F3F5] px-2.5 py-0.5 text-xs font-medium text-[#2E3440] dark:bg-muted dark:text-foreground-soft",
        className,
      )}
    >
      {children}
    </span>
  );
}
