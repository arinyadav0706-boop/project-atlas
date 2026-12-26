import Link from "next/link";
import { stableTinted } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";
import { CARD, hours, STATUS_META } from "@/features/workload/components/status-meta";
import type { WorkloadProjectDto } from "@/features/workload/types/workload.types";
import { projectWorkHref } from "@/features/workload/lib/project-work-href";

const MAX_ROWS = 5;
// A sliver under 2% is a hairline between two white gaps: noise, not a person.
const MIN_SEGMENT_PERCENT = 2;

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

// Where the team's unfinished work sits, one bar per project (Stitch 18).
// Bar length is the project's share of the heaviest one; each segment is a
// person, coloured by that person's band — so a long bar that is all coral
// says "this project rests on people who are already overloaded".
export function ProjectBalanceCard({
  projects,
  viewAllHref,
  teamId,
}: {
  projects: WorkloadProjectDto[];
  teamId: string | null;
  /** The full list, /workload/projects (ProjectBalanceTable). */
  viewAllHref: string;
}) {
  const shown = projects.slice(0, MAX_ROWS);
  const heaviest = shown.reduce((max, p) => Math.max(max, p.remainingMinutes), 0);

  return (
    <section aria-labelledby="project-balance" className={cn(CARD, "px-[22px] py-[18px]")}>
      <div className={cn("flex items-center gap-2", projects.length === 0 ? "mb-3" : "mb-4")}>
        <h2 id="project-balance" className="text-[15px] font-semibold text-foreground">
          Project balance
        </h2>
        {projects.length > 0 && (
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
            {plural(projects.length, "project", "projects")}
          </span>
        )}
      </div>

      {projects.length === 0 ? (
        <div className="py-4 text-center">
          <p className="mb-1 text-[13px] font-semibold text-foreground">No open work</p>
          <p className="text-[12px] text-muted-foreground">
            Nobody on this team has an open issue in any project.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3.5">
          {shown.map((project) => (
            <ProjectRow key={project.projectId} project={project} heaviest={heaviest} teamId={teamId} />
          ))}
        </ul>
      )}

      {projects.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-muted pt-3 text-[12px]">
          <span className="text-muted-foreground">
            ~wk per person = even split among people already on it — a spread, not a forecast.
          </span>
          <Link
            href={viewAllHref}
            className="font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {projects.length > MAX_ROWS
              ? `View all ${projects.length} projects →`
              : "View project detail →"}
          </Link>
        </div>
      )}
    </section>
  );
}

function ProjectRow({
  project,
  heaviest,
  teamId,
}: {
  project: WorkloadProjectDto;
  heaviest: number;
  teamId: string | null;
}) {
  const width = heaviest === 0 ? 0 : (project.remainingMinutes / heaviest) * 100;
  const segments =
    project.remainingMinutes === 0
      ? []
      : project.segments.filter(
          (s) => (s.minutes / project.remainingMinutes) * 100 >= MIN_SEGMENT_PERCENT,
        );

  return (
    <li className="grid grid-cols-[150px_1fr] items-center gap-x-3 gap-y-1 md:grid-cols-[minmax(150px,190px)_1fr_320px]">
      {/* The team's open work in this project — what the row counts (audit
          A-15) — not every issue in the project. */}
      <Link
        href={projectWorkHref(project.projectId, teamId, undefined, project.sprintId)}
        className="group flex min-w-0 items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <span
          className={cn(
            "shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold",
            stableTinted(project.key),
          )}
        >
          {project.key}
        </span>
        <span className="truncate text-[13px] font-medium text-foreground group-hover:underline">
          {project.name}
        </span>
      </Link>
      <div
        className={cn(
          "h-4 overflow-hidden rounded-full",
          segments.length === 0 ? "bg-muted" : "bg-surface-sunken",
        )}
      >
        <div className="flex h-full overflow-hidden rounded-full" style={{ width: `${width}%` }}>
          {segments.map((segment, i) => (
            <div
              key={segment.userId}
              className={cn(
                "h-full",
                STATUS_META[segment.status].dot,
                // Stitch 18: two people in the same band get a white seam and
                // the second a lighter shade, so they read as two, not one.
                segments[i + 1]?.status === segment.status && "border-r-2 border-surface",
                segments[i - 1]?.status === segment.status && "opacity-80",
              )}
              style={{ width: `${(segment.minutes / project.remainingMinutes) * 100}%` }}
              title={`${segment.name}: ${hours(segment.minutes)}`}
            />
          ))}
        </div>
      </div>
      <span className="col-span-2 whitespace-nowrap text-right text-[12px] text-muted-foreground md:col-span-1">
        <strong className="font-semibold text-foreground">
          {project.remainingMinutes === 0 ? "no estimate" : hours(project.remainingMinutes)}
        </strong>
        {" · "}
        {plural(project.people, "person", "people")} · {plural(project.openIssues, "issue", "issues")}
        {project.remainingMinutes > 0 && ` · ~${project.weeksPerPerson.toFixed(1)} wk per person`}
      </span>
    </li>
  );
}
