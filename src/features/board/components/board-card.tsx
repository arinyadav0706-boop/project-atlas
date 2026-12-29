"use client";

import Link from "next/link";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/shared/lib/utils";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { useIssueDrawerLink } from "@/features/issues/components/drawer/use-issue-drawer-link";
import { LINKS_ANCHOR } from "@/features/issues/lib/issue-drawer-url";
import {
  PRIORITY_META,
  TYPE_META,
  formatDue,
} from "@/features/issues/components/issue-list-parts";
import type { MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";
import { ChecklistProgressChip } from "@/features/checklists/components/checklist-progress-chip";

// A board card, from Stitch 07: type and key; the title in two lines; the
// blocked badge, labels, components and epic; then priority, due date,
// subtasks and the assignee under a hairline. Draggable only when the viewer
// can write (VIEWER gets a static card, BR-5). The board's PointerSensor needs
// 5px of movement, so a plain click falls through to the link.

const CHIP = "inline-flex max-w-full items-center rounded-full px-2 py-0.5 text-[11px] font-medium";
// Stitch 07 sets its symbols at optical size 20, weight 450, a touch heavier
// than the Issues list's; and it draws Medium as "=", where the list uses a grip.
const PRIORITY_ICON: Record<IssueListItemDto["priority"], MaterialSymbolName> = {
  HIGHEST: ms.keyboard_double_arrow_up_wght450,
  HIGH: ms.keyboard_arrow_up_wght450,
  MEDIUM: ms.equal_wght450,
  LOW: ms.keyboard_arrow_down_wght450,
  LOWEST: ms.keyboard_double_arrow_down_wght450,
};
const TYPE_ICON: Record<IssueListItemDto["type"], MaterialSymbolName> = {
  BUG: ms.bug_report_wght450,
  STORY: ms.bookmark_wght450,
  TASK: ms.check_box_wght450,
  EPIC: ms.bolt_wght450,
  SUBTASK: ms.subdirectory_arrow_right_wght450,
};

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
        // Stitch's `shadow-2xs` is not a class in its Tailwind, so the card
        // sits flat on its hairline.
        "relative flex flex-col gap-2 rounded-[10px] border border-border bg-surface p-3 transition-all hover:border-border-strong",
        canWrite && "cursor-grab active:cursor-grabbing",
        sortable.isDragging && !overlay && "opacity-40",
        // Stitch's lifted card: a blue edge, a slight tilt and a deep shadow.
        overlay &&
          "rotate-[1.5deg] cursor-grabbing border-brand shadow-[0_12px_32px_rgba(16,24,40,0.18)]",
      )}
    >
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5">
          <span title={TYPE_META[item.type].label} className={cn("inline-flex shrink-0", TYPE_META[item.type].tone)}>
            <MaterialSymbol name={TYPE_ICON[item.type]} size={16} />
            <span className="sr-only">{TYPE_META[item.type].label}</span>
          </span>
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
            <MaterialSymbol name={ms.check_circle_wght450} size={16} />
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
          // Stretched over the card, so a click anywhere on it opens the issue
          // (audit P-13); the blocked chip sits above it.
          "line-clamp-2 rounded text-sm font-medium leading-snug after:absolute after:inset-0 after:z-[1] after:rounded-[10px] after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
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
            <a
              href={`${open.href}#${LINKS_ANCHOR}`}
              draggable={false}
              onClick={(e) => {
                if (sortable.isDragging) return e.preventDefault();
                if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                window.history.pushState(null, "", `${open.href}#${LINKS_ANCHOR}`);
              }}
              title={`See what is blocking ${item.key}`}
              className={cn(
                CHIP,
                "relative z-10 gap-1 bg-danger-tint font-semibold text-danger-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
              )}
            >
              <MaterialSymbol name={ms.link_off_wght450} size={12} />
              Blocked by {item.blockedBy}
            </a>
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
            <MaterialSymbol name={PRIORITY_ICON[item.priority]} size={16} />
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
              <MaterialSymbol name={ms.check_box_wght450} size={13} />
              {item.subtaskProgress.done}/{item.subtaskProgress.total}
            </span>
          )}
          {item.checklistProgress && (
            <ChecklistProgressChip
              done={item.checklistProgress.done}
              total={item.checklistProgress.total}
            />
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
