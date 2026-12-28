import type { Actor } from "@/shared/types/actor";
import { AdminCapability, hasCapability } from "@/features/admin/authz/capabilities";
import { PeopleVisibilityRepository } from "@/features/authorization/repositories/people-visibility.repository";
import { descendantTeamIds, managedTeamIds } from "@/features/authorization/lib/team-tree";

// Who may see a person's work (ADR-0032, ADR-0096): the ONE place the rule
// lives. A person always sees their own work; a manager sees the members of
// the teams they manage and of every team below those; a holder of the
// surface's org-wide capability sees everyone in the organization. Never
// across organizations (F-1). Read-only: nothing here grants an edit.
//
// The org-wide capability is a parameter, not a constant, because the
// surfaces disagree on purpose: anyone granted VIEW_TIME_REPORTS sees every
// timesheet but not everyone's issue queue. Callers pass one of `OrgWide`.

/** Each surface's org-wide capability (ADR-0096 §2). */
export const OrgWide = {
  /** Workload, Home's team panels and the issue list's person filter. Admins only today. */
  WORK: AdminCapability.MANAGE_TEAMS,
  /** Timesheets, Team timesheets and time reports (ADR-0083 §2). Admins, and members granted it. */
  TIME: AdminCapability.VIEW_TIME_REPORTS,
} as const;

export type OrgWideCapability = (typeof OrgWide)[keyof typeof OrgWide];

export interface PeopleScope {
  /** Holds the surface's org-wide capability: everyone in the org is visible. */
  orgWide: boolean;
  /** Teams the actor manages, and every team below them. Not worked out when `orgWide`. */
  teamIds: ReadonlySet<string>;
  /** Members of `teamIds`, never the actor. Not worked out when `orgWide`. */
  reports: ReadonlySet<string>;
}

const NONE: ReadonlySet<string> = new Set();

async function managementChain(actor: Actor): Promise<{ teamIds: Set<string>; reports: Set<string> }> {
  const rows = await PeopleVisibilityRepository.hierarchyRows(actor.organizationId);
  const teamIds = managedTeamIds(actor.userId, rows);
  if (teamIds.size === 0) return { teamIds, reports: new Set() };
  const members = await PeopleVisibilityRepository.memberIdsOfTeams([...teamIds]);
  const reports = new Set(members.map((m) => m.userId));
  reports.delete(actor.userId);
  return { teamIds, reports };
}

export const PeopleVisibility = {
  /**
   * The actor's scope over people on a surface. Pass `null` for a surface
   * that only managers get (Home's Team timesheets, My team): an org-wide
   * capability does not make someone a manager.
   */
  async scope(actor: Actor, orgWide: OrgWideCapability | null): Promise<PeopleScope> {
    if (orgWide && hasCapability(actor, orgWide)) return { orgWide: true, teamIds: NONE, reports: NONE };
    return { orgWide: false, ...(await managementChain(actor)) };
  },

  /** The people the actor manages, at any depth, without themselves. */
  async reports(actor: Actor): Promise<Set<string>> {
    return (await managementChain(actor)).reports;
  },

  /**
   * `canViewUserWork` (ADR-0032 §Decision): may the actor see this person's
   * work on this surface? Someone outside the organization is never visible,
   * whatever the actor holds, so a cross-tenant id reads as missing.
   * `known` is the actor's `scope(actor, orgWide)` when the caller already
   * has it (one walk for many people); it must be for the same `orgWide`.
   */
  async canViewUserWork(
    actor: Actor,
    userId: string,
    orgWide: OrgWideCapability | null,
    known?: PeopleScope,
  ): Promise<boolean> {
    if (userId === actor.userId) return true;
    const s = known ?? (await this.scope(actor, orgWide));
    // Scope first: a non-report is refused without the org lookup.
    if (!s.orgWide && !s.reports.has(userId)) return false;
    return (await PeopleVisibilityRepository.userInOrg(userId, actor.organizationId)) !== null;
  },

  /**
   * The teams a scope picker offers: every team for an org-wide viewer,
   * otherwise the teams the actor manages and their descendants. Name order.
   */
  async teamsInScope(
    actor: Actor,
    orgWide: boolean,
  ): Promise<{ id: string; name: string; parentId: string | null }[]> {
    const rows = await PeopleVisibilityRepository.hierarchyRows(actor.organizationId);
    const keep = orgWide ? null : managedTeamIds(actor.userId, rows);
    return rows
      .filter((r) => !keep || keep.has(r.id))
      .map((r) => ({ id: r.id, name: r.name, parentId: r.parentTeamId }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  /**
   * Members of a team and every team below it (a team includes its
   * descendants). Null when the team is not in the actor's org. It says who
   * is in the team, not whether the actor may see them: callers intersect it
   * with their scope.
   */
  async memberIdsOfTeamTree(actor: Actor, teamId: string): Promise<Set<string> | null> {
    const rows = await PeopleVisibilityRepository.hierarchyRows(actor.organizationId);
    if (!rows.some((r) => r.id === teamId)) return null;
    const members = await PeopleVisibilityRepository.memberIdsOfTeams([...descendantTeamIds([teamId], rows)]);
    return new Set(members.map((m) => m.userId));
  },
};
