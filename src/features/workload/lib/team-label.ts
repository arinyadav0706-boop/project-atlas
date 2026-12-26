import type {
  WorkloadDto,
  WorkloadLedProjectDto,
  WorkloadTeamDto,
} from "@/features/workload/types/workload.types";

function people(n: number): string {
  return `${n} ${n === 1 ? "person" : "people"}`;
}

/** "Platform squad · 5 people" — the team pill on every Workload screen. */
export function teamLabel(team: WorkloadTeamDto): string {
  return `${team.name} · ${people(team.memberCount)}`;
}

/** "EAGLES Platform (project) · 5 people" — a lead's project scope (BR-17). */
export function ledProjectLabel(project: WorkloadLedProjectDto): string {
  return `${project.name} (project) · ${people(project.memberCount)}`;
}

/** The selected scope's pill, whichever kind it is. */
export function scopeLabel(
  data: Pick<WorkloadDto, "teams" | "ledProjects" | "selectedTeamId" | "selectedProjectId">,
): string | undefined {
  const team = data.teams.find((t) => t.id === data.selectedTeamId);
  if (team) return teamLabel(team);
  const project = data.ledProjects.find((p) => p.id === data.selectedProjectId);
  return project ? ledProjectLabel(project) : undefined;
}
