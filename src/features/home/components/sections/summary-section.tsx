import { CalendarDays, CircleCheck, ClipboardList, RotateCw, TriangleAlert } from "lucide-react";
import { HomeService } from "@/features/home/services/home.service";
import { StatTile } from "@/shared/components/ui/stat-tile";
import type { Actor } from "@/shared/types/actor";

// The Summary row (BR-10). Each figure has its own icon colour, except that due
// and blocked stay neutral at zero: a coloured zero reads as an alarm about
// nothing.
export async function SummarySection({ actor, projectIds }: { actor: Actor; projectIds: string[] }) {
  const s = await HomeService.summary(actor, projectIds);
  return (
    <section aria-label="Summary" className="mb-1 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
      <StatTile label="My open issues" value={s.open} icon={<ClipboardList />} tone="blue" />
      <StatTile
       
        label="Due this week"
        value={s.dueThisWeek}
        icon={<CalendarDays />}
        tone={s.dueThisWeek > 0 ? "orange" : "neutral"}
        hint="incl. overdue"
      />
      <StatTile
       
        label="In progress"
        value={s.inProgress}
        icon={<RotateCw />}
        tone="violet"
        hint={s.inReview > 0 ? `+${s.inReview} in review` : undefined}
      />
      <StatTile
       
        label="Blocked"
        value={s.blocked}
        icon={<TriangleAlert />}
        tone={s.blocked > 0 ? "danger" : "neutral"}
        hint="by an open issue"
      />
      <StatTile
       
        label="Completed"
        value={s.completedLast30Days}
        icon={<CircleCheck />}
        tone="green"
        hint="last 30 days"
      />
    </section>
  );
}
