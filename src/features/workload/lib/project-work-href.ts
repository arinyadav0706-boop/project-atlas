/**
 * The open issues a Project balance row or segment counts (audit A-15): the
 * team's (or one person's) open work in that project, not the whole project.
 * `teamId` is the membership Workload reads (22_saved_views BR-14a). Under the
 * Active sprints filter, `sprintId` is that project's active sprint (BR-16a).
 */
export function projectWorkHref(
  projectId: string,
  teamId: string | null,
  assigneeId?: string,
  sprintId?: string | null,
): string {
  const q = new URLSearchParams({ openOnly: "true" });
  if (assigneeId) q.set("assigneeId", assigneeId);
  else if (teamId) q.set("teamId", teamId);
  if (sprintId) q.set("sprintId", sprintId);
  q.set("group", "none");
  return `/projects/${projectId}/issues?${q.toString()}`;
}
