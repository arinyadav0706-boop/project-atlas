import type { WorkloadSelection } from "@/features/workload/types/workload.types";

/**
 * The query string every Workload link carries: the scope (a team, or a
 * project the reader leads) and the Active sprints filter. The scope is client
 * state on the dashboard and a route parameter on the detail routes, so a link
 * that dropped it would land on whichever scope the server picks by default.
 */
export function workloadQuery(selection: {
  teamId?: string | null;
  projectId?: string | null;
  sprint?: WorkloadSelection["sprint"] | null;
}): string {
  const q = new URLSearchParams();
  if (selection.teamId) q.set("teamId", selection.teamId);
  else if (selection.projectId) q.set("projectId", selection.projectId);
  if (selection.sprint) q.set("sprint", selection.sprint);
  return q.toString();
}

/** `path` with the carried query and any extra keys; no `?` when there is nothing to carry. */
export function withWorkloadQuery(path: string, query: string, extra?: Record<string, string>): string {
  const q = new URLSearchParams(query);
  for (const [key, value] of Object.entries(extra ?? {})) q.set(key, value);
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}
