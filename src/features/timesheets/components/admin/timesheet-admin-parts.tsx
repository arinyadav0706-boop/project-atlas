import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";
import type { BillableSetting } from "@/features/timesheets/types/timesheet-admin.types";

// Pieces Stitch 30's screens share. Colours are Stitch's; words under 4.5:1
// sit at the nearest passing shade of the same hue (UI-78).

/** 30b/30d/30f's field: 38–40px, radius 10, #E8EAED edge. */
export const PANEL_INPUT =
  "h-[38px] w-full rounded-[10px] border border-[#E8EAED] bg-surface px-3 text-[13px] text-[#0B0D12] outline-none placeholder:text-[#5F6672] focus-visible:border-[#2F7EDA] focus-visible:ring-2 focus-visible:ring-focus/30 aria-[invalid=true]:border-[#E8706E] dark:border-border dark:text-foreground dark:placeholder:text-muted-foreground";

export const PANEL_LABEL = "text-sm font-medium text-[#0B0D12] dark:text-foreground";
export const HELP = "text-xs leading-[1.4] text-[#5F6672] dark:text-muted-foreground";

/** "Manage categories", Cancel: white pill, #E8EAED edge, 36px. */
export const SECONDARY_PILL =
  "inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-[#E8EAED] bg-surface px-4 text-[13px] font-semibold text-[#2E3440] transition-colors hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-60 dark:border-border dark:text-foreground dark:hover:bg-muted";

/** Save changes / Archive activity: Stitch's #2F7EDA, at #2373CF so white words pass. */
export const SOLID_PILL =
  "inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-[#2373CF] px-[18px] text-[13px] font-semibold text-white transition-colors hover:bg-[#1F63B8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";

/** A footer's text action with an icon (Archive activity / Archive client). */
export const TEXT_ACTION =
  "inline-flex items-center gap-1.5 rounded text-[13px] font-medium text-[#2E3440] hover:text-[#0B0D12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60 dark:text-foreground-soft dark:hover:text-foreground";

/** The Requires / Archived chip: #F1F3F5, 12px/500. */
export const GREY_CHIP =
  "inline-flex whitespace-nowrap rounded-full bg-[#F1F3F5] px-2.5 py-0.5 text-xs font-medium text-[#2E3440] dark:bg-muted dark:text-foreground-soft";

/** The dialog surface of 30d/30h/30i: radius 20, 28px in. */
export const ADMIN_DIALOG =
  "max-w-none rounded-[20px] border-0 bg-surface p-7 shadow-[0_16px_48px_rgba(15,23,42,0.18)]";

/** Billable / Non-billable pill; "Inherit" stays plain words (Stitch 30, 30c). */
export function BillablePill({ value }: { value: BillableSetting }) {
  if (value === null) return <span className="text-[#5F6672] dark:text-muted-foreground">Inherit</span>;
  return (
    <span
      className={cn(
        "inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold",
        value
          ? "bg-[#E9F7EC] text-[#1E7B34] dark:bg-success-tint dark:text-success-ink"
          : "bg-[#F1F3F5] text-[#5F6672] dark:bg-muted dark:text-muted-foreground",
      )}
    >
      {value ? "Billable" : "Non-billable"}
    </span>
  );
}

/** Stitch 30's toolbar search: white, 280×36, the glass inside. */
export function AdminSearch(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <span className="relative flex w-[280px] items-center">
      <MaterialSymbol
        name={ms.search}
        size={16}
        className="pointer-events-none absolute left-3 text-[#5F6672] dark:text-muted-foreground"
      />
      <input
        type="search"
        {...props}
        className="h-9 w-full rounded-full border border-[#E8EAED] bg-surface pl-9 pr-3 text-[13px] text-[#0B0D12] outline-none placeholder:text-[#5F6672] focus-visible:border-[#2F7EDA] focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border dark:text-foreground dark:placeholder:text-muted-foreground"
      />
    </span>
  );
}

/** "Show archived": Stitch 30's 32×18 switch with its label. */
export function MiniSwitch({
  checked,
  onCheckedChange,
  label,
}: {
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onCheckedChange(!checked)}
      className="inline-flex items-center gap-2 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
    >
      <span
        className={cn(
          "flex h-[18px] w-8 items-center rounded-full p-0.5 transition-colors duration-150 motion-reduce:transition-none",
          checked ? "bg-[#2F7EDA] dark:bg-brand" : "bg-[#D1D5DB] dark:bg-control-off",
        )}
      >
        <span
          className={cn(
            "block size-3.5 rounded-full bg-white shadow-[0_1px_2px_rgba(11,13,18,0.12)] transition-transform duration-150 motion-reduce:transition-none",
            checked && "translate-x-3.5",
          )}
        />
      </span>
      <span className="whitespace-nowrap text-[13px] font-medium text-[#2E3440] dark:text-foreground-soft">{label}</span>
    </button>
  );
}

/** 30b/30f's segmented control: #F8F9FA well, the chosen one white with a #2F7EDA edge. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid gap-1 rounded-[10px] border border-[#E8EAED] bg-[#F8F9FA] p-1 dark:border-border dark:bg-surface-sunken"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "h-8 truncate rounded-lg border px-2 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
              // #2F7EDA words on white are 4.0:1 → #1C6EC9.
              on
                ? "border-[#2F7EDA] bg-surface font-semibold text-[#1C6EC9] dark:border-brand dark:text-primary-ink"
                : "border-transparent font-medium text-[#5F6672] hover:text-[#2E3440] dark:text-muted-foreground dark:hover:text-foreground",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export const BILLABLE_OPTIONS: { value: "inherit" | "yes" | "no"; label: string }[] = [
  { value: "inherit", label: "Inherit" },
  { value: "yes", label: "Billable" },
  { value: "no", label: "Non-billable" },
];

export const toBillableKey = (v: BillableSetting): "inherit" | "yes" | "no" =>
  v === null ? "inherit" : v ? "yes" : "no";
export const fromBillableKey = (k: "inherit" | "yes" | "no"): BillableSetting =>
  k === "inherit" ? null : k === "yes";

/** "Asia/Kolkata (UTC+05:30)"; plain "UTC" stays as it is (Stitch 30e). */
export function timeZoneLabel(tz: string, at: Date = new Date()): string {
  if (tz === "UTC") return "UTC";
  try {
    const name = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" })
      .formatToParts(at)
      .find((p) => p.type === "timeZoneName")?.value;
    if (!name) return tz;
    return `${tz} (${name === "GMT" ? "UTC+00:00" : name.replace("GMT", "UTC")})`;
  } catch {
    return tz;
  }
}
