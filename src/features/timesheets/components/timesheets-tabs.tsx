import Link from "next/link";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";

// Stitch 29's page head: the module tile, "Timesheets" and the tab row
// (38_timesheet_approvals BR-21). Which tabs show is decided on the server
// (TimesheetApprovalService.tabs) and is presentation only. Stitch's #2F7EDA
// words fall under 4.5:1 on white and on #EAF3FD, so the label and the badge
// sit at the nearest passing shades; the underline keeps #2F7EDA. Reports
// shows to everyone (36 v2 §5), so the row always shows (UI-79).

export type TimesheetTab = "mine" | "approvals" | "team" | "reports";

export interface TimesheetTabsAccess {
  /** The waiting count, or null when the Approvals tab is hidden. */
  approvals: number | null;
  team: boolean;
}

export function TimesheetsTabRow({
  active,
  access,
  actions,
}: {
  active: TimesheetTab;
  access: TimesheetTabsAccess;
  /** Stitch 31: Export CSV sits at the row's right end. */
  actions?: React.ReactNode;
}) {
  const tabs: { id: TimesheetTab; label: string; href: string; badge?: number }[] = [
    { id: "mine", label: "My timesheet", href: "/timesheets" },
    ...(access.approvals !== null
      ? [{ id: "approvals" as const, label: "Approvals", href: "/timesheets/approvals", badge: access.approvals }]
      : []),
    ...(access.team ? [{ id: "team" as const, label: "Team", href: "/timesheets/team" }] : []),
    { id: "reports", label: "Reports", href: "/timesheets/reports" },
  ];
  return (
    <nav aria-label="Timesheets" className="flex items-center gap-6 border-b border-[#E8EAED] dark:border-border">
      {tabs.map((t) => {
        const on = t.id === active;
        return (
          <Link
            key={t.id}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 pb-2.5 pt-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
              on
                ? "border-[#2F7EDA] font-semibold text-[#2777D2] dark:border-primary dark:text-primary-ink"
                : "border-transparent font-medium text-[#5F6672] hover:text-[#2E3440] dark:text-muted-foreground dark:hover:text-foreground",
            )}
          >
            <span>{t.label}</span>
            {t.badge !== undefined && t.badge > 0 && (
              <span className="rounded-full bg-[#EAF3FD] px-[7px] py-px text-xs font-semibold tabular-nums text-[#1C6EC9] dark:bg-accent-tint dark:text-primary-ink">
                {t.badge}
              </span>
            )}
          </Link>
        );
      })}
      {actions && <div className="mb-1.5 ml-auto flex shrink-0 items-center gap-2">{actions}</div>}
    </nav>
  );
}

/** Approvals, Team and Reports: the tile, a 28px "Timesheets" and the tabs under it. */
export function TimesheetsHeader({
  active,
  access,
  actions,
}: {
  active: TimesheetTab;
  access: TimesheetTabsAccess;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex items-center gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#E6F5F4] text-[#1A9C95] dark:bg-[color-mix(in_srgb,#1A9C95_18%,transparent)] dark:text-[#5CCFC8]">
          <MaterialSymbol name={ms.schedule} size={22} />
        </div>
        <h1 className="text-[28px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#0B0D12] dark:text-foreground">
          Timesheets
        </h1>
      </div>
      <TimesheetsTabRow active={active} access={access} actions={actions} />
    </div>
  );
}
