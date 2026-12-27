import { hasRoom } from "@/features/workload/lib/focus-lists";
import type { WorkloadDto, WorkloadRowDto } from "@/features/workload/types/workload.types";
import type { HomeTeamLoadBandDto, HomeTeamLoadDto, HomeTeamLoadPersonDto } from "@/features/home/types/home.types";

// Team load (02_home BR-28, ADR-0100) is the Workload page's answer, shortened:
// this maps a WorkloadDto and adds no arithmetic. Bands, weeks and order are
// the page's, so a name here reads the same there.

/** Names per band on Home; the rest are one click away on All people. */
export const TEAM_LOAD_NAMES = 5;

function person(row: WorkloadRowDto): HomeTeamLoadPersonDto {
  return {
    userId: row.userId,
    name: row.name,
    status: row.status,
    weeksOfWork: row.weeksOfWork,
    openIssues: row.openIssues,
  };
}

function band(rows: WorkloadRowDto[]): HomeTeamLoadBandDto {
  return { count: rows.length, people: rows.slice(0, TEAM_LOAD_NAMES).map(person) };
}

/**
 * A team's figures as Home shows them. A WorkloadDto with no team selected
 * (nothing in scope, or only a led project) maps to "no team": Home's panel is
 * the team path only (ADR-0100 §2).
 */
export function toTeamLoad(workload: WorkloadDto): HomeTeamLoadDto {
  const team = workload.teams.find((t) => t.id === workload.selectedTeamId) ?? null;
  // Rows arrive most loaded first (21_workload BR-10), so each band keeps it.
  const rows = team ? workload.rows : [];
  return {
    team,
    teamCount: workload.teams.length,
    people: team ? workload.totals.people : 0,
    overloaded: band(rows.filter((r) => r.status === "OVERLOADED")),
    balanced: band(rows.filter((r) => r.status === "BALANCED")),
    hasRoom: band(hasRoom(rows)),
    idle: team ? workload.totals.idle : 0,
    openIssues: team ? workload.totals.openIssues : 0,
    unestimated: team ? workload.totals.unestimated : 0,
    workingWeek: workload.workingWeek.label,
  };
}
