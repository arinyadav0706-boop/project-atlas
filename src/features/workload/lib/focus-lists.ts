import type { WorkloadRowDto } from "@/features/workload/types/workload.types";

/**
 * Has room (21_workload BR-21): idle people first — nothing open is the most
 * room there is — then light ones, least queued first. Idle people used to be
 * counted in Team mix and never named, so an all-idle team read "Nobody has
 * spare capacity right now".
 */
export function hasRoom(rows: WorkloadRowDto[]): WorkloadRowDto[] {
  const byName = (a: WorkloadRowDto, b: WorkloadRowDto) => a.name.localeCompare(b.name);
  const idle = rows.filter((r) => r.status === "IDLE").sort(byName);
  const light = rows
    .filter((r) => r.status === "LIGHT")
    .sort((a, b) => a.remainingMinutes - b.remainingMinutes || byName(a, b));
  return [...idle, ...light];
}
