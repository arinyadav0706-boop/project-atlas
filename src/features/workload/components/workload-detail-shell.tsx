import Link from "next/link";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";

// The header of a Workload detail route (Stitch 19): back link, icon tile,
// title with the team as a quiet chip — the team is fixed by the URL here,
// so it is a label, not a picker — and an optional control on the right.
export function WorkloadDetailShell({
  icon,
  title,
  subtitle,
  teamName,
  backHref,
  actions,
  children,
}: {
  icon: MaterialSymbolName;
  title: string;
  subtitle: string;
  /** Which team this list is for; a detail route is always scoped to one. */
  teamName?: string;
  backHref: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 tabular-nums">
      <div className="flex flex-col gap-2">
        <Link
          href={backHref}
          className="w-fit text-[13px] font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          ‹ Workload
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#E6F5F4] text-[#1A9C95] dark:bg-[color-mix(in_srgb,#1A9C95_18%,transparent)]">
              <MaterialSymbol name={icon} size={22} />
            </span>
            <div className="flex flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-[24px] font-semibold tracking-[-0.015em] text-foreground">
                  {title}
                </h1>
                {teamName && (
                  <span className="rounded-full bg-muted px-2.5 py-[3px] text-[12px] font-medium text-muted-foreground">
                    {teamName}
                  </span>
                )}
              </div>
              <p className="text-[14px] text-muted-foreground">{subtitle}</p>
            </div>
          </div>
          {actions}
        </div>
      </div>
      {children}
    </div>
  );
}
