"use client";

import { PillMenu } from "@/shared/components/ui/pill-menu";
import { teamLabel } from "@/features/workload/lib/team-label";
import type { WorkloadTeamDto } from "@/features/workload/types/workload.types";

export function TeamPicker({
  teams,
  value,
  onChange,
}: {
  teams: WorkloadTeamDto[];
  value: string | null;
  onChange: (teamId: string) => void;
}) {
  return (
    <PillMenu
      label="Team"
      value={value}
      options={teams.map((team) => ({ value: team.id, label: teamLabel(team) }))}
      onChange={onChange}
      placeholder="Choose a team"
    />
  );
}
