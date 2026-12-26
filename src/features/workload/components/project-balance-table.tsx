"use client";

import Link from "next/link";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/shared/components/ui/tooltip";
import { usePagination } from "@/shared/hooks/use-pagination";
import { stableTinted } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";
import { CARD, hours, SECTION_ORDER, STATUS_META } from "@/features/workload/components/status-meta";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import type { WorkloadProjectDto } from "@/features/workload/types/workload.types";
import { projectWorkHref } from "@/features/workload/lib/project-work-href";

// PROJECT · REMAINING · WHO CARRIES IT · PEOPLE · ISSUES · WEEKS PER PERSON (Stitch 19b).
const COLS = "grid-cols-[220px_110px_1fr_90px_90px_140px]";
const MIN_SEGMENT_PERCENT = 2;

// The full Project balance list. The overview card shows five rows as
// sentences; here every project gets a row and the numbers get columns, so a
// lead can scan "issues" down the page without reading prose.
export function ProjectBalanceTable({
  projects,
  teamId,
}: {
  projects: WorkloadProjectDto[];
  teamId: string | null;
}) {
  const pager = usePagination({ items: projects, initialPageSize: 25, itemLabel: "projects" });
  // Bars share one scale across pages, so page 2's bars aren't stretched to
  // look as heavy as page 1's.
  const heaviest = projects.reduce((max, p) => Math.max(max, p.remainingMinutes), 0);

  if (projects.length === 0) {
    return (
      <div className={cn(CARD, "px-6 py-14 text-center text-[13px] text-muted-foreground")}>
        Nobody on this team has an open issue in any project.
      </div>
    );
  }

  return (
    <TooltipProvider delayDuration={150}>
      <div className={cn(CARD, "overflow-hidden")}>
        <div className="overflow-x-auto">
          <div role="table" aria-label="Project balance" className="min-w-[860px]">
            <div
              role="row"
              className={cn(
                "grid h-10 items-center border-b border-border bg-surface-sunken px-5 text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground",
                COLS,
              )}
            >
              <span role="columnheader">Project</span>
              <span role="columnheader">Remaining</span>
              <span role="columnheader">Who carries it</span>
              <span role="columnheader" className="text-right">People</span>
              <span role="columnheader" className="text-right">Issues</span>
              <span role="columnheader" className="text-right">Weeks per person</span>
            </div>
            {pager.paginatedItems.map((project) => (
              <Row key={project.projectId} project={project} heaviest={heaviest} teamId={teamId} />
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-sunken px-5 py-3.5 text-[12px] text-muted-foreground">
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {SECTION_ORDER.map((band) => (
              <li key={band} className="flex items-center gap-1.5">
                <span aria-hidden className={cn("size-2 rounded-full", STATUS_META[band].dot)} />
                {STATUS_META[band].label}
              </li>
            ))}
          </ul>
          <span>
            Weeks per person is an even split among people already on it — a spread, not a forecast.
          </span>
        </div>
        <PillPagination
          label="Project pages"
          noun="Projects"
          page={pager.currentPage}
          pages={pager.totalPages}
          from={pager.startIndex + 1}
          to={pager.endIndex}
          total={projects.length}
          pageSize={pager.pageSize}
          onPage={pager.setPage}
          onPageSize={pager.setPageSize}
          className="px-5"
        />
      </div>
    </TooltipProvider>
  );
}

function Row({
  project,
  heaviest,
  teamId,
}: {
  project: WorkloadProjectDto;
  heaviest: number;
  teamId: string | null;
}) {
  const estimated = project.remainingMinutes > 0;
  const width = heaviest === 0 ? 0 : (project.remainingMinutes / heaviest) * 100;
  const segments = estimated
    ? project.segments.filter(
        (s) => (s.minutes / project.remainingMinutes) * 100 >= MIN_SEGMENT_PERCENT,
      )
    : [];

  return (
    <div
      role="row"
      className={cn(
        // The whole row opens what it counts (audit A-15); the person
        // segments sit above that link and open their own share.
        "relative grid h-16 items-center border-b border-muted px-5 text-[13px] text-foreground transition-colors last:border-b-0 hover:bg-surface-sunken",
        COLS,
      )}
    >
      <span role="cell" className="min-w-0">
        <Link
          href={projectWorkHref(project.projectId, teamId, undefined, project.sprintId)}
          className="group flex min-w-0 items-center gap-2.5 after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <span className={cn("shrink-0 rounded-full px-2 py-[3px] text-[11px] font-semibold", stableTinted(project.key))}>
            {project.key}
          </span>
          <span className="truncate font-semibold group-hover:underline">{project.name}</span>
        </Link>
      </span>
      <span role="cell" className={estimated ? "font-semibold" : "text-muted-foreground"}>
        {estimated ? hours(project.remainingMinutes) : "no estimate"}
      </span>
      <span role="cell" className="flex items-center pr-6">
        {estimated ? (
          <span className="relative z-[1] flex h-3 items-center gap-0.5" style={{ width: `${width}%` }}>
            {segments.map((segment, i) => (
              <Tooltip key={segment.userId}>
                <TooltipTrigger asChild>
                  <Link
                    href={projectWorkHref(project.projectId, null, segment.userId, project.sprintId)}
                    aria-label={`${segment.name} · ${hours(segment.minutes)} — open their issues in ${project.name}`}
                    className={cn(
                      "h-3 rounded-[2px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                      STATUS_META[segment.status].dot,
                      i === 0 && "rounded-l-full",
                      i === segments.length - 1 && "rounded-r-full",
                    )}
                    style={{ width: `${(segment.minutes / project.remainingMinutes) * 100}%` }}
                  />
                </TooltipTrigger>
                <TooltipContent
                  side="top"
                  className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-foreground"
                >
                  {segment.name} · {hours(segment.minutes)}
                </TooltipContent>
              </Tooltip>
            ))}
          </span>
        ) : (
          <span className="h-3 w-full rounded-full bg-[#EDEFF3] dark:bg-muted" />
        )}
      </span>
      <span role="cell" className="text-right text-foreground-soft">
        {project.people}
      </span>
      <span role="cell" className="text-right text-foreground-soft">
        {project.openIssues}
      </span>
      <span role="cell" className={cn("text-right", estimated ? "font-medium" : "text-muted-foreground")}>
        ~{estimated ? project.weeksPerPerson.toFixed(1) : "0"}
      </span>
    </div>
  );
}
