"use client";

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import {
  ColumnHeader,
  GroupFooter,
  IssueRow,
  type GroupState,
} from "@/features/issues/components/issue-group";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";
import type { ListId } from "./list-ids";

// One planning list (a sprint, the backlog, or one epic group): the Issues
// page's table (Stitch 06 row, 08's columns) made droppable, with its paging
// footer (06_backlog BR-10). The table scrolls inside its card on narrow
// screens rather than squeezing Key and Title to nothing.

// A drop ends with a click on whatever was under the pointer, and a row opens
// its issue on click. The view stamps the end of each drag; a click right
// after one is the drop's, not the user's.
let lastDragEnd = 0;
export function markDragEnd() {
  lastDragEnd = Date.now();
}

function SortableIssueRow({
  item,
  draggable,
  selectable,
  selected,
  onSelect,
  thisYear,
}: {
  item: IssueListItemDto;
  draggable: boolean;
  selectable: boolean;
  selected: boolean;
  onSelect: (id: string, on: boolean) => void;
  thisYear: number;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: !draggable,
  });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...(draggable ? { ...attributes, ...listeners } : {})}
      // Not a button: the row holds a link and a checkbox of its own.
      role={draggable ? "listitem" : undefined}
      aria-roledescription={draggable ? "Draggable issue" : undefined}
      onClickCapture={(event) => {
        if (Date.now() - lastDragEnd < 250) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      className={cn(
        "relative",
        draggable && "touch-none",
        isDragging && "z-10 opacity-40",
      )}
    >
      <IssueRow
        item={item}
        selectable={selectable}
        selected={selected}
        onSelect={onSelect}
        thisYear={thisYear}
      />
    </div>
  );
}

/** The card the pointer carries while dragging. */
export function DragRow({ item, thisYear }: { item: IssueListItemDto; thisYear: number }) {
  return (
    <div className="cursor-grabbing overflow-hidden rounded-lg shadow-pop ring-1 ring-eagle/40">
      <IssueRow item={item} selectable={false} selected={false} onSelect={() => {}} thisYear={thisYear} />
    </div>
  );
}

export function PlanningList({
  listId,
  state,
  draggable,
  selectable,
  selected,
  onSelect,
  canCreate,
  onCreate,
  onShowMore,
  onPage,
  onPageSize,
  onViewAll,
  sizes = true,
  empty,
  thisYear,
}: {
  listId: ListId;
  state: GroupState;
  draggable: boolean;
  selectable: boolean;
  selected: ReadonlySet<string>;
  onSelect: (id: string, on: boolean) => void;
  canCreate: boolean;
  onCreate: () => void;
  onShowMore: () => void;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
  onViewAll?: () => void;
  sizes?: boolean;
  /** Said in the dashed drop zone when the list has nothing (Stitch 08). */
  empty: string;
  thisYear: number;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: listId, disabled: !draggable });

  if (state.items.length === 0 && state.total === 0) {
    return (
      <div className="bg-surface p-4">
        <div
          ref={setNodeRef}
          className={cn(
            "flex h-[72px] items-center justify-center rounded-[10px] border-2 border-dashed bg-surface-sunken text-xs font-medium text-muted-foreground transition-colors",
            isOver ? "border-eagle bg-accent-tint text-accent" : "border-outline-variant",
          )}
        >
          <span className="flex items-center gap-2">
            {draggable && (
              <MaterialSymbol name="arrow_downward:opsz=24" size={16} className="text-hint" />
            )}
            {empty}
          </span>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={onCreate}
            className="mt-2 flex h-9 w-full items-center gap-2 rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-sunken hover:text-eagle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <MaterialSymbol name="add:opsz=24" size={16} />
            Create issue
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "transition-shadow",
        isOver && "ring-2 ring-inset ring-eagle/40",
      )}
    >
      <div className="overflow-x-auto">
        <div className="min-w-[880px]">
          <ColumnHeader selectable={selectable} />
          <div
            role={draggable ? "list" : undefined}
            aria-busy={state.loading}
            className={cn(state.loading && "opacity-60 transition-opacity")}
          >
            <SortableContext items={state.items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
              {state.items.map((item) => (
                <SortableIssueRow
                  key={item.id}
                  item={item}
                  draggable={draggable}
                  selectable={selectable}
                  selected={selected.has(item.id)}
                  onSelect={onSelect}
                  thisYear={thisYear}
                />
              ))}
            </SortableContext>
          </div>
        </div>
      </div>
      {canCreate && (
        <button
          type="button"
          onClick={onCreate}
          className="flex h-10 w-full items-center gap-2 bg-surface px-4 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-sunken hover:text-eagle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
        >
          <MaterialSymbol name="add:opsz=24" size={16} />
          Create issue
        </button>
      )}
      <GroupFooter
        state={state}
        onShowMore={onShowMore}
        onPage={onPage}
        onPageSize={onPageSize}
        onViewAll={onViewAll}
        sizes={sizes}
      />
    </div>
  );
}
