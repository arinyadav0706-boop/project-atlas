"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ProjectDirectoryItemDto } from "@/features/projects/types/project-directory.types";
import {
  ProjectMenu,
  StarButton,
  type ProjectHandlers,
} from "@/features/projects/components/project-actions";
import {
  openIssues,
  PersonDot,
  SprintBar,
  sprintSummary,
} from "@/features/projects/components/project-figures";
import { ProjectLink } from "@/features/projects/components/project-link";
import { MyRoleBadge } from "@/features/projects/components/project-role-badge";
import { ProjectKeyChip, TILE_KEY_LENGTH } from "@/shared/components/ui/project-key-chip";
import { stableHoverText } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";

const PEOPLE = 3;
const TH = "py-2 px-4 font-medium";

/**
 * Every project as a row: the table of Stitch 05, class for class. Wider than a
 * small window, so it scrolls by itself.
 */
export function ProjectsTable({
  projects,
  label,
  ...handlers
}: ProjectHandlers & { projects: ProjectDirectoryItemDto[]; label: string }) {
  const router = useRouter();

  function openRow(event: React.MouseEvent, project: ProjectDirectoryItemDto) {
    // A link opens by itself, perhaps in a new tab; the star and the menu do
    // their own thing; a drag or a triple click is someone selecting text.
    if ((event.target as Element).closest("a, button, [role=menu]")) return;
    if (window.getSelection()?.toString()) return;
    router.push(`/projects/${project.id}/issues`);
  }

  return (
    <div className="w-full overflow-x-auto">
      <table
        aria-label={label}
        className="w-full min-w-[1040px] border-collapse text-left"
      >
        <thead>
          <tr className="h-10 select-none whitespace-nowrap border-b border-border bg-surface-sunken text-[12px] font-medium text-muted-foreground">
            <th className="px-5 py-2 font-medium">Project</th>
            <th className={TH}>Lead</th>
            <th className={TH}>Members</th>
            <th className={TH}>Open issues</th>
            <th className={TH}>Active sprint</th>
            <th className={TH}>Your role</th>
            <th className={TH}>Status</th>
            <th className="w-10 px-3 py-2 text-center font-medium">Star</th>
            <th className="w-10 px-4 py-2 text-right font-medium">
              <span className="sr-only">More actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border text-xs">
          {projects.map((project) => (
            <Row
              key={project.id}
              project={project}
              onClick={(event) => openRow(event, project)}
              {...handlers}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Row({
  project,
  onClick,
  onStar,
  onStatus,
}: ProjectHandlers & {
  project: ProjectDirectoryItemDto;
  onClick: (event: React.MouseEvent) => void;
}) {
  const { lead, leadCount, activeSprint: sprint } = project;
  return (
    <tr
      onClick={onClick}
      className="group h-11 cursor-pointer transition-colors hover:bg-surface-sunken"
    >
      <td className="px-5 py-2">
        <div className="flex items-center gap-3">
          <ProjectKeyChip projectKey={project.key} size="tile" />
          <div className="min-w-0">
            <ProjectLink
              projectId={project.id}
              className={cn(
                "block w-fit max-w-[280px] truncate rounded font-semibold text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                stableHoverText(project.key),
              )}
            >
              {project.name}
            </ProjectLink>
            <div
              className="max-w-[280px] truncate text-[11px] text-muted-foreground"
              title={project.description ?? undefined}
            >
              {project.key.length > TILE_KEY_LENGTH && (
                <span className="font-mono">{project.key} · </span>
              )}
              {project.description || "No description"}
            </div>
          </div>
        </div>
      </td>
      <td className="px-4 py-2">
        {lead ? (
          <div className="flex items-center gap-2">
            <PersonDot person={lead} className="size-6 text-[10px]" />
            <span
              className="max-w-[140px] truncate font-medium text-foreground-soft"
              title={lead.name}
            >
              {lead.name}
            </span>
            {leadCount > 1 && (
              <span
                className="text-[11px] text-muted-foreground"
                title={`${leadCount} leads`}
              >
                +{leadCount - 1}
              </span>
            )}
          </div>
        ) : (
          <span className="text-[11px] italic text-muted-foreground">No lead</span>
        )}
      </td>
      <td className="px-4 py-2">
        <div className="flex items-center gap-1.5">
          <div className="flex items-center -space-x-1.5" aria-hidden>
            {project.members.slice(0, PEOPLE).map((person) => (
              <PersonDot
                key={person.userId}
                person={person}
                className="size-5 text-[9px]"
              />
            ))}
          </div>
          <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
            {project.memberCount.toLocaleString()}
          </span>
        </div>
      </td>
      <td className="px-4 py-2 font-mono text-xs font-medium tabular-nums text-foreground">
        {/* The number opens what it counts: the project's open issues (audit S-8). */}
        <Link
          href={`/projects/${project.id}/issues?openOnly=true&group=none`}
          title={`Open issues in ${project.name}`}
          className="rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {openIssues(project).toLocaleString()}
          <span className="sr-only"> open issues in {project.name}</span>
        </Link>
      </td>
      <td className="px-4 py-2">
        {sprint ? (
          <div className="flex min-w-32 items-center gap-2" title={sprintSummary(sprint)}>
            {/* The sprint opens on the board, narrowed to it (S-8). */}
            <Link
              href={`/projects/${project.id}/board?sprintId=${encodeURIComponent(sprint.id)}`}
              className="max-w-[120px] truncate whitespace-nowrap rounded text-[11px] font-medium text-foreground-soft hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {sprint.name}
            </Link>
            <SprintBar percent={sprint.percentDone} className="h-1.5 w-12 shrink-0" />
            <span className="text-[10px] tabular-nums text-muted-foreground">
              {sprint.percentDone}%
            </span>
          </div>
        ) : (
          <span className="text-[11px] italic text-muted-foreground">
            No active sprint
          </span>
        )}
      </td>
      <td className="px-4 py-2">
        <MyRoleBadge
          memberRole={project.memberRole}
          canManage={project.canManage}
          size="row"
        />
      </td>
      <td className="px-4 py-2">
        {project.status === "ACTIVE" ? (
          <span className="rounded-full bg-success-tint px-2 py-0.5 text-[11px] font-medium text-success-text">
            Active
          </span>
        ) : (
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground-soft">
            Archived
          </span>
        )}
      </td>
      <td className="px-3 py-2 text-center">
        <StarButton project={project} onStar={onStar} placement="row" />
      </td>
      {/* A menu's clicks reach the row too, although it is drawn elsewhere. */}
      <td className="px-4 py-2 text-right" onClick={(event) => event.stopPropagation()}>
        <ProjectMenu project={project} onStatus={onStatus} />
      </td>
    </tr>
  );
}
