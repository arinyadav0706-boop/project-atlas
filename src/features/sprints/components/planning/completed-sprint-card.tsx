"use client";

import { Badge } from "@/shared/components/ui/badge";
import { DeleteSprintButton } from "../sprint-controls";
import { formatDateRange } from "./sprint-section";
import type { SprintWithProgressDto } from "@/features/sprints/types/sprint.types";

// A completed sprint in the history section: name, dates, final progress, and a
// delete control (LEAD). Read-only otherwise — its issue set is the record.
export function CompletedSprintCard({
  sprint,
  canManage,
  onChanged,
}: {
  sprint: SprintWithProgressDto;
  canManage: boolean;
  onChanged: () => void;
}) {
  const { doneIssues, totalIssues } = sprint.progress;
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-border/70 bg-background px-3 py-2 text-xs transition-colors hover:bg-muted/30">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate text-xs font-semibold text-foreground">{sprint.name}</span>
          <Badge variant="outline">Completed</Badge>
        </div>
        <span className="text-xs text-muted-foreground">
          {formatDateRange(sprint.startDate, sprint.endDate)}
          {sprint.startDate || sprint.endDate ? " · " : ""}
          {doneIssues}/{totalIssues} done
        </span>
      </div>
      {canManage && <DeleteSprintButton sprint={sprint} onChanged={onChanged} />}
    </div>
  );
}
