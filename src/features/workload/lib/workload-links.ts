// Where the Workload page's caveats link to, on the cross-project Issues list
// (22_saved_views). Each link opens what its sentence counts, as far as the
// Issues filter can say it (21_workload BR-18, BR-19).

/**
 * "View unestimated": the scope's open unestimated issues. A team is carried
 * as `teamId` — the manager's people scope, the filter's own key for it — and
 * a lead's project as `projectIds` (BR-17).
 */
export function unestimatedHref(scope: {
  teamId: string | null;
  projectId: string | null;
  sprintId: string | null;
}): string {
  const q = new URLSearchParams();
  if (scope.teamId) q.set("teamId", scope.teamId);
  else if (scope.projectId) q.set("projectIds", scope.projectId);
  q.set("hasEstimate", "false");
  q.set("openOnly", "true");
  if (scope.sprintId) q.set("sprintId", scope.sprintId);
  return `/issues?${q.toString()}`;
}

/** "View unassigned": open work with no assignee in the projects it was counted in. */
export function unassignedHref(unassigned: { projectIds: string[]; sprintId: string | null }): string {
  const q = new URLSearchParams();
  for (const id of unassigned.projectIds) q.append("projectIds", id);
  q.set("unassigned", "true");
  q.set("openOnly", "true");
  if (unassigned.sprintId) q.set("sprintId", unassigned.sprintId);
  return `/issues?${q.toString()}`;
}

/** One person's open unestimated issues, from their drill-in; a lead's in their project only. */
export function personUnestimatedHref(userId: string, projectId?: string | null): string {
  const q = new URLSearchParams({ assigneeId: userId, hasEstimate: "false", openOnly: "true" });
  if (projectId) q.set("projectIds", projectId);
  return `/issues?${q.toString()}`;
}
