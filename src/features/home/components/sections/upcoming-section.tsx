import Link from "next/link";
import { HomeService } from "@/features/home/services/home.service";
import { HomeEmpty, HomePanel } from "@/features/home/components/home-panel";
import type { Actor } from "@/shared/types/actor";
import type { UpcomingItemDto } from "@/features/home/types/home.types";
import { MyDayService } from "@/features/my-day/services/my-day.service";
import { AddToMyDayRowButton } from "@/features/my-day/components/add-to-my-day-button";
import { DUE_TODAY_BY_ASSIGNEE_HREF } from "@/features/home/lib/home-links";
import * as ms from "@/shared/components/icons/material-symbols.generated";

const KIND_LABEL: Record<UpcomingItemDto["kind"], string> = {
  DUE: "Due",
  SPRINT_START: "Sprint starts",
  SPRINT_END: "Sprint ends",
};

// Upcoming · 14 days (BR-16): my due dates and sprint boundaries. No meetings
// and no "Sync calendar": there is no calendar source (BR-12). Up to six; the
// fixed-height panel scrolls past what fits. Its header links to what's due
// today across my projects, by person (BR-16a).
export async function UpcomingSection({ actor, projectIds }: { actor: Actor; projectIds: string[] }) {
  const [items, inMyDay] = await Promise.all([
    HomeService.upcoming(actor, projectIds),
    MyDayService.todayIssueIds(actor).then((ids) => new Set(ids)),
  ]);
  return (
    <HomePanel
      id="home-upcoming"
      title="Upcoming · 14 days"
      className="h-full"
      hide="upcoming"
      link={{ href: DUE_TODAY_BY_ASSIGNEE_HREF, label: "Due today by assignee" }}
    >
      {items.length === 0 ? (
        <HomeEmpty icon={ms.calendar_today} tone="blue" title="Nothing in the next two weeks">
          Your due dates and sprint starts and ends show up here.
        </HomeEmpty>
      ) : (
        // Stitch's rows have no padding (40px each), so four fit whole; more scroll.
        <ul className="my-auto flex min-h-0 flex-col gap-2.5 overflow-y-auto">
          {items.map((item) => {
            // A due date is a day, not an instant: label it in UTC.
            const date = new Date(item.date);
            return (
              <li key={item.id} className="group flex items-center gap-1">
                <Link
                  href={item.href}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-lg transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
                >
                  <time
                    dateTime={item.date.slice(0, 10)}
                    className="flex size-10 shrink-0 flex-col items-center justify-center rounded-[10px] bg-cat-blue-tint text-cat-blue-ink"
                  >
                    <span className="text-[15px] font-semibold leading-none tabular-nums">
                      {date.toLocaleDateString("en-US", { day: "numeric", timeZone: "UTC" })}
                    </span>
                    <span className="text-[10px] font-semibold uppercase">
                      {date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })}
                    </span>
                  </time>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-[13.5px] font-semibold text-foreground">{item.title}</span>
                    <span className="truncate text-[12px] text-muted-foreground">
                      {KIND_LABEL[item.kind]} · {item.context}
                    </span>
                  </span>
                </Link>
                {/* Due dates are issues; sprint dates are not (40_my_day UI). */}
                {item.issueId && (
                  <AddToMyDayRowButton issueId={item.issueId} issueKey={item.context} planned={inMyDay.has(item.issueId)} />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </HomePanel>
  );
}
