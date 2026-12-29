"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { CalendarDays, Check, X, Zap } from "lucide-react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";
import { StatusSwatch } from "@/features/workflow/components/status-swatch";
import { PRIORITIES, PRIORITY_META } from "@/features/issues/components/issue-list-parts";
import { useIssueEdit } from "./issue-edit-lock";
import { DETAIL_TRIGGER, DETAIL_VALUE, DRAWER_DETAIL_VALUE } from "./detail-ui";
import { useIssueSurface } from "./issue-surface";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";
import type {
  EpicSummaryDto,
  IssueDetailDto,
  IssuePriorityDto,
  IssueSprintDto,
} from "@/features/issues/types/issue.types";

// The issue's own fields and their menus, shared by the page's Details card
// (Stitch 11) and the drawer's pill row and meta column (Stitch 10), so the
// two can't offer different choices. Every write is version-checked
// (ADR-0011) and goes through the issue's one edit lock; the server re-checks
// permissions and the workflow (BR-6).

export interface DetailMember {
  userId: string;
  name: string;
  avatarUrl: string | null;
}

const DAY = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const DAY_YEAR = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/** "Nov 12", with the year only when it isn't this one. Days are UTC midnights. */
export function formatDay(day: string, thisYear: number): string {
  const date = new Date(`${day.slice(0, 10)}T00:00:00Z`);
  return (date.getUTCFullYear() === thisYear ? DAY : DAY_YEAR).format(date);
}

/** The writes behind the fields, each through the issue's edit lock. */
export function useIssueWrites(issue: IssueDetailDto) {
  // One lock for the whole issue (issue-edit-lock.tsx): while any edit or the
  // refresh after it is in flight, every control waits.
  const { locked, run } = useIssueEdit();

  async function write(path: string, method: string, body: object, done?: string) {
    const ok = await run(
      () =>
        apiRequest(path, { method, body: { ...body, expectedVersion: issue.version } }),
      "Couldn't save that change.",
    );
    if (ok && done) toast.success(done);
  }

  const patch = (body: object) => void write(`/api/issues/${issue.id}`, "PATCH", body);

  async function changeStatus(to: WorkflowStatusDto) {
    if (to.id === issue.workflowStatus.id) return;
    // BR-8: warn, never refuse. "Blocked" is an assertion that goes stale, and
    // the person clicking Done usually knows more than the link does. The
    // CATEGORY, not the name: a project may call its last column "Shipped".
    if (to.category === "DONE" && issue.openBlockerKeys.length > 0) {
      const blockers = issue.openBlockerKeys.join(", ");
      const ok = window.confirm(
        `${blockers} ${issue.openBlockerKeys.length === 1 ? "is" : "are"} still blocking ${issue.key}.\n\nMark it done anyway?`,
      );
      if (!ok) return;
    }
    await write(
      `/api/issues/${issue.id}/transition`,
      "POST",
      { statusId: to.id },
      `Moved to ${to.name}`,
    );
  }

  function setSprint(sprint: { id: string; name: string } | null) {
    void write(
      `/api/issues/${issue.id}/sprint`,
      "PATCH",
      { sprintId: sprint?.id ?? null },
      sprint ? `Moved to ${sprint.name}` : "Moved to the backlog",
    );
  }

  /** BR-4 of the timeline, checked here so the message names the real problem. */
  function setDay(field: "startDate" | "dueDate", day: string | null) {
    const start = field === "startDate" ? day : issue.startDate;
    const due = field === "dueDate" ? day : (issue.dueDate?.slice(0, 10) ?? null);
    if (start && due && start > due) {
      toast.error("The start date can't be after the due date.");
      return;
    }
    void write(`/api/issues/${issue.id}/schedule`, "PATCH", { [field]: day });
  }

  return { locked, canEdit: issue.canEdit, patch, changeStatus, setSprint, setDay };
}

const CHECK = <Check className="ml-auto size-4 shrink-0 text-accent" />;

/** Only the statuses the workflow allows next (BR-6, ADR-0049). */
export function StatusItems({
  issue,
  onPick,
}: {
  /** Structural, so the Issues list's inline edit (BR-21) offers the same menu. */
  issue: Pick<IssueDetailDto, "allowedStatuses" | "workflowStatus">;
  onPick: (to: WorkflowStatusDto) => void;
}) {
  return (
    <>
      {issue.allowedStatuses.map((s) => (
        <DropdownMenuItem
          key={s.id}
          onSelect={() => onPick(s)}
          className="flex items-center gap-2"
        >
          <StatusSwatch color={s.color} />
          {s.name}
          {s.id === issue.workflowStatus.id && CHECK}
        </DropdownMenuItem>
      ))}
    </>
  );
}

/** The project's people as menu items; `empty` adds a "nobody" choice first. */
function PeopleItems({
  members,
  currentId,
  empty,
  onPick,
}: {
  members: DetailMember[];
  currentId: string | null;
  empty?: string;
  onPick: (userId: string | null) => void;
}) {
  return (
    <>
      {empty !== undefined && (
        <>
          <DropdownMenuItem
            onSelect={() => currentId && onPick(null)}
            className="gap-2 text-muted-foreground"
          >
            {empty}
            {!currentId && CHECK}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      )}
      <div className="max-h-64 overflow-y-auto">
        {members.map((m) => (
          <DropdownMenuItem
            key={m.userId}
            onSelect={() => m.userId !== currentId && onPick(m.userId)}
            className="gap-2"
          >
            <UserAvatar name={m.name} src={m.avatarUrl} className="size-5 text-[9px]" />
            <span className="truncate">{m.name}</span>
            {m.userId === currentId && CHECK}
          </DropdownMenuItem>
        ))}
      </div>
    </>
  );
}

export function AssigneeItems({
  issue,
  members,
  onPick,
}: {
  issue: Pick<IssueDetailDto, "assignee">;
  members: DetailMember[];
  onPick: (body: { assigneeId: string | null }) => void;
}) {
  return (
    <PeopleItems
      members={members}
      currentId={issue.assignee?.id ?? null}
      empty="Unassigned"
      onPick={(assigneeId) => onPick({ assigneeId })}
    />
  );
}

/** No "nobody" choice: every issue has a reporter (04_issues BR-16). */
export function ReporterItems({
  issue,
  members,
  onPick,
}: {
  issue: IssueDetailDto;
  members: DetailMember[];
  onPick: (body: { reporterId: string }) => void;
}) {
  return (
    <PeopleItems
      members={members}
      currentId={issue.reporter?.id ?? null}
      onPick={(reporterId) => reporterId && onPick({ reporterId })}
    />
  );
}

export function PriorityItems({
  issue,
  onPick,
}: {
  issue: Pick<IssueDetailDto, "priority">;
  onPick: (body: { priority: IssuePriorityDto }) => void;
}) {
  return (
    <>
      {PRIORITIES.map((p) => (
        <DropdownMenuItem
          key={p}
          onSelect={() => p !== issue.priority && onPick({ priority: p })}
          className="gap-2"
        >
          <PriorityValue priority={p} />
          {p === issue.priority && CHECK}
        </DropdownMenuItem>
      ))}
    </>
  );
}

// The usual planning-poker scale. Any whole number 0–100 is still valid
// (BR-12): one set another way shows checked at the top of the list.
const POINT_SCALE = [0, 1, 2, 3, 5, 8, 13, 21] as const;

/** Subtasks never carry points: velocity would count the split twice (ADR-0045 §7). */
export function canHavePoints(issue: IssueDetailDto): boolean {
  return issue.type !== "SUBTASK";
}

export function pointsLabel(points: number): string {
  return `${points} ${points === 1 ? "point" : "points"}`;
}

export function StoryPointItems({
  issue,
  onPick,
}: {
  issue: IssueDetailDto;
  onPick: (body: { storyPoints: number | null }) => void;
}) {
  const current = issue.storyPoints;
  const values: number[] =
    current !== null && !(POINT_SCALE as readonly number[]).includes(current)
      ? [current, ...POINT_SCALE]
      : [...POINT_SCALE];
  return (
    <>
      {values.map((v) => (
        <DropdownMenuItem
          key={v}
          onSelect={() => v !== current && onPick({ storyPoints: v })}
          className="gap-2 tabular-nums"
        >
          {pointsLabel(v)}
          {v === current && CHECK}
        </DropdownMenuItem>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        disabled={current === null}
        onSelect={() => onPick({ storyPoints: null })}
      >
        No estimate
      </DropdownMenuItem>
    </>
  );
}

/** Backlog, then the open sprints. */
export function SprintItems({
  issue,
  sprints,
  onPick,
}: {
  issue: IssueDetailDto;
  sprints: IssueSprintDto[];
  onPick: (sprint: IssueSprintDto | null) => void;
}) {
  const open = sprints.filter((s) => s.status !== "COMPLETED");
  return (
    <>
      <DropdownMenuItem onSelect={() => issue.sprint && onPick(null)} className="gap-2">
        Backlog
        {!issue.sprint && CHECK}
      </DropdownMenuItem>
      {open.length > 0 && <DropdownMenuSeparator />}
      {open.map((s) => (
        <DropdownMenuItem
          key={s.id}
          onSelect={() => s.id !== issue.sprint?.id && onPick(s)}
          className="gap-2"
        >
          <span className="truncate">{s.name}</span>
          {s.status === "ACTIVE" && (
            <span className="text-[11px] text-muted-foreground">Active</span>
          )}
          {s.id === issue.sprint?.id && CHECK}
        </DropdownMenuItem>
      ))}
    </>
  );
}

/** Subtasks follow their parent and are never planned alone (26_subtasks BR-5). */
export const canPlanSprint = (issue: IssueDetailDto) => issue.type !== "SUBTASK";
/** Epics and subtasks don't sit under an epic (ADR-0026, ADR-0045). */
export const canHaveEpic = (issue: IssueDetailDto) =>
  issue.type !== "EPIC" && issue.type !== "SUBTASK";

/** A value that opens a menu when the viewer may edit it, and plain text otherwise. */
export function Picker({
  label,
  enabled,
  busy,
  value,
  children,
}: {
  label: string;
  enabled: boolean;
  busy: boolean;
  value: React.ReactNode;
  children: React.ReactNode;
}) {
  if (!enabled) return <>{value}</>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={busy}
          aria-label={`Change ${label.toLowerCase()}`}
          className={cn(DETAIL_TRIGGER, busy && "opacity-50")}
        >
          {value}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Person({
  person,
  empty,
}: {
  person: { name: string; avatarUrl: string | null } | null;
  empty: string;
}) {
  const drawer = useIssueSurface() === "drawer";
  if (!person) return <span className="text-[13px] text-muted-foreground">{empty}</span>;
  return (
    <span className={cn("flex min-w-0 items-center", drawer ? "gap-2" : "gap-1.5")}>
      <UserAvatar
        name={person.name}
        src={person.avatarUrl}
        className="size-[22px] text-[10px]"
      />
      <span className={cn(drawer ? DRAWER_DETAIL_VALUE : DETAIL_VALUE, "truncate")}>
        {person.name}
      </span>
    </span>
  );
}

export function PriorityValue({ priority }: { priority: IssuePriorityDto }) {
  const meta = PRIORITY_META[priority];
  return (
    <span className={cn("flex items-center gap-1 text-[13px] font-semibold", meta.tone)}>
      <MaterialSymbol name={meta.icon} size={18} />
      {meta.label}
    </span>
  );
}

/**
 * The epic chip. For someone who can edit it opens the epic menu, whose first
 * item goes to the epic; for anyone else it is the link. Epics are fetched on
 * first open, as the Edit dialog's picker does.
 */
export function EpicValue({
  projectId,
  epic,
  enabled,
  busy,
  onChange,
}: {
  projectId: string;
  epic: EpicSummaryDto | null;
  enabled: boolean;
  busy: boolean;
  onChange: (epicId: string | null) => void;
}) {
  const drawer = useIssueSurface() === "drawer";
  const [epics, setEpics] = useState<EpicSummaryDto[] | null>(null);
  const epicHref = epic ? `/projects/${projectId}/issues/${epic.id}` : null;

  function load(open: boolean) {
    if (!open || epics !== null) return;
    apiRequest<{ epics: EpicSummaryDto[] }>(`/api/projects/${projectId}/epics`)
      .then((r) => setEpics(r.epics))
      .catch(() => setEpics([]));
  }

  // Stitch 10: Material bolt 13px, 3px tall padding; Stitch 11: a filled
  // lucide bolt 11px, 2px.
  const chip = epic ? (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-1 rounded-[6px] bg-cat-violet-tint px-2 text-[11px] font-semibold text-cat-violet-ink",
        drawer ? "py-[3px]" : "py-0.5",
      )}
    >
      {drawer ? (
        <MaterialSymbol name={ms.bolt} size={13} />
      ) : (
        <Zap className="size-[11px] shrink-0 fill-current" aria-hidden />
      )}
      <span className="truncate">{epic.title}</span>
    </span>
  ) : (
    <span className="text-[13px] text-muted-foreground">None</span>
  );

  if (!enabled) {
    return epicHref ? (
      <Link
        href={epicHref}
        className="inline-flex min-w-0 rounded-[6px] hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        {chip}
      </Link>
    ) : (
      chip
    );
  }

  return (
    <DropdownMenu onOpenChange={load}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={busy}
          aria-label={epic ? `Epic: ${epic.title}. Change epic` : "Change epic"}
          className="inline-flex min-w-0 max-w-full rounded-[6px] transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50 data-[state=open]:opacity-85"
        >
          {chip}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {epicHref && (
          <>
            <DropdownMenuItem asChild>
              <Link href={epicHref}>Open epic</Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem
          onSelect={() => epic && onChange(null)}
          className="text-muted-foreground"
        >
          No epic
          {!epic && <Check className="ml-auto size-4 text-accent" />}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <div className="max-h-64 overflow-y-auto">
          {epics === null && (
            <p className="px-2 py-1.5 text-[12px] text-muted-foreground">Loading…</p>
          )}
          {epics?.length === 0 && (
            <p className="px-2 py-1.5 text-[12px] text-muted-foreground">
              No epics in this project.
            </p>
          )}
          {epics?.map((e) => (
            <DropdownMenuItem
              key={e.id}
              onSelect={() => e.id !== epic?.id && onChange(e.id)}
              className="gap-2"
            >
              <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                {e.key}
              </span>
              <span className="truncate">{e.title}</span>
              {e.id === epic?.id && <Check className="ml-auto size-4 shrink-0 text-accent" />}
            </DropdownMenuItem>
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A day, picked with the browser's own date picker; × clears it. */
export function DayValue({
  label,
  value,
  thisYear,
  enabled,
  busy,
  overdue = false,
  onChange,
}: {
  label: string;
  value: string | null;
  thisYear: number;
  enabled: boolean;
  busy: boolean;
  overdue?: boolean;
  onChange: (day: string | null) => void;
}) {
  const drawer = useIssueSurface() === "drawer";
  const input = useRef<HTMLInputElement>(null);
  const shown = value ? (
    <span
      className={cn(
        "flex items-center text-[13px]",
        drawer ? "gap-1" : "gap-[5px]",
        overdue
          ? "font-semibold text-danger-ink"
          : cn("font-medium", drawer ? "text-foreground-soft" : "text-foreground"),
      )}
    >
      {overdue &&
        (drawer ? (
          <MaterialSymbol name={ms.event} size={14} />
        ) : (
          <CalendarDays className="size-3.5" aria-hidden />
        ))}
      {formatDay(value, thisYear)}
      {overdue && <span className="sr-only">(overdue)</span>}
    </span>
  ) : (
    <span className="text-[13px] text-muted-foreground">None</span>
  );
  if (!enabled) return shown;

  return (
    <span className="group/day relative flex items-center gap-1">
      <button
        type="button"
        disabled={busy}
        aria-label={`Change ${label.toLowerCase()}`}
        className={cn(DETAIL_TRIGGER, busy && "opacity-50")}
        onClick={() => {
          const el = input.current;
          if (!el) return;
          // showPicker is missing in older Safari; focus still lets the
          // keyboard enter a date there.
          if (typeof el.showPicker === "function") el.showPicker();
          else el.focus();
        }}
      >
        {shown}
      </button>
      {value && (
        <button
          type="button"
          disabled={busy}
          aria-label={`Clear ${label.toLowerCase()}`}
          onClick={() => onChange(null)}
          className="rounded-md p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus group-hover/day:opacity-100"
        >
          <X className="size-3.5" />
        </button>
      )}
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
