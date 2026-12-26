import type { ReactNode } from "react";
import { PeriodSwitch } from "@/features/home/components/period-switch";
import { sprintLine } from "@/features/home/lib/home-display";
import type { HomePeriod } from "@/features/home/lib/home-period";
import type { HomeSprintRef } from "@/features/home/services/home.service";
import { zonedToday } from "@/shared/lib/org-day";

// Stitch 02's header: the greeting, the date and sprint-day line, and the
// period switch (BR-18).
// Customize (BR-26) sits beside it.

/**
 * Time of day on the organization's clock (ADR-0095), like the date beside
 * it; a client-side greeting would flash or need a hydration exception, for
 * one word.
 */
function greeting(now: Date, timeZone: string): string {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone }).format(now));
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function HomeHeader({
  name,
  period,
  sprint,
  customize,
  timeZone,
}: {
  customize?: ReactNode;
  name: string;
  period: HomePeriod;
  sprint: HomeSprintRef | null;
  /** The organization's zone: the date, greeting and sprint day are its. */
  timeZone: string;
}) {
  const now = new Date();
  const date = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone });
  return (
    <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h1 className="text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-foreground">
          {`${greeting(now, timeZone)}, ${name}`}
        </h1>
        <p className="text-[13.5px] leading-[1.2] text-muted-foreground">
          {date}
          {sprint ? ` · ${sprintLine(sprint, zonedToday(timeZone, now))}` : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <PeriodSwitch period={period} hasSprint={sprint !== null} />
        {customize}
      </div>
    </header>
  );
}
