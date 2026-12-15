"use client";

import Link from "next/link";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/shared/lib/utils";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import { useIssueDrawerLink } from "@/features/issues/components/drawer/use-issue-drawer-link";
import {
  PRIORITY_META,
  TypeIcon,
  formatDue,
} from "@/features/issues/components/issue-list-parts";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";

// A board card, from Stitch 07: type and key; the title in two lines; the
// blocked badge, labels, components and epic; then priority, due date,
// subtasks and the assignee under a hairline. Draggable only when the viewer
// can write (VIEWER gets a static card, BR-5). The board's PointerSensor needs
// 5px of movement, so a plain click falls through to the link.

const CHIP = "inline-flex max-w-full items-center rounded-full px-2 py-0.5 text-[11px] font-medium";
/** Stitch 07 draws Medium as "=", where the Issues page uses a grip. */
const priorityIcon = (priority: IssueListItemDto["priority"]) =>
  priority === "MEDIUM" ? "equal:opsz=24" : PRIORITY_META[priority].icon;

export function BoardCard({
  item,
  canWrite,
  overlay = false,
  hideEpic = false,
  thisYear,
}: {
  item: IssueListItemDto;
  canWrite: boolean;
  overlay?: boolean;
  hideEpic?: boolean;
  thisYear: number;
}) {
  const sortable = useSortable({ id: item.id, disabled: !canWrite || overlay });
  const open = useIssueDrawerLink()(item.key);
  const done = item.status === "DONE";
  const priority = PRIORITY_META[item.priority];
  const style = {
    transform: CSS.Transform.toString(sortable.transform),
    transition: sortable.transition,
  };
  const dragProps = canWrite && !overlay ? { ...sortable.attributes, ...sortable.listeners } : {};
  const chips = [
    ...(item.labels ?? []).map((l) => ({ id: `l-${l.id}`, name: l.name, epic: false })),
    ...(item.components ?? []).map((c) => ({ id: `c-${c.id}`, name: c.name, epic: false })),
    ...(item.epicTitle && !hideEpic ? [{ id: "epic", name: item.epicTitle, epic: true }] : []),
  ];

  return (
    <div
      ref={overlay ? undefined : sortable.setNodeRef}
      style={overlay ? undefined : style}
      {...dragProps}
      className={cn(
        "flex flex-col gap-2 rounded-[10px] border border-border bg-surface p-3 shadow-card transition-all hover:border-border-strong",
        canWrite && "cursor-grab active:cursor-grabbing",
        sortable.isDragging && !overlay && "opacity-40",
        // Stitch's lifted card: a blue edge, a slight tilt and a deep shadow.
        overlay && "rotate-[1.5deg] cursor-grabbing border-eagle shadow-overlay",
      )}
    >
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5">
          <TypeIcon type={item.type} />
          <span
            className={cn(
              "font-mono text-xs font-semibold",
              overlay ? "text-eagle" : "text-muted-foreground",
            )}
          >
            {item.key}
          </span>
        </span>
        {done && (
          <span className="text-cat-green-ink" title="Done">
            <MaterialSymbol name="check_circle:opsz=24" size={16} />
          </span>
        )}
      </div>

      <Link
        // Opens the drawer over the board (04_issues BR-15).
        href={open.href}
        // A click that ends a drag must not also open the issue, and the
        // browser's own link drag must not take over the gesture.
        draggable={false}
        onClick={(e) => {
          if (sortable.isDragging) e.preventDefault();
          else open.onClick(e);
        }}
        className={cn(
          "line-clamp-2 rounded text-sm font-medium leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
          done
            ? "text-muted-foreground line-through decoration-muted-foreground/60"
            : cn("text-foreground", !overlay && "hover:underline"),
          overlay && "font-semibold",
        )}
      >
        {item.title}
      </Link>

      {(item.blockedBy || chips.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {!!item.blockedBy && (
            <span className={cn(CHIP, "gap-1 bg-danger-tint font-semibold text-danger-ink")}>
              <MaterialSymbol name="link_off:opsz=24" size={12} />
              Blocked by {item.blockedBy}
            </span>
          )}
          {chips.map((chip) => (
            <span
              key={chip.id}
              className={cn(
                CHIP,
                "truncate",
                chip.epic ? "bg-cat-violet-tint text-cat-violet-ink" : "bg-muted text-muted-foreground",
              )}
            >
              {chip.name}
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between border-t border-border-subtle pt-1 text-xs text-muted-foreground">
        <div className="flex items-center gap-2.5">
          <span className={priority.tone} title={`${priority.label} priority`}>
            <MaterialSymbol name={priorityIcon(item.priority)} size={16} />
            <span className="sr-only">{priority.label} priority</span>
          </span>
          {item.dueDate && (
            <span
              className={cn(
                "text-[11px] font-medium",
                item.dueOverdue && !done ? "text-danger-ink" : "text-muted-foreground",
              )}
              title={item.dueOverdue && !done ? "Overdue" : "Due date"}
            >
              {formatDue(item.dueDate, thisYear)}
            </span>
          )}
          {item.subtaskProgress && (
            <span className="flex items-center gap-0.5 text-[11px]" title="Subtasks done">
              <MaterialSymbol name="check_box:opsz=24" size={13} />
              {item.subtaskProgress.done}/{item.subtaskProgress.total}
            </span>
          )}
        </div>
        {item.assignee && (
          <UserAvatar
            name={item.assignee.name}
            src={item.assignee.avatarUrl}
            className={cn("size-6 text-[10px]", overlay && "ring-2 ring-surface")}
            title={item.assignee.name}
            alt={item.assignee.name}
          />
        )}
      </div>
    </div>
  );
}
