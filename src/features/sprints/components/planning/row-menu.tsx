"use client";

import Link from "next/link";
import { MoreHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/shared/components/ui/dropdown-menu";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";


// Per-row "…" actions menu (the non-drag path): open the issue, and move it
// between the backlog and any sprint via the move endpoint (ADR-0014).
export function RowMenu({
  projectId,
  item,
  currentSprintId,
  sprintOptions,
  onMove,
}: {
  projectId: string;
  item: IssueListItemDto;
  currentSprintId: string | null;
  sprintOptions: { id: string; name: string }[];
  onMove: (item: IssueListItemDto, targetSprintId: string | null) => void;
}) {
  const addTargets = sprintOptions.filter((s) => s.id !== currentSprintId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Issue actions"
        // Don't let the trigger start a drag on the row.
        onPointerDown={(e: React.PointerEvent) => e.stopPropagation()}
        className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <MoreHorizontal className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link href={`/projects/${projectId}/issues/${item.id}`}>Open issue</Link>
        </DropdownMenuItem>
        {currentSprintId !== null && (
          <DropdownMenuItem onSelect={() => onMove(item, null)}>
            Remove from sprint
          </DropdownMenuItem>
        )}
        {addTargets.map((s) => (
          <DropdownMenuItem key={s.id} onSelect={() => onMove(item, s.id)}>
            Move to {s.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
