import Link from "next/link";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";

export type TimesheetAdminTab = "activities" | "clients" | "policy";

const TABS: { id: TimesheetAdminTab; label: string }[] = [
  { id: "activities", label: "Activities" },
  { id: "clients", label: "Clients" },
  { id: "policy", label: "Policy" },
];

// Stitch 30's section head: the People & time teal on the icon tile only,
// then the Activities · Clients · Policy tab row.
export function TimesheetAdminHeader({ active }: { active: TimesheetAdminTab }) {
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-center gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-[#E6F5F4] text-[#1A9C95] dark:bg-cat-cyan-tint dark:text-cat-cyan-ink">
          <MaterialSymbol name={ms.schedule_fill1} size={18} />
        </span>
        <h2 className="text-xl font-semibold leading-[1.25] text-[#0B0D12] dark:text-foreground">Timesheets</h2>
      </div>
      <nav aria-label="Timesheet admin" className="flex items-center gap-6 border-b border-[#E8EAED] dark:border-border">
        {TABS.map((t) => {
          const on = t.id === active;
          return (
            <Link
              key={t.id}
              href={`/admin/timesheets/${t.id}`}
              aria-current={on ? "page" : undefined}
              className={cn(
                "-mb-px whitespace-nowrap border-b-2 px-0.5 pb-2.5 pt-2 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                // #2F7EDA on white is 4.0:1; #1C6EC9 is the nearest passing shade.
                on
                  ? "border-[#2F7EDA] font-semibold text-[#1C6EC9] dark:border-brand dark:text-primary-ink"
                  : "border-transparent font-medium text-[#5F6672] hover:text-[#2E3440] dark:text-muted-foreground dark:hover:text-foreground",
              )}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
