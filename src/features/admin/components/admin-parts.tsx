import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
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
      <MaterialSymbol name="error" size={15} className="text-[#E8706E] dark:text-danger-text" />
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
        name="search"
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
