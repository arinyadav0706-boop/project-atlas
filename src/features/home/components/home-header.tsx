import type { ReactNode } from "react";
import { PeriodSwitch } from "@/features/home/components/period-switch";
import { sprintLine } from "@/features/home/lib/home-display";
import type { HomePeriod } from "@/features/home/lib/home-period";
import type { HomeSprintRef } from "@/features/home/services/home.service";

// Stitch 02's header: the greeting, the date and sprint-day line, and the
// period switch (BR-18).
// Customize (BR-26) sits beside it.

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
  customize,
}: {
  customize?: ReactNode;
  name: string;
  period: HomePeriod;
  sprint: HomeSprintRef | null;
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
        <PeriodSwitch period={period} hasSprint={sprint !== null} />
        {customize}
      </div>
    </header>
  );
}
