"use client";

import { ChevronUp, ChevronDown } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { Badge } from "@/shared/components/ui/badge";
import {
  CompleteSprintButton,
  DeleteSprintButton,
  EditSprintButton,
  StartSprintButton,
} from "../sprint-controls";
import { DroppableList } from "./droppable-list";
import { sprintListId } from "./list-ids";
import type { SprintWithProgressDto } from "@/features/sprints/types/sprint.types";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";

export function SprintSection({
  sprint,
  items,
  canWrite,
  canManage,
  onChanged,
  completeTargets,
  queuePosition,
  renderLeading,
  renderTrailing,
}: {
  sprint: SprintWithProgressDto;
  items: IssueListItemDto[];
  canWrite: boolean;
  canManage: boolean;
  onChanged: () => void;
  completeTargets: { id: string; name: string }[];
  queuePosition: {
    canMoveUp: boolean;
    canMoveDown: boolean;
    onMove: (direction: "up" | "down") => void;
  } | null;
  renderLeading?: (item: IssueListItemDto) => React.ReactNode;
  renderTrailing?: (item: IssueListItemDto) => React.ReactNode;
}) {
  const done = items.filter((i) => i.status === "DONE").length;
  const total = items.length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const overdue =
    sprint.status === "ACTIVE" && sprint.endDate ? new Date(sprint.endDate) < new Date() : false;

  return (
    <section className="rounded-xl border border-border/80 bg-background p-4 backdrop-blur-sm transition-all hover:border-border">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">{sprint.name}</h3>
          <Badge variant={sprint.status === "ACTIVE" ? "accent" : "outline"}>
            {sprint.status === "ACTIVE" ? "Active" : "Planned"}
          </Badge>
        </div>
        {canManage && (
          <div className="flex items-center gap-2">
            {queuePosition && (canManage) && (
              <div className="flex items-center">
                <button
                  type="button"
                  aria-label="Move sprint up"
                  disabled={!queuePosition.canMoveUp}
                  onClick={() => queuePosition.onMove("up")}
                  className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Move sprint down"
                  disabled={!queuePosition.canMoveDown}
                  onClick={() => queuePosition.onMove("down")}
                  className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              </div>
            )}
            <EditSprintButton sprint={sprint} onChanged={onChanged} />
            <DeleteSprintButton sprint={sprint} onChanged={onChanged} />
            {sprint.status === "PLANNED" && (
              <StartSprintButton sprint={sprint} onChanged={onChanged} />
            )}
            {sprint.status === "ACTIVE" && (
              <CompleteSprintButton
                sprint={sprint}
                targets={completeTargets}
                onChanged={onChanged}
              />
            )}
          </div>
        )}
      </div>

      {sprint.goal && <p className="mb-2 text-xs text-muted-foreground">{sprint.goal}</p>}
      <p className="mb-2 text-xs text-muted-foreground">
        {sprint.startDate || sprint.endDate ? formatDateRange(sprint.startDate, sprint.endDate) : "No dates set"}
        {durationDays(sprint.startDate, sprint.endDate) !== null && (
          <span className="ml-2">· {durationDays(sprint.startDate, sprint.endDate)} days</span>
        )}
        <span className="ml-2">· {total} {total === 1 ? "issue" : "issues"}</span>
        {overdue && <span className="ml-2 font-medium text-destructive">Overdue</span>}
      </p>
      <div className="mb-3 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-sunken">
          <div
            className={cn("h-full rounded-full transition-all", overdue ? "bg-destructive" : "bg-primary")}
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="text-micro font-medium tabular-nums text-muted-foreground">
          {done}/{total} done ({pct}%)
        </span>
      </div>

      <DroppableList
        listId={sprintListId(sprint.id)}
        items={items}
        canWrite={canWrite}
        emptyText="Drag issues here to plan this sprint."
        renderLeading={renderLeading}
        renderTrailing={renderTrailing}
      />
    </section>
  );
}

export function durationDays(startIso: string | null, endIso: string | null): number | null {
  if (!startIso || !endIso) return null;
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
  if (ms <= 0) return null;
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

export function formatDateRange(startIso: string | null, endIso: string | null): string {
  const fmt = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  if (startIso && endIso) return `${fmt(startIso)} – ${fmt(endIso)}`;
  if (startIso) return `Starts ${fmt(startIso)}`;
  if (endIso) return `Ends ${fmt(endIso)}`;
  return "";
}
