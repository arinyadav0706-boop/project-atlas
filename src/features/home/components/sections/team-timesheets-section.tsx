import { cn } from "@/shared/lib/utils";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { HomeEmpty, HomePanel } from "@/features/home/components/home-panel";
import { hoursText } from "@/features/home/lib/home-display";
import type { HomeTeamTimesheetsDto } from "@/features/home/types/home.types";
import * as ms from "@/shared/components/icons/material-symbols.generated";

// Team timesheets (BR-22, BR-24): team managers only, furthest behind first.
// Overtime is red. "View all →" opens Team timesheets (38 BR-22).
export function TeamTimesheetsPanel({ data }: { data: HomeTeamTimesheetsDto }) {
  return (
    <HomePanel
      id="home-team-timesheets"
      title="Team timesheets"
      // The link takes the header's right side, so the period moves beside the title.
      {...(data.people.length > 0 ? { note: "This period" } : { aside: <span className="text-[12px] text-muted-foreground">This period</span> })}
      // Someone to show means a time scope, so the page has something too.
      link={data.people.length > 0 ? { href: "/timesheets/team", label: "View all →" } : undefined}
      className="h-full"
      footer={
        <>
          <span>Team total: {hoursText(data.loggedMinutes)} logged</span>
          {data.more > 0 && <span>+{data.more} more</span>}
        </>
      }
    >
      {data.people.length === 0 ? (
        <HomeEmpty icon={ms.groups} tone="blue" title="No one to show">
          People you manage who keep timesheets show up here.
        </HomeEmpty>
      ) : (
        <ul className="my-3 flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto">
          {data.people.map((p) => {
            const over = p.loggedMinutes > p.expectedMinutes && p.expectedMinutes > 0;
            const share = p.expectedMinutes > 0 ? Math.min(p.loggedMinutes / p.expectedMinutes, 1) : p.loggedMinutes > 0 ? 1 : 0;
            return (
              <li key={p.userId}>
                <div className="mb-1 flex items-center justify-between gap-2 text-[12.5px]">
                  <span className="flex min-w-0 items-center gap-2">
                    <UserAvatar name={p.name} src={p.avatarUrl} className="size-6 shrink-0 text-[10px]" />
                    <span className="truncate font-medium text-foreground">{p.name}</span>
                  </span>
                  <span className={cn("shrink-0 font-semibold tabular-nums", over ? "text-danger-ink" : "text-foreground")}>
                    {hoursText(p.loggedMinutes)}{" "}
                    <span className="font-normal text-muted-foreground">/ {hoursText(p.expectedMinutes)}</span>
                    {over && <span className="sr-only"> (over)</span>}
                  </span>
                </div>
                <div aria-hidden className="h-1 w-full overflow-hidden rounded-full bg-border-subtle">
                  <div className={cn("h-full", over ? "bg-danger-ink" : "bg-cat-blue")} style={{ width: `${share * 100}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </HomePanel>
  );
}
