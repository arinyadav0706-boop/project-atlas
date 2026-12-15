import type { ProjectDirectoryItemDto } from "@/features/projects/types/project-directory.types";
import {
  ProjectMenu,
  StarButton,
  type ProjectHandlers,
} from "@/features/projects/components/project-actions";
import {
  IssueBar,
  issueParts,
  PersonDot,
  SprintBar,
  sprintSummary,
} from "@/features/projects/components/project-figures";
import { ProjectLink } from "@/features/projects/components/project-link";
import { MyRoleBadge } from "@/features/projects/components/project-role-badge";
import { ProjectKeyChip, TILE_KEY_LENGTH } from "@/shared/components/ui/project-key-chip";
import { stableHoverText } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";

const PEOPLE = 4;

/**
 * One project as a card, as Stitch 05 draws the Starred row. Without `menu` it
 * has the star only, as there; the grid adds the ⋯ menu.
 */
export function ProjectCard({
  project,
  menu = true,
  ...handlers
}: ProjectHandlers & { project: ProjectDirectoryItemDto; menu?: boolean }) {
  const { activeSprint: sprint, memberCount } = project;
  const parts = issueParts(project);
  const total = parts.todo + parts.inProgress + parts.done;
  const shown = project.members.slice(0, PEOPLE);
  const more = memberCount - shown.length;

  return (
    <div className="group relative flex flex-col justify-between gap-3.5 rounded-xl border border-border bg-surface p-4 transition-all hover:border-border-strong">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <ProjectKeyChip projectKey={project.key} size="tile" />
            <div className="min-w-0">
              <h3
                className={cn(
                  "truncate text-sm font-semibold text-foreground transition-colors",
                  stableHoverText(project.key),
                )}
                title={project.name}
              >
                {/* The link covers the card; the star and the menu sit above it. */}
                <ProjectLink
                  projectId={project.id}
                  className="after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-focus"
                >
                  {project.name}
                </ProjectLink>
              </h3>
              {/* Block, not flex: the pill is inline-block on a text line, as in Stitch. */}
              <div>
                <MyRoleBadge
                  memberRole={project.memberRole}
                  canManage={project.canManage}
                  size="card"
                  className="mt-0.5"
                />
                {project.key.length > TILE_KEY_LENGTH && (
                  <span className="ml-1.5 font-mono text-[10px] text-muted-foreground">
                    {project.key}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="relative z-10 flex shrink-0 items-center gap-2">
            <StarButton project={project} onStar={handlers.onStar} />
            {menu && <ProjectMenu project={project} onStatus={handlers.onStatus} />}
          </div>
        </div>

        <p
          className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground"
          title={project.description ?? undefined}
        >
          {project.description || "No description"}
        </p>
      </div>

      <div className="flex flex-col gap-3 border-t border-border-subtle pt-1">
        <div>
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-muted-foreground">
            <span className="truncate tabular-nums">
              {total === 0
                ? "No issues yet"
                : `${parts.todo.toLocaleString()} to do · ${parts.inProgress.toLocaleString()} in progress · ${parts.done.toLocaleString()} done`}
            </span>
          </div>
          <IssueBar project={project} />
        </div>

        <div
          className="flex flex-col gap-1"
          title={sprint ? sprintSummary(sprint) : undefined}
        >
          <div className="flex items-center justify-between gap-3 text-[11px]">
            {sprint ? (
              <>
                <span className="truncate font-medium text-foreground-soft">
                  {sprint.name}
                </span>
                <span className="font-medium tabular-nums text-muted-foreground">
                  {sprint.percentDone}%
                </span>
              </>
            ) : (
              <span className="italic text-muted-foreground">No active sprint</span>
            )}
          </div>
          <SprintBar percent={sprint?.percentDone ?? 0} className="h-1 w-full" />
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="text-[11px] text-muted-foreground">
            Team
            <span className="sr-only">
              : {memberCount.toLocaleString()} {memberCount === 1 ? "member" : "members"}
            </span>
          </span>
          <div className="flex items-center -space-x-1.5" aria-hidden>
            {shown.map((person) => (
              <PersonDot
                key={person.userId}
                person={person}
                className="size-6 text-[10px] ring-2 ring-surface"
              />
            ))}
            {more > 0 && (
              <div className="flex h-6 min-w-6 items-center justify-center rounded-full bg-muted px-1 text-[9px] font-semibold tabular-nums text-muted-foreground ring-2 ring-surface">
                +{more.toLocaleString()}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
