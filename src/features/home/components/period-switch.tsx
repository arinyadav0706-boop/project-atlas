"use client";

import Link, { useLinkStatus } from "next/link";
import { useSearchParams } from "next/navigation";
import { cn } from "@/shared/lib/utils";
import type { HomePeriod } from "@/features/home/lib/home-period";

const PERIODS: { period: HomePeriod; label: string }[] = [
  { period: "week", label: "This week" },
  { period: "sprint", label: "Sprint" },
  { period: "30d", label: "30 days" },
];

/**
 * The period switch (BR-18). Links, so the period is in the URL; built from
 * the current URL, so a tab switched in the browser (BR-13, BR-14) is kept.
 * The period changes numbers the server computes, so a click shows a pending
 * state until they arrive rather than looking dead.
 */
export function PeriodSwitch({ period, hasSprint }: { period: HomePeriod; hasSprint: boolean }) {
  const search = useSearchParams();
  const hrefFor = (p: HomePeriod) => {
    const query = new URLSearchParams(search.toString());
    if (p === "week") query.delete("period");
    else query.set("period", p);
    const qs = query.toString();
    return qs ? `/home?${qs}` : "/home";
  };
  return (
    <nav aria-label="Period" className="flex h-9 items-center rounded-full bg-muted p-1">
      {PERIODS.map((p) => {
        const active = p.period === period;
        const base = "relative rounded-full px-3.5 py-1 text-[12.5px] transition-colors";
        if (p.period === "sprint" && !hasSprint) {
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
            <Pending />
          </Link>
        );
      })}
    </nav>
  );
}

/** Always rendered and faded in, so the pill never changes size. */
function Pending() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 rounded-full ring-2 ring-inset ring-accent/40 transition-opacity",
        pending ? "animate-pulse opacity-100" : "opacity-0",
      )}
    />
  );
}
