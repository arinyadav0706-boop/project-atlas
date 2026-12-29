"use client";

import { useRef } from "react";
import { UserAvatar } from "@/shared/components/ui/avatar";
import {
  MaterialSymbol,
  type MaterialSymbolName,
} from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";
import {
  PRIORITY_META,
  statusPillClass,
} from "@/features/issues/components/issue-list-parts";
import {
  AssigneeItems,
  PriorityItems,
  SprintItems,
  StoryPointItems,
  canHavePoints,
  StatusItems,
  canPlanSprint,
  formatDay,
  useIssueWrites,
  type DetailMember,
} from "@/features/issues/components/detail/issue-fields";
import type { IssueDetailDto, IssueSprintDto } from "@/features/issues/types/issue.types";

// Stitch 10's control row: status, assignee, priority, sprint and due date as
// pills on one line, each opening the same menu as the page's Details card
// (issue-fields.tsx). No story points: those are set through ⋯ Edit issue.

const PILL =
  "inline-flex h-7 shrink-0 items-center rounded-full border px-2.5 text-[12px] transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";
const ACTIVE = "hover:opacity-85 disabled:opacity-50 data-[state=open]:opacity-85";
const NEUTRAL = "border-border bg-surface-sunken font-medium text-foreground-soft";
const DANGER =
  "border-[#FFD8D8] bg-danger-tint font-semibold text-danger-ink dark:border-danger-line";

/**
 * Stitch 10 rims the status pill in a line of its own hue (#D2E4F9 on the blue
 * In Progress). The other status colours take the same step of their scale.
 */
const STATUS_LINE: Record<string, string> = {
  slate: "border-border",
  sky: "border-[#D2E4F9] dark:border-accent-line",
  amber: "border-[#FFE8CC] dark:border-transparent",
  emerald: "border-[#D3F9D8] dark:border-transparent",
  violet: "border-[#E5DBFF] dark:border-transparent",
  rose: "border-[#FFDEEB] dark:border-transparent",
  orange: "border-[#FFE8CC] dark:border-transparent",
  teal: "border-[#C5F6FA] dark:border-transparent",
};

/** The priority icons at Stitch 10's optical size (20). */
const PRIORITY_ICON: Record<IssueDetailDto["priority"], MaterialSymbolName> = {
  HIGHEST: ms.keyboard_double_arrow_up,
  HIGH: ms.keyboard_arrow_up,
  MEDIUM: ms.drag_handle,
  LOW: ms.keyboard_arrow_down,
  LOWEST: ms.keyboard_double_arrow_down,
};

function Chevron({ muted = false }: { muted?: boolean }) {
  return (
    <MaterialSymbol
      name={ms.expand_more}
      size={14}
      className={muted ? "text-muted-foreground" : undefined}
    />
  );
}

/** A pill that opens a menu, or the same pill as plain text for a viewer. */
function PillMenu({
  label,
  enabled,
  busy,
  className,
  quiet = false,
  value,
  children,
}: {
  label: string;
  enabled: boolean;
  busy: boolean;
  className: string;
  /** A grey chevron, on the neutral pills. */
  quiet?: boolean;
  value: React.ReactNode;
  children: React.ReactNode;
}) {
  if (!enabled) return <span className={cn(PILL, className)}>{value}</span>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={busy}
          aria-label={label}
          className={cn(PILL, ACTIVE, className)}
        >
          {value}
          <Chevron muted={quiet} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function IssueControlRow({
  issue,
  members,
  sprints,
  thisYear,
}: {
  issue: IssueDetailDto;
  members: DetailMember[];
  sprints: IssueSprintDto[];
  thisYear: number;
}) {
  const { locked, canEdit, patch, changeStatus, setSprint, setDay } =
    useIssueWrites(issue);
  const priority = PRIORITY_META[issue.priority];
  const due = issue.dueDate?.slice(0, 10) ?? null;
  const overdue = issue.dueOverdue === true;

  return (
    <div
      role="group"
      aria-label="Issue fields"
      className="-mx-1 flex items-center gap-2 overflow-x-auto whitespace-nowrap px-1 pb-1"
    >
      <PillMenu
        label={`Status: ${issue.workflowStatus.name}`}
        enabled={canEdit}
        busy={locked}
        className={cn(
          "gap-1.5 font-semibold",
          statusPillClass(issue.workflowStatus.color),
          STATUS_LINE[issue.workflowStatus.color] ?? STATUS_LINE.slate,
        )}
        value={
          <>
            <span className="size-1.5 rounded-full bg-current" aria-hidden />
            {issue.workflowStatus.name}
          </>
        }
      >
        <StatusItems issue={issue} onPick={(s) => void changeStatus(s)} />
      </PillMenu>

      <PillMenu
        label="Change assignee"
        enabled={canEdit}
        busy={locked}
        quiet
        className={cn(
          "gap-1.5 border-border bg-muted font-medium text-foreground-soft",
          issue.assignee && "pl-1",
        )}
        value={
          issue.assignee ? (
            <>
              <UserAvatar
                name={issue.assignee.name}
                src={issue.assignee.avatarUrl}
                className="size-5 text-[10px]"
              />
              {issue.assignee.name}
            </>
          ) : (
            <span className="text-muted-foreground">Unassigned</span>
          )
        }
      >
        <AssigneeItems issue={issue} members={members} onPick={patch} />
      </PillMenu>

      <PillMenu
        label="Change priority"
        enabled={canEdit}
        busy={locked}
        className={cn(
          "gap-1",
          issue.priority === "HIGHEST"
            ? DANGER
            : cn(NEUTRAL, "font-semibold", priority.tone),
        )}
        value={
          <>
            <MaterialSymbol name={PRIORITY_ICON[issue.priority]} size={16} />
            {priority.label}
          </>
        }
      >
        <PriorityItems issue={issue} onPick={patch} />
      </PillMenu>

      {canHavePoints(issue) && (
        <PillMenu
          label={
            issue.storyPoints !== null
              ? `Story points: ${issue.storyPoints}. Change story points`
              : "Set story points"
          }
          enabled={canEdit}
          busy={locked}
          quiet
          className={cn(
            "gap-[5px] tabular-nums",
            NEUTRAL,
            issue.storyPoints === null && "text-muted-foreground",
          )}
          value={
            <>
              <MaterialSymbol name={ms.numbers} size={14} className="text-muted-foreground" />
              {issue.storyPoints !== null ? `${issue.storyPoints} pts` : "Points"}
            </>
          }
        >
          <StoryPointItems issue={issue} onPick={patch} />
        </PillMenu>
      )}

      {/* Subtasks follow their parent's sprint (26_subtasks BR-5). */}
      <PillMenu
        label="Change sprint"
        enabled={canEdit && canPlanSprint(issue)}
        busy={locked}
        quiet
        className={cn("gap-[5px]", NEUTRAL)}
        value={
          <>
            <MaterialSymbol
              name={ms.cached}
              size={14}
              className="text-muted-foreground"
            />
            {issue.sprint?.name ?? "Backlog"}
          </>
        }
      >
        <SprintItems issue={issue} sprints={sprints} onPick={setSprint} />
      </PillMenu>

      <DuePill
        value={due}
        label={due ? formatDay(due, thisYear) : "Due date"}
        overdue={overdue}
        enabled={canEdit}
        busy={locked}
        onChange={(day) => setDay("dueDate", day)}
      />
    </div>
  );
}

/** The browser's own date picker behind a pill; clearing is in the meta column. */
function DuePill({
  value,
  label,
  overdue,
  enabled,
  busy,
  onChange,
}: {
  value: string | null;
  label: string;
  overdue: boolean;
  enabled: boolean;
  busy: boolean;
  onChange: (day: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const className = cn(
    "gap-[5px]",
    overdue ? DANGER : NEUTRAL,
    !value && "text-muted-foreground",
  );
  const content = (
    <>
      <MaterialSymbol name={ms.event} size={14} />
      {label}
      {overdue && <span className="sr-only">(overdue)</span>}
    </>
  );
  if (!enabled) return <span className={cn(PILL, className)}>{content}</span>;

  return (
    <span className="relative shrink-0">
      <button
        type="button"
        disabled={busy}
        aria-label={value ? `Due date: ${label}. Change due date` : "Set due date"}
        className={cn(PILL, ACTIVE, className)}
        onClick={() => {
          const el = input.current;
          if (!el) return;
          // showPicker is missing in older Safari; focus still lets the
          // keyboard enter a date there.
          if (typeof el.showPicker === "function") el.showPicker();
          else el.focus();
        }}
      >
        {content}
      </button>
      <input
        ref={input}
        type="date"
        tabIndex={-1}
        aria-hidden
        value={value ?? ""}
        onChange={(e) => {
          const next = e.target.value || null;
          if (next !== value) onChange(next);
        }}
        className="pointer-events-none absolute left-0 top-full h-0 w-0 opacity-0"
      />
    </span>
  );
}
