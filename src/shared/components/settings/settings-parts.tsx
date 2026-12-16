import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import { cn } from "@/shared/lib/utils";

// The pieces every project-settings section shares (Stitch 22–22i, ADR-0078).
//
// Colours are Stitch's own. Where its text fell under 4.5:1 the nearest passing
// shade of the same hue stands in: #2F7EDA words → #1C6EC9 (on white and on
// #EAF3FD), the #2F7EDA button → #2373CF so its white label passes.

/** Stitch's #2F7EDA pill button, darkened to #2373CF for its white label. */
export const PRIMARY_BUTTON =
  "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#2373CF] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#1F63B8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";

/** A 38px Stitch text field: pill, #E8EAED border, 13px. */
export const TEXT_INPUT =
  "h-[38px] w-full rounded-full border border-[#E8EAED] bg-surface px-3.5 text-[13px] text-[#0B0D12] placeholder:text-[#5F6672] focus-visible:border-[#2F7EDA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/30 disabled:cursor-not-allowed disabled:bg-[#F8F9FA] disabled:text-[#5F6672] dark:border-border dark:text-foreground dark:placeholder:text-muted-foreground dark:disabled:bg-surface-sunken dark:disabled:text-muted-foreground";

/** The table head cells: 11px/600 uppercase, 0.04em. */
export const TABLE_HEAD =
  "text-[11px] font-semibold uppercase tracking-[0.04em] text-[#5F6672] dark:text-muted-foreground";

/** A 28–32px round icon button in #5F6672. */
export const ICON_BUTTON =
  "inline-flex shrink-0 items-center justify-center rounded-full text-[#5F6672] transition-colors hover:bg-[#F1F3F5] hover:text-[#0B0D12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:text-[#C5C9D0] disabled:hover:bg-transparent dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground dark:disabled:text-muted-foreground/40";

export const MUTED = "text-[#5F6672] dark:text-muted-foreground";
export const INK = "text-[#0B0D12] dark:text-foreground";

/** A grey count pill (the nav and Custom fields' "2 of 30"). */
export function CountPill({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "rounded-full bg-[#F1F3F5] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#5F6672] dark:bg-muted dark:text-muted-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** A section card: white, #E8EAED, radius 14, 20px in. */
export function SettingsCard({
  children,
  className,
  danger,
  label,
}: {
  children: React.ReactNode;
  className?: string;
  /** The Danger zone's coral border. */
  danger?: boolean;
  /** The card's accessible name, when it has no tile heading. */
  label?: string;
}) {
  return (
    <section
      aria-label={label}
      className={cn(
        "rounded-[14px] border bg-surface p-5 shadow-[0_1px_2px_rgba(11,13,18,0.03)]",
        danger ? "border-[#E8706E] dark:border-danger/60" : "border-[#E8EAED] dark:border-border",
        className,
      )}
    >
      {children}
    </section>
  );
}

/** The 40px tinted tile, the 16px title and the 13px line under it. */
export function CardHeader({
  icon,
  tile,
  title,
  description,
  titleClassName,
  action,
  className,
  titleExtra,
}: {
  icon: MaterialSymbolName;
  /** Background and ink of the tile, each with its dark pair. */
  tile: string;
  title: string;
  description: string;
  titleClassName?: string;
  action?: React.ReactNode;
  className?: string;
  /** Beside the title (Custom fields' "2 of 30"). */
  titleExtra?: React.ReactNode;
}) {
  return (
    <div className={cn("mb-5 flex items-center justify-between gap-4", className)}>
      <div className="flex min-w-0 items-center gap-3.5">
        <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", tile)}>
          <MaterialSymbol name={icon} size={20} />
        </div>
        <div className="min-w-0">
          <div className="mb-0.5 flex items-center gap-2">
            <h2 className={cn("text-base font-semibold", INK, titleClassName)}>{title}</h2>
            {titleExtra}
          </div>
          <p className={cn("text-[13px]", MUTED)}>{description}</p>
        </div>
      </div>
      {action}
    </div>
  );
}

/** Stitch 22g: the lock and "Only a project lead can make changes here." */
export function ReadOnlyBanner({ role }: { role: string | null }) {
  return (
    <p className="flex items-center gap-2.5 rounded-xl bg-[#EAF3FD] px-4 py-3 text-[13px] font-medium text-[#1F63B8] dark:bg-accent-tint dark:text-primary-ink">
      <MaterialSymbol name="lock" size={18} className="text-[#2373CF] dark:text-primary-ink" />
      <span>
        You&apos;re viewing this project&apos;s settings
        {role ? ` as a ${role.toLowerCase()}` : " without being a member"}. Only a
        project lead can make changes here.
      </span>
    </p>
  );
}

/** A native select drawn as Stitch's pill, with its expand_more. */
export function PillSelect({
  className,
  selectClassName,
  iconClassName,
  iconSize = 16,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & {
  selectClassName?: string;
  iconClassName?: string;
  iconSize?: number;
}) {
  return (
    <span className={cn("relative inline-flex items-center", className)}>
      <select
        {...props}
        className={cn(
          "w-full cursor-pointer appearance-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-60",
          selectClassName,
        )}
      >
        {children}
      </select>
      <MaterialSymbol
        name="expand_more"
        size={iconSize}
        className={cn("pointer-events-none absolute", iconClassName)}
      />
    </span>
  );
}
