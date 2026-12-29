import Link from "next/link";
import { HomeService } from "@/features/home/services/home.service";
import { HomeEmpty, HomePanel } from "@/features/home/components/home-panel";
import { StarProjectButton } from "@/features/projects/components/star-project-button";
import { ProjectKeyChip } from "@/shared/components/ui/project-key-chip";
import { stableColour } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";
import type { Actor } from "@/shared/types/actor";
import type { HomeProjectDto } from "@/features/home/types/home.types";
import * as ms from "@/shared/components/icons/material-symbols.generated";

// Stitch 02 fills each project's bar in its key tile's colour. Same order as
// the stable palette, so the bar and the tile always share a hue.
const BAR: Record<ReturnType<typeof stableColour>, string> = {
  "bg-solid-blue": "bg-cat-blue",
  "bg-solid-orange": "bg-cat-orange",
  "bg-solid-violet": "bg-cat-violet",
  "bg-solid-green": "bg-cat-green",
  "bg-solid-pink": "bg-cat-pink",
  "bg-solid-cyan": "bg-cat-cyan",
};

// Projects (BR-5, BR-15), Stitch 02's row list: up to four projects opened in
// the last 30 days, starred first. Stitch's tag chip is left out: projects
// have no tags.
export async function ProjectStripSection({ actor }: { actor: Actor }) {
  const { starredProjects, recentProjects } = await HomeService.projectStrip(actor);
  const projects = [...starredProjects, ...recentProjects];
  return (
    <HomePanel
      id="home-projects"
      title="Projects"
      note={projects.length > 0 ? `${projects.length} recently opened` : undefined}
      link={{ href: "/projects", label: "View all" }}
      wide
      className="h-full"
    >
      {projects.length === 0 ? (
        <HomeEmpty icon={ms.grid_view} tone="blue" title="No recent projects">
          Projects you open show up here, starred ones first.
        </HomeEmpty>
      ) : (
        <ul className="my-3 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
          {projects.map((project) => (
            <li key={project.id}>
              <ProjectRow project={project} />
            </li>
          ))}
        </ul>
      )}
    </HomePanel>
  );
}

function ProjectRow({ project }: { project: HomeProjectDto }) {
  const { issueCount, doneCount } = project.stats;
  // No issues is 0%, not NaN%.
  const pct = issueCount === 0 ? 0 : Math.round((doneCount / issueCount) * 100);
  return (
    <div className="relative flex items-center justify-between gap-4 rounded-xl border border-border-subtle p-2 transition-colors hover:bg-surface-sunken">
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <ProjectKeyChip projectKey={project.key} size="tile" className="h-10 min-w-10 rounded-[10px] text-[13px] font-bold" />
        <div className="flex min-w-0 flex-col">
          <Link
            href={`/projects/${project.id}/issues`}
            className="truncate text-[14px] font-semibold text-foreground after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-focus"
          >
            {project.name}
          </Link>
          <span className="truncate text-[12.5px] text-muted-foreground">{project.description || "No description"}</span>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-6">
        <div className="hidden w-[140px] flex-col items-end gap-1 sm:flex">
          <div className="flex w-full justify-between text-[11.5px] font-medium text-muted-foreground">
            <span>
              {issueCount.toLocaleString("en-US")} {issueCount === 1 ? "issue" : "issues"}
            </span>
            <span className="font-semibold text-foreground tabular-nums">{pct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-border-subtle" role="img" aria-label={`${pct}% of issues done`}>
            <div className={cn("h-full", BAR[stableColour(project.key)])} style={{ width: `${pct}%` }} />
          </div>
        </div>
        {/* Above the row's covering link, so starring never navigates. */}
        <span className="relative">
          <StarProjectButton projectId={project.id} initialStarred={project.starred} />
        </span>
      </div>
    </div>
  );
}
