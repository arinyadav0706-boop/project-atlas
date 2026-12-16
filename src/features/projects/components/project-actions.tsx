"use client";

import Link from "next/link";
import { Archive, ArchiveRestore, Settings } from "lucide-react";
import { DotsLine, StarShape } from "@/shared/components/icons/line-icons";
import type { ProjectDirectoryItemDto } from "@/features/projects/types/project-directory.types";
import type { ProjectStatusDto } from "@/features/projects/types/project.types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";

export interface ProjectHandlers {
  onStar: (project: ProjectDirectoryItemDto) => void;
  onStatus: (project: ProjectDirectoryItemDto, status: ProjectStatusDto) => void;
}

/**
 * Stitch's bare star: gold when on, a grey outline when off. On a card the
 * padding and the negative margin keep the 16px drawing but give a 24px
 * target; in a table row Stitch draws the bare button, and the padding would
 * push the star 2.5px below its place in the 49px row.
 */
export function StarButton({
  project,
  onStar,
  placement = "card",
}: Pick<ProjectHandlers, "onStar"> & {
  project: ProjectDirectoryItemDto;
  placement?: "card" | "row";
}) {
  return (
    <button
      type="button"
      // The label stays the same; `aria-pressed` says whether it is on.
      aria-label={`Star ${project.name}`}
      aria-pressed={project.starred}
      title={project.starred ? "Starred" : "Star project"}
      onClick={() => onStar(project)}
      className={cn(
        "rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
        placement === "card" && "-m-1 inline-flex p-1 align-middle",
        project.starred
          ? "text-star stroke-star-edge transition-transform hover:scale-110"
          : "text-star-empty transition-colors hover:text-star",
      )}
    >
      <StarShape
        on={project.starred}
        className={cn("size-4", placement === "row" && "mx-auto block")}
      />
    </button>
  );
}

/** A ⋯ button as Stitch draws it: `row` in table rows, `card` in card headers. */
export const DOTS_BUTTON = {
  row: "rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus [&>svg]:size-3.5",
  card: "rounded-md p-1 text-muted-foreground transition-colors hover:bg-surface-sunken hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus [&>svg]:size-4",
} as const;

/** The ⋯ menu of one project. */
export function ProjectMenu({
  project,
  onStatus,
}: Pick<ProjectHandlers, "onStatus"> & { project: ProjectDirectoryItemDto }) {
  const archived = project.status === "ARCHIVED";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`More actions for ${project.name}`}
          className={DOTS_BUTTON.row}
        >
          <DotsLine />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link href={`/projects/${project.id}/settings`} prefetch={false}>
            <Settings className="mr-2 size-4 text-muted-foreground" aria-hidden />
            Settings
          </Link>
        </DropdownMenuItem>
        {project.canManage && (
          <DropdownMenuItem
            onSelect={() => onStatus(project, archived ? "ACTIVE" : "ARCHIVED")}
          >
            {archived ? (
              <ArchiveRestore className="mr-2 size-4 text-muted-foreground" aria-hidden />
            ) : (
              <Archive className="mr-2 size-4 text-muted-foreground" aria-hidden />
            )}
            {archived ? "Restore" : "Archive"}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
