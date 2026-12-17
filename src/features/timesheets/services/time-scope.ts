import { AdminCapability, hasCapability } from "@/features/admin/authz/capabilities";
import { TeamService } from "@/features/teams/services/team.service";
import type { Actor } from "@/shared/types/actor";

/**
 * Who sees whose time (ADR-0083 §2, 38_timesheet_approvals BR-1): one rule for
 * every timesheet read beyond your own week.
 *
 * - `orgWide`: a holder of VIEW_TIME_REPORTS — every org admin, and members
 *   granted it — sees everyone in the organization.
 * - `managed`: a team manager sees everyone in the teams they manage and their
 *   descendant teams (ADR-0032), never themselves.
 *
 * Approvers are not here: being asked to approve a week is a property of that
 * week (`isApproverOf`), checked where the week is read. All of this is
 * read-only — deciding stays with the slot holders (BR-2).
 */
export interface TimeScope {
  orgWide: boolean;
  managed: ReadonlySet<string>;
}

export async function timeScope(actor: Actor): Promise<TimeScope> {
  const orgWide = hasCapability(actor, AdminCapability.VIEW_TIME_REPORTS);
  if (orgWide) return { orgWide, managed: new Set() };
  const managed = await TeamService.getManagedUserIds(actor);
  managed.delete(actor.userId);
  return { orgWide, managed };
}

/** Whether the scope covers someone else's whole week (not via a slot). */
export function scopeCovers(scope: TimeScope, ownerId: string): boolean {
  return scope.orgWide || scope.managed.has(ownerId);
}

export function scopeIsEmpty(scope: TimeScope): boolean {
  return !scope.orgWide && scope.managed.size === 0;
}
