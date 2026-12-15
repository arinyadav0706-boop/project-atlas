"use client";

import { useRef, useState } from "react";
import { useIssueEdit } from "./issue-edit-lock";
import Link from "next/link";
import { CalendarDays, Check, ChevronDown, X, Zap } from "lucide-react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";
import { StatusSwatch } from "@/features/workflow/components/status-swatch";
import {
  PRIORITIES,
  PRIORITY_META,
  statusPillClass,
} from "@/features/issues/components/issue-list-parts";
import { DETAIL_TRIGGER, DETAIL_VALUE, DetailRow, SidebarCard } from "./detail-ui";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";
import type {
  EpicSummaryDto,
  IssueDetailDto,
  IssuePriorityDto,
  IssueSprintDto,
} from "@/features/issues/types/issue.types";

// Stitch 11's Details card: status, assignee, reporter, priority, sprint, epic,
// labels, components, start and due dates, then the project's custom fields
// (04_issues BR-15). Every value is edited where it is shown and saves on its
// own; each write is version-checked (ADR-0011) and the server re-checks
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
function formatDay(day: string, thisYear: number): string {
  const date = new Date(`${day.slice(0, 10)}T00:00:00Z`);
  return (date.getUTCFullYear() === thisYear ? DAY : DAY_YEAR).format(date);
}

export function IssueDetailsCard({
  projectId,
  issue,
  members,
  sprints,
  thisYear,
  classification,
  customFields,
}: {
  projectId: string;
  issue: IssueDetailDto;
  members: DetailMember[];
  /** The project's sprints; only open ones are offered. */
  sprints: IssueSprintDto[];
  /** Passed in so render stays pure (the clock is read on the server). */
  thisYear: number;
  /** The Labels and Components rows. */
  classification: React.ReactNode;
  /** The custom-field rows, when the project has any. */
  customFields?: React.ReactNode;
}) {
  // One lock for the whole issue (issue-edit-lock.tsx): while any edit or the
  // refresh after it is in flight, every control here waits.
  const { locked, run } = useIssueEdit();
  const canEdit = issue.canEdit;

  async function write(path: string, method: string, body: object, done?: string) {
    const ok = await run(
      () =>
        apiRequest(path, { method, body: { ...body, expectedVersion: issue.version } }),
      "Couldn't save that change.",
    );
    if (ok && done) toast.success(done);
  }

  const patch = (body: object) => write(`/api/issues/${issue.id}`, "PATCH", body);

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

  const openSprints = sprints.filter((s) => s.status !== "COMPLETED");
  const hasEpic = issue.type !== "EPIC" && issue.type !== "SUBTASK";

  return (
    <SidebarCard title="Details">
      <DetailRow label="Status">
        {canEdit ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={locked}
                aria-label={`Status: ${issue.workflowStatus.name}`}
                className={cn(
                  "inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-[3px] text-[12px] font-semibold transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50",
                  statusPillClass(issue.workflowStatus.color),
                )}
              >
                <span className="text-[9px]" aria-hidden>
                  ●
                </span>
                <span className="truncate">{issue.workflowStatus.name}</span>
                <ChevronDown className="size-3" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            {/* Only where the workflow allows next (BR-6, ADR-0049). */}
            <DropdownMenuContent align="start" className="w-[220px]">
              {issue.allowedStatuses.map((s) => (
                <DropdownMenuItem
                  key={s.id}
                  onSelect={() => void changeStatus(s)}
                  className="flex items-center gap-2"
                >
                  <StatusSwatch color={s.color} />
                  {s.name}
                  {s.id === issue.workflowStatus.id && (
                    <Check className="ml-auto size-4 text-accent" />
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-[3px] text-[12px] font-semibold",
              statusPillClass(issue.workflowStatus.color),
            )}
          >
            <span className="text-[9px]" aria-hidden>
              ●
            </span>
            {issue.workflowStatus.name}
          </span>
        )}
      </DetailRow>

      <DetailRow label="Assignee">
        <Picker
          label="Assignee"
          enabled={canEdit}
          busy={locked}
          value={<Person person={issue.assignee} empty="Unassigned" />}
        >
          <DropdownMenuItem
            onSelect={() => issue.assignee && void patch({ assigneeId: null })}
            className="gap-2 text-muted-foreground"
          >
            Unassigned
            {!issue.assignee && <Check className="ml-auto size-4 text-accent" />}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <div className="max-h-64 overflow-y-auto">
            {members.map((m) => (
              <DropdownMenuItem
                key={m.userId}
                onSelect={() =>
                  m.userId !== issue.assignee?.id && void patch({ assigneeId: m.userId })
                }
                className="gap-2"
              >
                <UserAvatar
                  name={m.name}
                  src={m.avatarUrl}
                  className="size-5 text-[9px]"
                />
                <span className="truncate">{m.name}</span>
                {m.userId === issue.assignee?.id && (
                  <Check className="ml-auto size-4 text-accent" />
                )}
              </DropdownMenuItem>
            ))}
          </div>
        </Picker>
      </DetailRow>

      <DetailRow label="Reporter">
        <Person person={issue.reporter} empty="—" />
      </DetailRow>

      <DetailRow label="Priority">
        <Picker
          label="Priority"
          enabled={canEdit}
          busy={locked}
          value={<PriorityValue priority={issue.priority} />}
        >
          {PRIORITIES.map((p) => (
            <DropdownMenuItem
              key={p}
              onSelect={() => p !== issue.priority && void patch({ priority: p })}
              className="gap-2"
            >
              <PriorityValue priority={p} />
              {p === issue.priority && <Check className="ml-auto size-4 text-accent" />}
            </DropdownMenuItem>
          ))}
        </Picker>
      </DetailRow>

      <DetailRow label="Sprint">
        {/* Subtasks follow their parent and are never planned alone
            (26_subtasks BR-5). */}
        <Picker
          label="Sprint"
          enabled={canEdit && issue.type !== "SUBTASK"}
          busy={locked}
          value={
            issue.sprint ? (
              <span className={DETAIL_VALUE}>{issue.sprint.name}</span>
            ) : (
              <span className="text-[13px] text-muted-foreground">Backlog</span>
            )
          }
        >
          <DropdownMenuItem
            onSelect={() =>
              issue.sprint &&
              void write(
                `/api/issues/${issue.id}/sprint`,
                "PATCH",
                { sprintId: null },
                "Moved to the backlog",
              )
            }
            className="gap-2"
          >
            Backlog
            {!issue.sprint && <Check className="ml-auto size-4 text-accent" />}
          </DropdownMenuItem>
          {openSprints.length > 0 && <DropdownMenuSeparator />}
          {openSprints.map((s) => (
            <DropdownMenuItem
              key={s.id}
              onSelect={() =>
                s.id !== issue.sprint?.id &&
                void write(
                  `/api/issues/${issue.id}/sprint`,
                  "PATCH",
                  { sprintId: s.id },
                  `Moved to ${s.name}`,
                )
              }
              className="gap-2"
            >
              <span className="truncate">{s.name}</span>
              {s.status === "ACTIVE" && (
                <span className="text-[11px] text-muted-foreground">Active</span>
              )}
              {s.id === issue.sprint?.id && (
                <Check className="ml-auto size-4 text-accent" />
              )}
            </DropdownMenuItem>
          ))}
        </Picker>
      </DetailRow>

      {hasEpic && (
        <DetailRow label="Epic">
          <EpicValue
            projectId={projectId}
            epic={issue.epic}
            enabled={canEdit}
            busy={locked}
            onChange={(epicId) => void patch({ epicId })}
          />
        </DetailRow>
      )}

      {classification}

      <DetailRow label="Start date">
        <DayValue
          label="Start date"
          value={issue.startDate}
          thisYear={thisYear}
          enabled={canEdit}
          busy={locked}
          onChange={(day) => setDay("startDate", day)}
        />
      </DetailRow>

      <DetailRow label="Due date">
        <DayValue
          label="Due date"
          value={issue.dueDate?.slice(0, 10) ?? null}
          thisYear={thisYear}
          enabled={canEdit}
          busy={locked}
          overdue={issue.dueOverdue === true}
          onChange={(day) => setDay("dueDate", day)}
        />
      </DetailRow>

      {customFields}
    </SidebarCard>
  );
}

/** A value that opens a menu when the viewer may edit it, and plain text otherwise. */
function Picker({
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

function Person({
  person,
  empty,
}: {
  person: { name: string; avatarUrl: string | null } | null;
  empty: string;
}) {
  if (!person) return <span className="text-[13px] text-muted-foreground">{empty}</span>;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <UserAvatar
        name={person.name}
        src={person.avatarUrl}
        className="size-[22px] text-[10px]"
      />
      <span className={cn(DETAIL_VALUE, "truncate")}>{person.name}</span>
    </span>
  );
}

function PriorityValue({ priority }: { priority: IssuePriorityDto }) {
  const meta = PRIORITY_META[priority];
  return (
    <span className={cn("flex items-center gap-1 text-[13px] font-semibold", meta.tone)}>
      <MaterialSymbol name={meta.icon} size={18} />
      {meta.label}
    </span>
  );
}

/**
 * The epic chip links to the epic; the chevron beside it changes it. Epics are
 * fetched on first open, as the Edit dialog's picker does.
 */
function EpicValue({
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
  const [epics, setEpics] = useState<EpicSummaryDto[] | null>(null);

  function load(open: boolean) {
    if (!open || epics !== null) return;
    apiRequest<{ epics: EpicSummaryDto[] }>(`/api/projects/${projectId}/epics`)
      .then((r) => setEpics(r.epics))
      .catch(() => setEpics([]));
  }

  return (
    <span className="flex min-w-0 items-center gap-1">
      {epic ? (
        <Link
          href={`/projects/${projectId}/issues/${epic.id}`}
          className="inline-flex min-w-0 items-center gap-1 rounded-[6px] bg-cat-violet-tint px-2 py-0.5 text-[11px] font-semibold text-cat-violet-ink hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <Zap className="size-[11px] shrink-0 fill-current" aria-hidden />
          <span className="truncate">{epic.title}</span>
        </Link>
      ) : (
        <span className="text-[13px] text-muted-foreground">None</span>
      )}
      {enabled && (
        <DropdownMenu onOpenChange={load}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              disabled={busy}
              aria-label="Change epic"
              className="shrink-0 rounded-md p-0.5 text-muted-foreground transition-colors hover:bg-surface-sunken hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus data-[state=open]:bg-surface-sunken"
            >
              <ChevronDown className="size-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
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
                  {e.id === epic?.id && (
                    <Check className="ml-auto size-4 shrink-0 text-accent" />
                  )}
                </DropdownMenuItem>
              ))}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </span>
  );
}

/** A day, picked with the browser's own date picker; × clears it. */
function DayValue({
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
  const input = useRef<HTMLInputElement>(null);
  const shown = value ? (
    <span
      className={cn(
        "flex items-center gap-1.5 text-[13px]",
        overdue ? "font-semibold text-danger-ink" : "font-medium text-foreground",
      )}
    >
      {overdue && <CalendarDays className="size-3.5" aria-hidden />}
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
