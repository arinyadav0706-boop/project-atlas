import type { WorkloadTeamDto } from "@/features/workload/types/workload.types";

/** "Platform squad · 5 people" — the team pill on every Workload screen. */
export function teamLabel(team: WorkloadTeamDto): string {
  return `${team.name} · ${team.memberCount} ${team.memberCount === 1 ? "person" : "people"}`;
}
