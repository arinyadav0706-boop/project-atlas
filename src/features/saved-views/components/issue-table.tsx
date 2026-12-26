"use client";

import Link from "next/link";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { ProjectKeyChip } from "@/shared/components/ui/project-key-chip";
import { cn } from "@/shared/lib/utils";
import {
  PriorityMark,
  TypeIcon,
  formatDue,
  statusPillClass,
} from "@/features/issues/components/issue-list-parts";
import type { CrossProjectIssueDto } from "@/features/saved-views/types/saved-view.types";

// Stitch 13's table (ADR-0069 §8): Type · Key · Title (+ Blocked) · Project ·
// Status · Priority · Assignee · Due, on one grid so the header and the rows
// line up. Below `md` it scrolls sideways rather than dropping columns.

const GRID =
  "grid grid-cols-[36px_44px_72px_minmax(0,1fr)_128px_104px_96px_56px_72px] items-center pl-1.5 pr-3.5";

const CATEGORY_LABEL = {
  TODO: "To Do",
  IN_PROGRESS: "In Progress",
  IN_REVIEW: "In Review",
  DONE: "Done",
} as const;

const CATEGORY_COLOR = {
  TODO: "slate",
  IN_PROGRESS: "sky",
  IN_REVIEW: "violet",
  DONE: "emerald",
} as const;

export function IssueTable({
  rows,
  loading,
  selected,
  onToggle,
  onToggleAll,
  empty,
}: {
  rows: CrossProjectIssueDto[];
  loading: boolean;
  selected: ReadonlySet<string>;
  onToggle: (id: string, shiftKey: boolean) => void;
  onToggleAll: () => void;
  empty: React.ReactNode;
}) {
  const thisYear = new Date().getUTCFullYear();
  const allOn = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const someOn = !allOn && rows.some((r) => selected.has(r.id));

  if (!loading && rows.length === 0) return <>{empty}</>;

  return (
    <div className="overflow-x-auto">
      <div role="table" aria-label="Issues" aria-busy={loading} className="min-w-[860px]">
        <div
          role="row"
          className={cn(
            GRID,
            "h-[38px] whitespace-nowrap border-b border-border bg-surface-sunken text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground",
          )}
        >
          <div role="columnheader" className="flex justify-center">
            <Checkbox
              aria-label="Select all issues on this page"
              checked={allOn ? true : someOn ? "indeterminate" : false}
              onCheckedChange={onToggleAll}
              disabled={rows.length === 0}
              className="size-[15px]"
            />
          </div>
          <div role="columnheader" className="text-center">Type</div>
          <div role="columnheader">Key</div>
          <div role="columnheader">Title</div>
          <div role="columnheader">Project</div>
          <div role="columnheader">Status</div>
          <div role="columnheader">Priority</div>
          <div role="columnheader" className="text-center">Assignee</div>
          <div role="columnheader" className="text-right">Due</div>
        </div>

        <div className={cn("flex flex-col transition-opacity", loading && "opacity-60")}>
          {loading && rows.length === 0
            ? Array.from({ length: 8 }, (_, i) => (
                <div key={i} className={cn(GRID, "h-11 border-b border-border")}>
                  <span />
                  <span className="mx-auto size-4 animate-pulse rounded bg-muted" />
                  <span className="h-3 w-14 animate-pulse rounded bg-muted" />
                  <span className="h-3 w-3/5 animate-pulse rounded bg-muted" />
                </div>
              ))
            : rows.map((row) => (
                <Row
                  key={row.id}
                  row={row}
                  thisYear={thisYear}
                  checked={selected.has(row.id)}
                  onToggle={onToggle}
                />
              ))}
        </div>
      </div>
    </div>
  );
}

function Row({
  row,
  thisYear,
  checked,
  onToggle,
}: {
  row: CrossProjectIssueDto;
  thisYear: number;
  checked: boolean;
  onToggle: (id: string, shiftKey: boolean) => void;
}) {
  const href = `/projects/${row.projectId}/issues/${row.id}`;
  const blockedBy = row.blockedBy ?? 0;
  const statusName = row.workflowStatus?.name ?? CATEGORY_LABEL[row.status];
  const statusColor = row.workflowStatus?.color ?? CATEGORY_COLOR[row.status];

  return (
    <div
      role="row"
      className={cn(
        GRID,
        // The title's link stretches over the row, so a click anywhere opens
        // the issue (audit I-17); the checkbox and tooltips sit above it.
        "group relative h-11 cursor-pointer border-b border-border text-[13px] text-foreground transition-colors last:border-b-0 hover:bg-surface-sunken",
        checked && "bg-accent-tint hover:bg-accent-tint",
      )}
    >
      <div role="cell" className="relative z-10 flex justify-center">
        <Checkbox
          aria-label={`Select ${row.key}`}
          className="size-[15px]"
          checked={checked}
          onClick={(event) => {
            event.preventDefault();
            onToggle(row.id, event.shiftKey);
          }}
        />
      </div>
      <div role="cell" className="flex justify-center">
        <TypeIcon type={row.type} size={18} opsz={20} />
      </div>
      <div
        role="cell"
        className="truncate font-mono text-xs font-medium text-muted-foreground group-hover:text-primary"
      >
        {row.key}
      </div>
      <div role="cell" className="flex min-w-0 items-center gap-2 pr-3">
        <Link
          href={href}
          aria-label={`${row.key} ${row.title}`}
          className="truncate font-medium after:absolute after:inset-0 after:content-[''] group-hover:underline focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-focus"
        >
          {row.title}
        </Link>
        {blockedBy > 0 && (
          <span
            title={`Blocked by ${blockedBy} open ${blockedBy === 1 ? "issue" : "issues"}`}
            className="relative z-10 inline-flex h-[18px] shrink-0 items-center rounded px-1.5 text-[11px] font-semibold bg-danger-tint text-danger-ink"
          >
            Blocked
          </span>
        )}
      </div>
      <div role="cell" className="flex min-w-0 items-center gap-1.5">
        {/* Stitch's 18px square holds two letters; real keys have three or
            four, so it grows sideways from that minimum. */}
        <ProjectKeyChip projectKey={row.projectKey} className="min-w-[18px] px-[3px] text-[10px] font-bold" />
        <span className="truncate text-xs text-muted-foreground">{row.projectName}</span>
      </div>
      <div role="cell" className="min-w-0">
        <span
          className={cn(
            "inline-flex h-[22px] max-w-full items-center truncate rounded px-2 text-[11px] font-semibold",
            statusPillClass(statusColor),
          )}
        >
          {statusName}
        </span>
      </div>
      <div role="cell" className="text-xs">
        <PriorityMark priority={row.priority} size={18} opsz={20} />
      </div>
      <div role="cell" className="relative z-10 flex justify-center">
        {row.assignee ? (
          <UserAvatar
            name={row.assignee.name}
            src={row.assignee.avatarUrl}
            title={row.assignee.name}
            alt={row.assignee.name}
            className="text-[10px] [&>span]:tracking-normal"
          />
        ) : (
          <span title="Unassigned" className="size-6 rounded-full border border-dashed border-border" />
        )}
      </div>
      <div
        role="cell"
        className={cn(
          "text-right text-xs tabular-nums",
          row.dueOverdue ? "font-semibold text-danger-ink" : "text-muted-foreground",
        )}
      >
        {row.dueDate ? formatDue(row.dueDate, thisYear) : "—"}
      </div>
    </div>
  );
}
