import Link from "next/link";
import { cn } from "@/shared/lib/utils";
import { HomeService, type HomeSprintRef } from "@/features/home/services/home.service";
import { BURN_UP_BOX, burnUpGeometry, versusPrevious } from "@/features/home/lib/home-display";
import { HomeEmpty, HomePanel } from "@/features/home/components/home-panel";
import type { HomeSprintDto } from "@/features/home/types/home.types";
import type { IssueTypeDto } from "@/features/issues/types/issue.types";
import type { Actor } from "@/shared/types/actor";
import * as ms from "@/shared/components/icons/material-symbols.generated";

// Row 2 of Stitch 02: my sprint's burn-up (BR-19), the Reports burndown
// turned over. Drawn as Stitch drew it, in SVG; the dot is HTML so the
// stretched viewBox cannot squash it into an ellipse.
export async function BurnUpSection({ actor, sprint }: { actor: Actor; sprint: HomeSprintRef | null }) {
  const data = await HomeService.burnUp(actor, sprint);
  if (!data) {
    return (
      <HomePanel id="home-burn-up" title="Sprint burn-up" wide className="h-full" hide="burnUp">
        <HomeEmpty icon={ms.show_chart_opsz24} title="No active sprint">
          When you have issues in an active sprint with start and end dates, its burn-up shows here.
        </HomeEmpty>
      </HomePanel>
    );
  }
  return <BurnUp data={data} />;
}

const TYPE: Record<IssueTypeDto, { label: string; bar: string }> = {
  // Stitch 02's strip: Stories blue, Tasks violet, Bugs pink.
  STORY: { label: "Stories", bar: "bg-cat-blue" },
  TASK: { label: "Tasks", bar: "bg-cat-violet" },
  BUG: { label: "Bugs", bar: "bg-cat-pink" },
  EPIC: { label: "Epics", bar: "bg-type-epic" },
  SUBTASK: { label: "Subtasks", bar: "bg-type-subtask" },
};

function BurnUp({ data }: { data: HomeSprintDto }) {
  const g = burnUpGeometry(data);
  const vs = versusPrevious(data);
  const unit = data.unit === "points" ? "pts" : "issues";
  const percent = data.scope > 0 ? Math.round((data.completed / data.scope) * 100) : 0;
  const left = Math.max(data.days - data.day, 0);
  // An active sprint past its end is overdue, not ended (12_Metrics §6).
  const when =
    data.overdueDays > 0
      ? `overdue by ${data.overdueDays} ${data.overdueDays === 1 ? "day" : "days"}`
      : data.day === 0
        ? "not started"
        : `${left} ${left === 1 ? "day" : "days"} left`;
  const typed = data.completedByType.filter((t) => t.value > 0);
  const typedTotal = typed.reduce((n, t) => n + t.value, 0);
  const notes = [
    data.unsized > 0 && `${data.unsized} unsized`,
    data.untrackedDone > 0 && `${data.untrackedDone} Done without a recorded transition`,
  ].filter(Boolean);

  return (
    <HomePanel
      id="home-burn-up"
      hide="burnUp"
      title={`${data.name} burn-up`}
      note={data.overdueDays > 0 ? "· Active · overdue" : "· Active sprint"}
      wide
      className="h-full"
      aside={
        <ul aria-label="Legend" className="flex items-center gap-4 text-[12px] font-medium text-muted-foreground">
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="h-[3px] w-3 rounded-sm bg-cat-blue" />
            Actual
          </li>
          {g.scope && (
            <li className="flex items-center gap-1.5">
              <span aria-hidden className="h-[1.5px] w-3 bg-cat-violet" />
              Scope
            </li>
          )}
          {data.previous && (
            <li className="flex items-center gap-1.5">
              <span aria-hidden className="w-3 border-t-2 border-dashed border-cat-orange" />
              {data.previous.name}
            </li>
          )}
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="w-3 border-t-2 border-dotted border-quiet" />
            Ideal
          </li>
        </ul>
      }
    >
      <div className="my-3 flex min-h-[150px] flex-1 flex-col gap-4 sm:flex-row sm:items-stretch sm:gap-6">
        <div className="flex shrink-0 flex-col justify-center sm:w-[170px] sm:border-r sm:border-border-subtle sm:pr-4 xl:w-[200px]">
          <div className="text-[32px] font-semibold leading-none tracking-[-0.02em] text-foreground tabular-nums">
            {data.completed}{" "}
            <span className="text-[18px] font-medium text-muted-foreground">
              / {data.scope} {unit}
            </span>
          </div>
          <div className="mt-2.5 text-[13px] font-medium text-muted-foreground">
            {percent}% complete · {when}
          </div>
          {vs && (
            <div className="mt-4 flex">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-semibold tabular-nums",
                  vs.diff > 0
                    ? "bg-success-tint text-success-text"
                    : vs.diff < 0
                      ? "bg-danger-tint text-danger-ink"
                      : "bg-muted text-muted-foreground",
                )}
                title={`Share of scope completed by day ${Math.max(data.day, 0)}, against ${vs.name} by its day ${Math.max(data.day, 0)}. ${vs.name} is drawn the same way, so it carries the same caveats.`}
              >
                {vs.diff > 0 ? "▲" : vs.diff < 0 ? "▼" : "="} {Math.abs(vs.diff)}% vs {vs.name}
              </span>
            </div>
          )}
          {notes.length > 0 && <p className="mt-2 text-[11.5px] text-muted-foreground">{notes.join(" · ")}</p>}
        </div>

        <figure className="relative flex min-h-[140px] flex-1 flex-col py-1">
          <figcaption className="sr-only">
            {`${data.completed} of ${data.scope} ${unit} completed by day ${Math.max(data.day, 0)} of ${data.days}.`}
            {vs ? ` ${vs.diff >= 0 ? "Ahead of" : "Behind"} ${vs.name} by ${Math.abs(vs.diff)} percentage points of scope.` : ""}
          </figcaption>
          <div className="relative flex-1">
            <svg
              aria-hidden
              className="absolute inset-0 h-full w-full"
              preserveAspectRatio="none"
              viewBox={`0 0 ${BURN_UP_BOX.width} ${BURN_UP_BOX.height}`}
            >
              <defs>
                <linearGradient id="home-burn-up-area" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="hsl(var(--cat-blue))" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="hsl(var(--cat-blue))" stopOpacity="0" />
                </linearGradient>
              </defs>
              {g.grid.map((y) => (
                <line key={y} className="stroke-border-subtle" strokeWidth="1" vectorEffect="non-scaling-stroke" x1="20" x2="520" y1={y} y2={y} />
              ))}
              <path d={g.ideal} fill="none" className="stroke-quiet" strokeDasharray="3 3" strokeWidth="2" vectorEffect="non-scaling-stroke" />
              {g.previous && (
                <path d={g.previous} fill="none" className="stroke-cat-orange" strokeDasharray="5 4" strokeWidth="2" vectorEffect="non-scaling-stroke" />
              )}
              {/* Scope added or removed mid-sprint, as the Reports burndown draws it (RP-10). */}
              {g.scope && (
                <path d={g.scope} fill="none" className="stroke-cat-violet" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
              )}
              {g.area && <path d={g.area} fill="url(#home-burn-up-area)" />}
              {g.actual && (
                <path
                  d={g.actual}
                  fill="none"
                  className="stroke-cat-blue"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="3"
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </svg>
            {g.dot && (
              <span
                aria-hidden
                className="absolute size-[13px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-cat-blue"
                style={{ left: `${g.dot.left * 100}%`, top: `${g.dot.top * 100}%` }}
              />
            )}
          </div>
          <div aria-hidden className="relative h-5 pt-1 text-[11px] font-medium text-muted-foreground tabular-nums">
            {/* On a phone every other plain label goes, so they never touch. */}
            {g.labels.map((l, i) => (
              <span
                key={l.text}
                className={cn(
                  "absolute whitespace-nowrap",
                  l.align === "center" ? "-translate-x-1/2" : l.align === "end" ? "-translate-x-full" : "",
                  l.today && "font-semibold text-cat-blue-ink",
                  !l.today && i % 2 === 1 && i !== g.labels.length - 1 && "max-sm:hidden",
                )}
                style={{ left: `${l.left * 100}%` }}
              >
                {l.text}
              </span>
            ))}
          </div>
        </figure>
      </div>

      <div className="flex flex-col gap-2 border-t border-border-subtle pt-3">
        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
          {typed.map((t) => (
            <div key={t.type} className={TYPE[t.type].bar} style={{ width: `${(t.value / typedTotal) * 100}%` }} />
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[12px] font-medium text-muted-foreground">
          <ul aria-label="Completed by type" className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {typed.length === 0 ? (
              <li>Nothing completed yet</li>
            ) : (
              typed.map((t) => (
                <li key={t.type} className="flex items-center gap-1.5">
                  <span aria-hidden className={cn("size-2 rounded-full", TYPE[t.type].bar)} />
                  {TYPE[t.type].label}{" "}
                  <b className="text-foreground tabular-nums">
                    {t.value} {data.unit === "points" ? "pts" : t.value === 1 ? "issue" : "issues"}
                  </b>
                </li>
              ))
            )}
          </ul>
          <span className="flex items-center gap-3 text-[11.5px]">
            <span>
              Total scope: {data.completed} of {data.scope} {data.unit === "points" ? "points" : "issues"} resolved
            </span>
            {/* H-13: the full burndown, on this sprint. */}
            <Link
              href={`/projects/${data.projectId}/reports?sprintId=${encodeURIComponent(data.id)}`}
              className="rounded-sm font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              View report
            </Link>
          </span>
        </div>
      </div>
    </HomePanel>
  );
}
