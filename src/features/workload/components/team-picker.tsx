"use client";

import { PillMenu } from "@/shared/components/ui/pill-menu";
import { ledProjectLabel, teamLabel } from "@/features/workload/lib/team-label";
import type {
  WorkloadLedProjectDto,
  WorkloadSelection,
  WorkloadTeamDto,
} from "@/features/workload/types/workload.types";

type ScopeValue = `team:${string}` | `project:${string}`;

// Teams first, then the projects the reader leads (BR-17): one menu, because
// the page shows one scope at a time and two pickers would let both be "on".
export function ScopePicker({
  teams,
  ledProjects,
  teamId,
  projectId,
  onChange,
}: {
  teams: WorkloadTeamDto[];
  ledProjects: WorkloadLedProjectDto[];
  teamId: string | null;
  projectId: string | null;
  onChange: (scope: Pick<WorkloadSelection, "teamId" | "projectId">) => void;
}) {
  const options: { value: ScopeValue; label: string }[] = [
    ...teams.map((team) => ({ value: `team:${team.id}` as const, label: teamLabel(team) })),
    ...ledProjects.map((p) => ({ value: `project:${p.id}` as const, label: ledProjectLabel(p) })),
  ];
  const value: ScopeValue | null = teamId ? `team:${teamId}` : projectId ? `project:${projectId}` : null;
  return (
    <PillMenu
      label={ledProjects.length > 0 ? "Team or project" : "Team"}
      value={value}
      options={options}
      onChange={(v) =>
        onChange(
          v.startsWith("team:") ? { teamId: v.slice("team:".length) } : { projectId: v.slice("project:".length) },
        )
      }
      placeholder="Choose a team"
    />
  );
}
