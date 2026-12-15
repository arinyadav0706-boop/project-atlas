"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { teamLabel } from "@/features/workload/lib/team-label";
import type { WorkloadTeamDto } from "@/features/workload/types/workload.types";

// Stitch 18/19's "Platform squad · 5 people ▾" pill. A Select underneath, so
// the list is keyboard- and screen-reader-complete without a custom menu.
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
    <Select value={value ?? undefined} onValueChange={onChange}>
      <SelectTrigger
        aria-label="Team"
        className="h-[34px] w-auto max-w-[280px] rounded-full px-3.5 text-[13px] font-medium shadow-card [&>span]:truncate"
      >
        <SelectValue placeholder="Choose a team" />
      </SelectTrigger>
      <SelectContent>
        {teams.map((team) => (
          <SelectItem key={team.id} value={team.id}>
            {teamLabel(team)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
