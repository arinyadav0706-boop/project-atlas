"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { usePagination } from "@/shared/hooks/use-pagination";
import { apiRequest } from "@/shared/lib/api-client";
import { initialsOf, stableTinted } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";
import {
  CARD,
  SECTION_ORDER,
  STATUS_META,
  hours,
  rowCaption,
  weeksLabel,
} from "@/features/workload/components/status-meta";
import { WorkloadDetailShell } from "@/features/workload/components/workload-detail-shell";
import { personUnestimatedHref } from "@/features/workload/lib/workload-links";
import { workloadQuery, withWorkloadQuery } from "@/features/workload/lib/workload-query";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import type { IssuePriorityDto, IssueStatusDto } from "@/features/issues/types/issue.types";
import type {
  WorkloadIssueDto,
  WorkloadRowDto,
  WorkloadSprintFilter,
  WorkloadStatus,
} from "@/features/workload/types/workload.types";

const DEFAULT_PAGE_SIZE = 25;
// KEY · TITLE · PROJECT · STATUS · PRIORITY, as Stitch 19 sizes them, then
// ESTIMATE · LOGGED · REMAINING (BR-20) at the width Stitch gives REMAINING.
const ISSUE_COLS = "grid-cols-[100px_1fr_90px_120px_110px_80px_80px_100px]";

// Stitch 19's own status pills. Blue and violet words on their tints take
// the -ink shade at 11px (UI-48); Stitch draws no Done, so it follows suit.
const STATUS_PILL: Record<IssueStatusDto, { label: string; tone: string }> = {
  TODO: { label: "To do", tone: "bg-muted text-muted-foreground" },
  IN_PROGRESS: { label: "In progress", tone: "bg-cat-blue-tint text-cat-blue-ink" },
  IN_REVIEW: { label: "In review", tone: "bg-[#F1EDFB] text-cat-violet-ink dark:bg-cat-violet-tint" },
  DONE: { label: "Done", tone: "bg-success-tint text-success-ink" },
};

// Stitch 19's priority: a 15px arrow in its own colour beside a plain label.
// Stitch draws High, Medium and Low; the doubles extend the same two colours.
const PRIORITY_MARK: Record<IssuePriorityDto, { label: string; icon: MaterialSymbolName; tone: string }> = {
  HIGHEST: { label: "Highest", icon: ms.keyboard_double_arrow_up_opsz24, tone: "text-[#E8706E]" },
  HIGH: { label: "High", icon: ms.keyboard_arrow_up_opsz24, tone: "text-[#E8706E]" },
  MEDIUM: { label: "Medium", icon: ms.drag_handle_opsz24, tone: "text-[#E59A2F]" },
  LOW: { label: "Low", icon: ms.keyboard_arrow_down_opsz24, tone: "text-muted-foreground" },
  LOWEST: { label: "Lowest", icon: ms.keyboard_double_arrow_down_opsz24, tone: "text-muted-foreground" },
};

/** Anchor id, used to bring a deep-linked person into view. */
export function personRowId(userId: string): string {
  return `workload-person-${userId}`;
}

function byBand(rows: WorkloadRowDto[]): WorkloadRowDto[] {
  return SECTION_ORDER.flatMap((band) => rows.filter((r) => r.status === band));
}

// All people (Stitch 19): everyone on the team, grouped by band, each row
// opening onto that person's open issues. Grouping is the page's point — the
// question is "who has room", and a flat list sorted by weeks makes you find
// the band edges yourself.
export function PeopleSection({
  rows,
  focusUserId,
  teamName,
  backHref,
  projectId = null,
  sprint = null,
}: {
  rows: WorkloadRowDto[];
  focusUserId?: string;
  teamName?: string;
  backHref: string;
  /** A lead's project scope (BR-17): the drill-in is narrowed to it. */
  projectId?: string | null;
  /** The Active sprints filter (BR-18): the drill-in is narrowed to it. */
  sprint?: WorkloadSprintFilter | null;
}) {
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<ReadonlySet<WorkloadStatus>>(() => new Set());
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    () => new Set(focusUserId ? [focusUserId] : []),
  );

  const ordered = useMemo(() => byBand(rows), [rows]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ordered;
    return ordered.filter(
      (r) => r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q),
    );
  }, [ordered, query]);

  // A deep link from the overview must land on the page that holds the person.
  const focusIndex = focusUserId ? ordered.findIndex((r) => r.userId === focusUserId) : -1;
  const pager = usePagination({
    items: filtered,
    initialPageSize: DEFAULT_PAGE_SIZE,
    initialPage: focusIndex < 0 ? 1 : Math.floor(focusIndex / DEFAULT_PAGE_SIZE) + 1,
    itemLabel: "people",
    resetDeps: [query],
  });

  const toggle = useCallback((userId: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(userId)) next.add(userId);
      return next;
    });
  }, []);

  const toggleBand = useCallback((band: WorkloadStatus) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(band)) next.add(band);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!focusUserId) return;
    const target = document.getElementById(personRowId(focusUserId));
    if (!target) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "center" });
  }, [focusUserId]);

  const search = (
    <label className="relative flex w-full items-center sm:w-[240px]">
      <MaterialSymbol
        name={ms.search}
        size={18}
        className="pointer-events-none absolute left-3 text-muted-foreground"
      />
      <span className="sr-only">Search team members</span>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search team members…"
        className="h-9 w-full rounded-full border border-border bg-surface pl-9 pr-3.5 text-[13px] text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      />
    </label>
  );

  const shell = (children: React.ReactNode, withSearch: boolean) => (
    <WorkloadDetailShell
      icon={ms.group_fill1}
      title="All people"
      subtitle="Everyone on the team, grouped by how much is queued."
      teamName={teamName}
      backHref={backHref}
      actions={withSearch ? search : undefined}
    >
      {children}
    </WorkloadDetailShell>
  );

  if (rows.length === 0) {
    return shell(
      <div className={cn(CARD, "flex flex-col items-center px-6 py-14 text-center")}>
        <span className="mb-3 flex size-14 items-center justify-center rounded-2xl bg-[#E6F5F4] text-[#1A9C95] dark:bg-[color-mix(in_srgb,#1A9C95_18%,transparent)]">
          <MaterialSymbol name={ms.group} size={28} />
        </span>
        <p className="text-[15px] font-semibold text-foreground">This team has no members yet</p>
        <p className="mt-1 max-w-sm text-[13px] text-muted-foreground">
          Add people to the team in Admin → Teams and their load will appear here.
        </p>
      </div>,
      false,
    );
  }

  const pageRows = pager.paginatedItems;

  return shell(
    <div className={cn(CARD, "overflow-hidden")}>
      {filtered.length === 0 ? (
        <p className="px-4 py-10 text-center text-[13px] text-muted-foreground">
          No team members match &ldquo;{query}&rdquo;.
        </p>
      ) : (
        SECTION_ORDER.map((band) => {
          const inBand = pageRows.filter((r) => r.status === band);
          if (inBand.length === 0) return null;
          const meta = STATUS_META[band];
          const open = !collapsed.has(band);
          return (
            <section key={band} aria-label={meta.label}>
              <button
                type="button"
                onClick={() => toggleBand(band)}
                aria-expanded={open}
                className="flex h-10 w-full items-center gap-2 border-b border-border bg-surface-sunken px-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
              >
                <MaterialSymbol
                  name={ms.expand_more}
                  size={18}
                  className={cn("text-muted-foreground transition-transform", !open && "-rotate-90")}
                />
                <span aria-hidden className={cn("size-2 rounded-full", meta.dot)} />
                <span className="text-[13px] font-semibold text-foreground">{meta.label}</span>
                <span className="rounded-full bg-border px-2 py-0.5 text-[11px] font-semibold text-foreground-soft">
                  {filtered.filter((r) => r.status === band).length}
                </span>
              </button>
              {open &&
                inBand.map((row) => (
                  <PersonRow
                    key={row.userId}
                    row={row}
                    open={expanded.has(row.userId)}
                    onToggle={() => toggle(row.userId)}
                    projectId={projectId}
                    sprint={sprint}
                  />
                ))}
            </section>
          );
        })
      )}
      <PillPagination
        label="People pages"
        noun="People"
        page={pager.currentPage}
        pages={pager.totalPages}
        from={filtered.length === 0 ? 0 : pager.startIndex + 1}
        to={pager.endIndex}
        total={filtered.length}
        pageSize={pager.pageSize}
        onPage={pager.setPage}
        onPageSize={pager.setPageSize}
      />
    </div>,
    true,
  );
}

/**
 * "Estimated 40h · logged 12h, on estimated issues" (BR-20): logs on an
 * unestimated issue have nothing to compare with, so they stay out of both.
 */
function estimateVsLogged(issues: WorkloadIssueDto[]): string {
  let estimated = 0;
  let logged = 0;
  for (const issue of issues) {
    if (issue.estimateMinutes === null) continue;
    estimated += issue.estimateMinutes;
    logged += issue.loggedMinutes;
  }
  if (estimated === 0) return "";
  return `Estimated ${hours(estimated)} · logged ${hours(logged)}, on estimated issues`;
}

/** "est. 40h · logged 12h" for a person row; blank when nothing is estimated. */
function rowEstimateVsLogged(row: WorkloadRowDto): string {
  if (row.estimatedMinutes === 0) return "";
  return `est. ${hours(row.estimatedMinutes)} · logged ${hours(row.loggedMinutes)}`;
}

/** "PL 64h · BA 40h · 2 unestimated" — where this person's queue sits. */
function projectSplit(issues: WorkloadIssueDto[]): string {
  const byProject = new Map<string, number>();
  let unestimated = 0;
  for (const issue of issues) {
    if (issue.estimateMinutes === null) unestimated += 1;
    else byProject.set(issue.projectKey, (byProject.get(issue.projectKey) ?? 0) + issue.remainingMinutes);
  }
  const parts = [...byProject]
    .filter(([, minutes]) => minutes > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([key, minutes]) => `${key} ${hours(minutes)}`);
  if (unestimated > 0) parts.push(`${unestimated} unestimated`);
  return parts.join(" · ");
}

function PersonRow({
  row,
  open,
  onToggle,
  projectId,
  sprint,
}: {
  row: WorkloadRowDto;
  open: boolean;
  onToggle: () => void;
  projectId: string | null;
  sprint: WorkloadSprintFilter | null;
}) {
  const [issues, setIssues] = useState<WorkloadIssueDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const meta = STATUS_META[row.status];

  // Fetch once the row is open. Guarded on the result rather than a "started"
  // ref: Strict Mode runs this twice and cancels the first, and a ref that
  // said "already asked" left the row on "Loading issues…" for good.
  useEffect(() => {
    if (!open || issues !== null || error !== null) return;
    let cancelled = false;
    apiRequest<WorkloadIssueDto[]>(
      withWorkloadQuery(`/api/workload/users/${row.userId}`, workloadQuery({ projectId, sprint })),
    )
      .then((data) => {
        if (!cancelled) setIssues(data);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Couldn't load their issues.");
      });
    return () => {
      cancelled = true;
    };
  }, [open, issues, error, row.userId, projectId, sprint]);

  const summary = (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className={cn(
        "flex h-14 w-full items-center justify-between gap-3 border-b border-border bg-surface px-4 text-left transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
      )}
    >
      <span className="flex min-w-0 items-center gap-3">
        <MaterialSymbol
          name={open ? ms.expand_more : ms.chevron_right}
          size={18}
          className="text-muted-foreground"
        />
        <span
          aria-hidden
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold",
            meta.avatar,
          )}
        >
          {initialsOf(row.name)}
        </span>
        <span className="truncate text-[14px] font-semibold text-foreground">{row.name}</span>
        <span className="hidden shrink-0 items-center gap-1.5 text-[12px] font-medium text-foreground-soft sm:inline-flex">
          <span aria-hidden className={cn("size-1.5 rounded-full", meta.dot)} />
          {meta.label}
        </span>
      </span>
      {row.openIssues === 0 ? (
        <span className="shrink-0 text-[13px] text-muted-foreground">no open work</span>
      ) : (
        <span className="flex shrink-0 items-center gap-5">
          {rowEstimateVsLogged(row) && (
            <span className="hidden text-[12px] text-muted-foreground md:inline">
              {rowEstimateVsLogged(row)}
            </span>
          )}
          <span className="flex flex-col items-end">
            <span className="text-[14px] font-semibold text-foreground">{weeksLabel(row)}</span>
            <span className="text-[12px] text-muted-foreground">
              {rowCaption(row)}
              {row.points > 0 ? ` · ${row.points} ${row.points === 1 ? "pt" : "pts"}` : ""}
            </span>
          </span>
        </span>
      )}
    </button>
  );

  if (!open) {
    return (
      <div id={personRowId(row.userId)} className="scroll-mt-24">
        {summary}
      </div>
    );
  }

  return (
    <div
      id={personRowId(row.userId)}
      className="m-1 scroll-mt-24 overflow-hidden rounded-lg border-2 border-cat-blue"
    >
      {summary}
      {error ? (
        <p className="px-4 py-3 pl-14 text-[13px] text-danger-ink">{error}</p>
      ) : !issues ? (
        <p className="px-4 py-3 pl-14 text-[13px] text-muted-foreground">Loading issues…</p>
      ) : issues.length === 0 ? (
        <p className="px-4 py-3 pl-14 text-[13px] text-muted-foreground">No open issues.</p>
      ) : (
        <div className="overflow-x-auto">
          <div role="table" aria-label={`${row.name}'s open issues`} className="min-w-[880px]">
            <div role="rowgroup">
              <div
                role="row"
                className={cn(
                  "grid h-10 items-center border-b border-border bg-surface-sunken pl-14 pr-4 text-[12px] font-semibold uppercase text-muted-foreground",
                  ISSUE_COLS,
                )}
              >
                {["Key", "Title", "Project", "Status", "Priority"].map((h) => (
                  <span key={h} role="columnheader">
                    {h}
                  </span>
                ))}
                {["Estimate", "Logged", "Remaining"].map((h) => (
                  <span key={h} role="columnheader" className="text-right">
                    {h}
                  </span>
                ))}
              </div>
            </div>
            <div role="rowgroup">
              {issues.map((issue) => (
                <div
                  key={issue.id}
                  role="row"
                  className={cn(
                    "grid h-9 items-center border-b border-muted pl-14 pr-4 text-[13px] text-foreground",
                    ISSUE_COLS,
                  )}
                >
                  <span role="cell">
                    <Link
                      href={`/projects/${issue.projectId}/issues/${issue.id}`}
                      className="font-mono text-[12px] text-[#276ECA] hover:underline dark:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    >
                      {issue.key}
                    </Link>
                  </span>
                  <span role="cell" className="truncate font-medium">
                    {issue.title}
                  </span>
                  <span role="cell">
                    <span
                      title={issue.projectName}
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        stableTinted(issue.projectKey),
                      )}
                    >
                      {issue.projectKey}
                    </span>
                  </span>
                  <span role="cell">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        STATUS_PILL[issue.status].tone,
                      )}
                    >
                      {STATUS_PILL[issue.status].label}
                    </span>
                  </span>
                  <span role="cell" className="flex items-center gap-1 text-[12px] text-foreground-soft">
                    <MaterialSymbol
                      name={PRIORITY_MARK[issue.priority].icon}
                      size={15}
                      className={PRIORITY_MARK[issue.priority].tone}
                    />
                    {PRIORITY_MARK[issue.priority].label}
                  </span>
                  <span role="cell" className="text-right text-foreground-soft">
                    {issue.estimateMinutes === null ? (
                      <span className="text-muted-foreground">no est.</span>
                    ) : (
                      hours(issue.estimateMinutes)
                    )}
                  </span>
                  {/* Muted on an unestimated row: shown, but outside the
                      footer's estimated-vs-logged sum (BR-20). */}
                  <span
                    role="cell"
                    className={cn(
                      "text-right",
                      issue.estimateMinutes === null ? "text-muted-foreground" : "text-foreground-soft",
                    )}
                  >
                    {hours(issue.loggedMinutes)}
                  </span>
                  <span
                    role="cell"
                    className={cn(
                      "text-right",
                      issue.estimateMinutes === null ? "text-muted-foreground" : "font-medium",
                    )}
                  >
                    {issue.estimateMinutes === null ? "no est." : hours(issue.remainingMinutes)}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-surface-sunken py-2 pl-14 pr-4 text-[12px] text-muted-foreground">
            <span>{projectSplit(issues)}</span>
            <span className="flex flex-wrap items-center gap-x-4">
              {estimateVsLogged(issues) && <span>{estimateVsLogged(issues)}</span>}
              {row.unestimated > 0 && (
                <Link
                  href={personUnestimatedHref(row.userId, projectId)}
                  className="font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  {sprint ? "View all their unestimated →" : "View their unestimated →"}
                </Link>
              )}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
