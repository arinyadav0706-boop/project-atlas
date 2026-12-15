import { toDayString } from "@/shared/lib/day";
import { HomeService } from "@/features/home/services/home.service";
import { HomeEmpty, HomePanel } from "@/features/home/components/home-panel";
import { MyWeekCard } from "@/features/home/components/my-week-card";
import type { Actor } from "@/shared/types/actor";

// BR-20: left out of the data when the organization has no timesheet policy;
// the slot then says so rather than leaving a hole beside the burn-up.
export async function MyWeekSection({ actor }: { actor: Actor }) {
  const week = await HomeService.myWeek(actor);
  if (!week) {
    return (
      <HomePanel id="home-my-week" title="My week" className="h-full">
        <HomeEmpty icon="schedule" tone="blue" title="No timesheet yet">
          Once your organization sets up timesheets, your week&apos;s hours show here.
        </HomeEmpty>
      </HomePanel>
    );
  }
  return <MyWeekCard week={week} today={toDayString(new Date())} />;
}
