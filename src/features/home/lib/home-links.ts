import type { Actor } from "@/shared/types/actor";

// The issue filter takes at most this many projects (issue-filter.schemas).
const MAX_PROJECTS_IN_LINK = 50;

/**
 * `/issues?…` for a Home number, scoped to the same projects the number counts
 * (02_home BR-7, BR-9; audit A-8).
 *
 * A member's Issues list is already their member projects, so their links stay
 * short. An org admin's list is every project in the organization, while Home
 * counts only the ones they belong to; without the projects in the link, "151
 * open" could open a longer list. Past the filter's limit the scope is left
 * out rather than cut, which would be wrong the other way.
 */
export function homeIssuesHref(actor: Actor, projectIds: string[], params: Record<string, string>): string {
  const query = new URLSearchParams(params);
  if (actor.orgRole === "ADMIN" && projectIds.length > 0 && projectIds.length <= MAX_PROJECTS_IN_LINK) {
    for (const id of projectIds) query.append("projectIds", id);
  }
  return `/issues?${query.toString()}`;
}
