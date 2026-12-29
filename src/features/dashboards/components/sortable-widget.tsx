"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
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
  canEdit,
  onEdit,
  currentUserId,
  now,
}: {
  widget: DashboardWidgetDto;
  data: WidgetDataDto | undefined;
  editing: boolean;
  canEdit: boolean;
  onEdit: () => void;
  currentUserId: string;
  now: number;
}) {
  // Destructured: the compiler treats an object holding `setNodeRef` as a ref,
  // so reading `isDragging` off it during render looked like reading a ref.
  const { setNodeRef, isDragging, transform, transition, attributes, listeners } = useSortable({
    id: widget.id,
    disabled: !editing,
  });

  // The wrapper is the grid's direct child, so the column span belongs here.
  // It stays in its slot (dnd-kit measures it without transforms anyway) and
  // the card inside moves, so Stitch 17b's dashed placeholder can mark the
  // slot the carried card will land in.
  return (
    <div
      ref={setNodeRef}
      className={cn("relative min-w-0", widgetSpanClass(widget.width), isDragging && "z-10")}
    >
      {isDragging && (
        <div
          aria-hidden
          className="absolute inset-0 rounded-[14px] border-[1.5px] border-dashed border-eagle bg-[rgba(39,110,202,0.06)]"
        />
      )}
      <div
        className="relative h-full"
        style={{
          transform: CSS.Transform.toString(transform),
          transition: transition,
        }}
      >
        <WidgetCard
          widget={widget}
          data={data}
          editing={editing}
          canEdit={canEdit}
          onEdit={onEdit}
          currentUserId={currentUserId}
          now={now}
          // Stitch 17b: the card lifts and tilts while it is carried.
          className={cn(
            isDragging &&
              "translate-x-1 -translate-y-1.5 rotate-[1.5deg] border-2 border-solid border-eagle shadow-[0_16px_36px_rgba(11,13,18,0.14)]",
          )}
          dragHandle={
            editing ? (
              <button
                type="button"
                aria-label={`Reorder ${widget.title}`}
                {...attributes}
                {...listeners}
                className={cn(
                  // 18px in the row like Stitch's glyph; the 24px box is the hit area.
                  "-m-[3px] inline-flex size-6 cursor-grab touch-none items-center justify-center rounded-md transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus active:cursor-grabbing",
                  isDragging
                    ? "text-eagle"
                    : "text-[#8C929C] hover:text-foreground dark:text-control-off",
                )}
              >
                <MaterialSymbol name={ms.drag_indicator} size={18} />
              </button>
            ) : null
          }
        />
      </div>
    </div>
  );
}
