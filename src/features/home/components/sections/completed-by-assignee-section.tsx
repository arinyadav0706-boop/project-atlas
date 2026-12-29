import { cn } from "@/shared/lib/utils";
import { HomeEmpty, HomePanel } from "@/features/home/components/home-panel";
import { barShares } from "@/features/home/lib/home-display";
import type { HomeCompletedByAssigneeDto } from "@/features/home/types/home.types";
import * as ms from "@/shared/components/icons/material-symbols.generated";

// Completed by assignee (BR-22, BR-23): built only for team managers and
// org admins, so the page renders it only when the service returned it.
// Bars are the people the viewer may see; the footer is the whole sprint's.

const BAR = ["bg-cat-blue", "bg-cat-orange", "bg-cat-violet", "bg-cat-green", "bg-cat-pink", "bg-cat-cyan"];
const BAR_PX = 122;

export function CompletedByAssigneePanel({
  data,
  sprintName,
}: {
  data: HomeCompletedByAssigneeDto;
  sprintName: string | null;
}) {
  const unit = data.unit === "points" ? "pts" : "issues";
  const shares = barShares(data.people.map((p) => p.value));
  return (
    <HomePanel
      id="home-completed-by-assignee"
      title="Completed by assignee"
      aside={sprintName ? <span className="truncate text-[12px] text-muted-foreground">{sprintName}</span> : undefined}
      className="h-full"
      footer={
        <span>
          Sprint total: {data.total} {unit}
        </span>
      }
    >
      {data.people.length === 0 ? (
        <HomeEmpty icon={ms.bar_chart_opsz24} tone="violet" title="Nothing completed yet">
          {sprintName ? "Work your team finishes in this sprint shows here." : "Once you have an active sprint, your team's completed work shows here."}
        </HomeEmpty>
      ) : (
        <div className="flex flex-1 flex-col justify-end pb-1 pt-3">
          <ol aria-label={`Completed ${unit} by person`} className="flex h-[150px] items-end justify-between px-2">
            {data.people.map((p, i) => (
              <li key={p.userId} className="flex min-w-0 flex-col items-center gap-1">
                <span className="text-[11px] font-semibold text-foreground tabular-nums">
                  {p.value}
                  <span className="sr-only"> {unit}</span>
                </span>
                <span
                  aria-hidden
                  className={cn("w-7 rounded-t-md", BAR[i % BAR.length])}
                  style={{ height: Math.max(4, Math.round(shares[i]! * BAR_PX)) }}
                />
                <span
                  className={cn(
                    "mt-1 max-w-[56px] truncate text-[11.5px]",
                    p.isMe ? "font-semibold text-cat-blue-ink" : "font-medium text-muted-foreground",
                  )}
                  title={p.name}
                >
                  {p.isMe ? "You" : p.name.split(" ")[0]}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </HomePanel>
  );
}
