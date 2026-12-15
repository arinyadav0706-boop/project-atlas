"use client";

import { ChevronDown } from "lucide-react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { cn } from "@/shared/lib/utils";
import { BacklogItem } from "@/features/backlog/components/backlog-item";
import { IssueTypeIcon } from "@/features/issues/components/issue-meta";
import type { ListId } from "./list-ids";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";

export function DroppableList({
  listId,
  items,
  canWrite,
  emptyText,
  showEpic = true,
  renderLeading,
  renderTrailing,
}: {
  listId: ListId;
  items: IssueListItemDto[];
  canWrite: boolean;
  emptyText: string;
  // Suppress the per-row epic badge where the surrounding group already names
  // the epic (grouped backlog). Shown by default (sprints, flat backlog).
  showEpic?: boolean;
  renderLeading?: (item: IssueListItemDto) => React.ReactNode;
  renderTrailing?: (item: IssueListItemDto) => React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: listId });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex min-h-12 flex-col gap-1.5 rounded-lg border border-transparent bg-surface-sunken/60 p-1.5 transition-all",
        isOver && "border-primary/50 bg-primary/5 ring-1 ring-primary/20",
      )}
    >
      <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        {items.map((item) => (
          <BacklogItem
            key={item.id}
            item={item}
            canWrite={canWrite}
            showEpic={showEpic}
            leading={renderLeading?.(item)}
            trailing={renderTrailing?.(item)}
          />
        ))}
      </SortableContext>
      {items.length === 0 && (
        <p className="px-1 py-6 text-center text-xs text-muted-foreground">{emptyText}</p>
      )}
    </div>
  );
}

// A collapsible backlog epic group (ADR-0026): header (epic key/title or "No
// epic" + count) over a droppable list. Rows omit the epic badge — the header
// already states it. Dropping a card here reassigns its parent epic.
export function BacklogGroup({
  group,
  collapsed,
  onToggle,
  canWrite,
  renderLeading,
  renderTrailing,
}: {
  group: { listId: ListId; epicKey: string | null; title: string; items: IssueListItemDto[] };
  collapsed: boolean;
  onToggle: () => void;
  canWrite: boolean;
  renderLeading?: (item: IssueListItemDto) => React.ReactNode;
  renderTrailing?: (item: IssueListItemDto) => React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border/80 bg-background p-3 transition-all hover:border-border">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        className="mb-2 flex w-full items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", collapsed && "-rotate-90")} />
        {group.epicKey ? (
          <span className="flex min-w-0 items-center gap-2">
            <IssueTypeIcon type="EPIC" className="h-3.5 w-3.5 shrink-0" />
            <span className="font-mono text-xs text-muted-foreground">{group.epicKey}</span>
            <span className="truncate text-sm font-medium text-foreground">{group.title}</span>
          </span>
        ) : (
          <span className="text-sm font-medium text-foreground">No epic</span>
        )}
        <span className="ml-auto shrink-0 text-xs text-muted-foreground">{group.items.length}</span>
      </button>
      {!collapsed && (
        <DroppableList
          listId={group.listId}
          items={group.items}
          canWrite={canWrite}
          showEpic={false}
          emptyText={
            group.epicKey ? "Drag issues here to add them to this epic." : "Issues with no epic."
          }
          renderLeading={renderLeading}
          renderTrailing={renderTrailing}
        />
      )}
    </div>
  );
}
