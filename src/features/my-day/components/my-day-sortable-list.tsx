"use client";

import { useEffect } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  PLAN_HANDLE_CLASS,
  PLAN_LIST_CLASS,
  PLAN_LIST_LABEL,
  PlanRowContent,
  planRowClass,
  type PlanListProps,
  type PlanRowProps,
} from "@/features/my-day/components/my-day-plan-row";

// The plan with drag and drop (40_my_day BR-5). @dnd-kit loads with this
// module, apart from Home (PERF-26); `MyDayPanel` swaps it in for the static
// list once the plan has two items to order.

export function SortablePlanList({
  items,
  today,
  busy,
  onReorder,
  onTick,
  onRemove,
  onMounted,
}: PlanListProps & { onMounted?: () => void }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = items.map((i) => i.id);
  const keyOf = (id: string | number) => items.find((i) => i.id === id)?.issue.key ?? "the item";
  const positionOf = (id: string | number | undefined) => (id === undefined ? 0 : ids.indexOf(String(id)) + 1);

  useEffect(() => onMounted?.(), [onMounted]);

  // Spoken by dnd-kit's live region while moving by keyboard.
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${keyOf(active.id)}, position ${positionOf(active.id)} of ${ids.length}.`,
    onDragOver: ({ active, over }) =>
      over ? `${keyOf(active.id)} is at position ${positionOf(over.id)} of ${ids.length}.` : `${keyOf(active.id)} is not over a position.`,
    onDragEnd: ({ active, over }) =>
      over ? `Moved ${keyOf(active.id)} to position ${positionOf(over.id)} of ${ids.length}.` : `${keyOf(active.id)} was dropped back.`,
    onDragCancel: ({ active }) => `Moving ${keyOf(active.id)} was cancelled.`,
  };

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    onReorder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            "To reorder, press Space or Enter to pick up the item, use the up and down arrow keys to move it, then Space or Enter to drop it, or Escape to cancel.",
        },
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ol aria-label={PLAN_LIST_LABEL} className={PLAN_LIST_CLASS}>
          {items.map((item) => (
            <SortableRow key={item.id} item={item} today={today} busy={busy} onTick={onTick} onRemove={onRemove} />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function SortableRow(props: PlanRowProps) {
  const { item } = props;
  // No new move while a save is in flight, so two reorders never race.
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: props.busy,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={planRowClass(isDragging)}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Reorder ${item.issue.key}`}
        data-focus-key={`handle:${item.id}`}
        className={PLAN_HANDLE_CLASS}
      >
        <MaterialSymbol name={ms.drag_indicator} size={18} />
      </button>
      <PlanRowContent {...props} />
    </li>
  );
}
