"use client";

import { useCallback, useState } from "react";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { PillMenu } from "@/shared/components/ui/pill-menu";
import { SegmentedControl } from "@/shared/components/ui/segmented-control";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { WorkloadGrid } from "@/features/workload/components/workload-grid";
import { CapacityCard } from "@/features/workload/components/capacity-card";
import { PeopleAtAGlanceCard } from "@/features/workload/components/people-glance-card";
import { PersonFocusList } from "@/features/workload/components/person-focus-list";
import { ProjectBalanceCard } from "@/features/workload/components/project-balance-card";
import { CARD } from "@/features/workload/components/status-meta";
import { TeamMixCard } from "@/features/workload/components/team-mix-card";
import { ScopePicker } from "@/features/workload/components/team-picker";
import {
  EstimateCoverageBanner,
  UnassignedNotice,
  WorkloadSummary,
} from "@/features/workload/components/workload-summary";
import { hasRoom as hasRoomRows } from "@/features/workload/lib/focus-lists";
import { workloadQuery, withWorkloadQuery } from "@/features/workload/lib/workload-query";
import type { WorkloadDto, WorkloadSelection } from "@/features/workload/types/workload.types";

// Two questions, two views of one service call: the list answers "who is
// overloaded", the grid answers "when" (ADR-0035). The list stays the default.
type ViewMode = "list" | "grid";

const MODES: { value: ViewMode; label: string }[] = [
  { value: "list", label: "By person" },
  { value: "grid", label: "By week" },
];

// The Active sprints filter (BR-18). "all" is the absence of the filter.
type WorkFilter = "all" | "active";
const WORK_FILTERS: { value: WorkFilter; label: string }[] = [
  { value: "all", label: "All open work" },
  { value: "active", label: "Active sprints" },
];

function Notice({ icon, title, body }: { icon: MaterialSymbolName; title: string; body: string }) {
  return (
    <div className={cn(CARD, "flex flex-col items-center px-6 py-14 text-center")}>
      <span className="mb-3 flex size-14 items-center justify-center rounded-2xl bg-[#E6F5F4] text-[#1A9C95] dark:bg-[color-mix(in_srgb,#1A9C95_18%,transparent)]">
        <MaterialSymbol name={icon} size={28} />
      </span>
      <p className="text-[15px] font-semibold text-foreground">{title}</p>
      <p className="mt-1 max-w-sm text-[13px] text-muted-foreground">{body}</p>
    </div>
  );
}

export function WorkloadView({ initial }: { initial: WorkloadDto }) {
  const [data, setData] = useState<WorkloadDto>(initial);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<ViewMode>("list");

  const load = useCallback(async (selection: WorkloadSelection) => {
    setLoading(true);
    try {
      setData(await apiRequest<WorkloadDto>(withWorkloadQuery("/api/workload", workloadQuery(selection))));
    } finally {
      setLoading(false);
    }
  }, []);

  // The scope is client state here but a route parameter on the detail
  // routes, so every link out carries it — otherwise "View all people" on
  // Mobile Squad would land on whichever team the server picks by default.
  const query = workloadQuery({
    teamId: data.selectedTeamId,
    projectId: data.selectedProjectId,
    sprint: data.sprint,
  });
  const peopleHref = withWorkloadQuery("/workload/people", query);
  const personHref = (userId: string) => withWorkloadQuery("/workload/people", query, { person: userId });
  const sprintOn = data.sprint === "active";
  const projectScope = data.selectedProjectId !== null;
  const sprint = sprintOn ? ("active" as const) : undefined;

  const hasTeams = data.teams.length > 0 || data.ledProjects.length > 0;

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#E6F5F4] text-[#1A9C95] dark:bg-[color-mix(in_srgb,#1A9C95_18%,transparent)]">
          <MaterialSymbol name={ms.speed} size={22} />
        </span>
        <div>
          <h1 className="text-[24px] font-semibold leading-[1.2] tracking-[-0.01em] text-foreground">
            Workload
          </h1>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {/* A lead sees their project's share only (BR-17); saying so keeps
                "has room here" from reading as "has room". */}
            {projectScope
              ? "Open work in this project only; their total across projects may be higher."
              : "Unfinished work queued against each person, across every project."}
          </p>
        </div>
      </div>
      {hasTeams && (
        <div className="flex flex-wrap items-center gap-2.5">
          {loading && <span className="text-xs text-muted-foreground">Loading…</span>}
          <ScopePicker
            teams={data.teams}
            ledProjects={data.ledProjects}
            teamId={data.selectedTeamId}
            projectId={data.selectedProjectId}
            onChange={(scope) => load({ ...scope, sprint })}
          />
          <PillMenu
            label="Work"
            value={sprintOn ? "active" : "all"}
            options={WORK_FILTERS}
            onChange={(v) =>
              load({
                teamId: data.selectedTeamId ?? undefined,
                projectId: data.selectedProjectId ?? undefined,
                sprint: v === "active" ? "active" : undefined,
              })
            }
          />
          <SegmentedControl label="View" value={mode} options={MODES} onChange={setMode} look="pill" />
        </div>
      )}
    </div>
  );

  if (!hasTeams) {
    return (
      <div className="mx-auto flex max-w-7xl flex-col gap-4">
        {header}
        <Notice
          icon={ms.speed}
          title="You don't manage a team or lead a project yet"
          body="An admin can make you a team's manager or a project's lead, and this page will show that load."
        />
      </div>
    );
  }

  const { rows, totals } = data;
  const overloaded = rows.filter((r) => r.status === "OVERLOADED");
  const hasRoom = hasRoomRows(rows);

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 tabular-nums">
      {header}
      <WorkloadSummary totals={totals} />
      <EstimateCoverageBanner
        totals={totals}
        teamId={data.selectedTeamId}
        projectId={data.selectedProjectId}
        sprintFilter={sprintOn}
        sprintId={data.unestimatedSprintId}
      />
      <UnassignedNotice unassigned={data.unassigned} sprintFilter={sprintOn} />

      {rows.length === 0 ? (
        <Notice
          icon={ms.group}
          title={projectScope ? "This project has no members yet" : "This team has no members yet"}
          body={
            projectScope
              ? "Add people in the project's settings and their load will appear here."
              : "Add people to the team in Admin → Teams and their load will appear here."
          }
        />
      ) : mode === "grid" ? (
        <WorkloadGrid grid={data.grid} workingWeek={data.workingWeek} query={query} personHref={personHref} />
      ) : (
        // Left: the shape of the team. Right: the visuals that need width —
        // a per-person axis, and project bars whose per-person segments are
        // unreadable at a third of it. `items-start` keeps each card at its
        // own height.
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1fr_2fr]">
          <div className="flex flex-col gap-4">
            <TeamMixCard rows={rows} />
            <PeopleAtAGlanceCard rows={rows} viewAllHref={peopleHref} />
          </div>
          <div className="flex flex-col gap-4">
            <CapacityCard rows={rows} personHref={personHref} />
            {/* One project would be one bar: a lead's view has no balance to show. */}
            {!projectScope && (
              <ProjectBalanceCard
                projects={data.projects}
                teamId={data.selectedTeamId}
                viewAllHref={withWorkloadQuery("/workload/projects", query)}
              />
            )}
            <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
              <PersonFocusList
                status="OVERLOADED"
                rows={overloaded}
                emptyText="Nobody is over two weeks queued."
                personHref={personHref}
                viewAllHref={peopleHref}
              />
              <PersonFocusList
                status="LIGHT"
                rows={hasRoom}
                emptyText="Everyone has at least half a week queued."
                personHref={personHref}
                viewAllHref={peopleHref}
              />
            </div>
          </div>
        </div>
      )}

      {rows.length > 0 && (
        <p className="mt-1 text-[12px] text-muted-foreground">
          {sprintOn && "Counting only work in active sprints. "}
          Based on a {data.workingWeek.label}. Two weeks queued counts as overloaded. An admin can
          change it in Admin → Organization.
        </p>
      )}
    </div>
  );
}
