"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import { cn } from "@/shared/lib/utils";
import { WidgetCard, widgetSpanClass } from "@/features/dashboards/components/widget-card";
import type {
  DashboardWidgetDto,
  WidgetDataDto,
} from "@/features/dashboards/types/dashboard.types";

// A card that can be dragged into a new position.
//
// The grip is the handle, not the whole card — a card is full of links (an
// issue, the number), and making the card itself draggable would swallow them.
export function SortableWidget({
  widget,
  data,
  editing,
  onEdit,
  currentUserId,
  now,
}: {
  widget: DashboardWidgetDto;
  data: WidgetDataDto | undefined;
  editing: boolean;
  onEdit: () => void;
  currentUserId: string;
  now: number;
}) {
  const sortable = useSortable({ id: widget.id, disabled: !editing });

  // The wrapper is the grid's direct child, so the column span belongs here;
  // `display: contents` would drop the very box dnd-kit needs to transform.
  return (
    <div
      ref={sortable.setNodeRef}
      style={{
        transform: CSS.Transform.toString(sortable.transform),
        transition: sortable.transition,
      }}
      className={cn("relative min-w-0", widgetSpanClass(widget.width), sortable.isDragging && "z-10")}
    >
      <WidgetCard
        widget={widget}
        data={data}
        editing={editing}
        onEdit={onEdit}
        currentUserId={currentUserId}
        now={now}
        // Stitch 17b: the card lifts and tilts while it is carried.
        className={cn(
          sortable.isDragging &&
            "rotate-[1.5deg] border-2 border-solid border-accent shadow-pop",
        )}
        dragHandle={
          editing ? (
            <button
              type="button"
              aria-label={`Reorder ${widget.title}`}
              {...sortable.attributes}
              {...sortable.listeners}
              className={cn(
                "-ml-1 inline-flex size-6 cursor-grab touch-none items-center justify-center rounded-md transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus active:cursor-grabbing",
                sortable.isDragging ? "text-accent" : "text-hint hover:text-foreground",
              )}
            >
              <MaterialSymbol name="drag_indicator" size={18} />
            </button>
          ) : null
        }
      />
    </div>
  );
}
