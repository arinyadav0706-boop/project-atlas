import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/shared/lib/utils";
import { sprintLine } from "@/features/home/lib/home-display";
import type { HomePeriod } from "@/features/home/lib/home-period";
import type { HomeSprintRef } from "@/features/home/services/home.service";

// Stitch 02's header: the greeting, the date and sprint-day line, and the
// period switch (BR-18). The switch is links, so the period is in the URL.
// Customize (BR-26) sits beside it.

const PERIODS: { period: HomePeriod; label: string }[] = [
  { period: "week", label: "This week" },
  { period: "sprint", label: "Sprint" },
  { period: "30d", label: "30 days" },
];

/**
 * Time of day from the server clock. Right while the org shares the
 * deployment's timezone (one company, one region); a client-side greeting
 * would flash or need a hydration exception, for one word.
 */
function greeting(now: Date): string {
  const hour = now.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function HomeHeader({
  name,
  period,
  sprint,
  hrefFor,
  customize,
}: {
  customize?: ReactNode;
  name: string;
  period: HomePeriod;
  sprint: HomeSprintRef | null;
  hrefFor: (period: HomePeriod) => string;
}) {
  const now = new Date();
  const date = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h1 className="text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-foreground">
          {`${greeting(now)}, ${name}`}
        </h1>
        <p className="text-[13.5px] leading-[1.2] text-muted-foreground">
          {date}
          {sprint ? ` · ${sprintLine(sprint, now)}` : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <nav aria-label="Period" className="flex h-9 items-center rounded-full bg-muted p-1">
          {PERIODS.map((p) => {
            const active = p.period === period;
            const base = "rounded-full px-3.5 py-1 text-[12.5px] transition-colors";
            if (p.period === "sprint" && !sprint) {
              return (
                <span key={p.period} aria-disabled="true" title="You have no issues in an active sprint" className={cn(base, "font-medium text-quiet")}>
                  {p.label}
                </span>
              );
            }
            return (
              <Link
                key={p.period}
                href={hrefFor(p.period)}
                scroll={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  base,
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                  active ? "bg-surface font-semibold text-foreground shadow-card" : "font-medium text-muted-foreground hover:text-foreground",
                )}
              >
                {p.label}
              </Link>
            );
          })}
        </nav>
        {customize}
      </div>
    </header>
  );
}
