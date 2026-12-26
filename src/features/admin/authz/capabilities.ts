import { ForbiddenError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";

// Capability-based authorization for the admin control plane (ADR-0022 §1).
// Admin services ask "does the actor hold this capability?" — never
// "is the actor an ADMIN?" — so delegated scopes / custom roles (15_roles.md
// Future Scope) land by changing resolveCapabilities ALONE, with no service or
// route change. This is the entire indirection, and it is deliberate.
export const AdminCapability = {
  MANAGE_ORGANIZATION: "MANAGE_ORGANIZATION",
  MANAGE_FEATURE_FLAGS: "MANAGE_FEATURE_FLAGS",
  VIEW_AUDIT_LOG: "VIEW_AUDIT_LOG",
  // Consumed by User Management (module 14) when it mounts into the console.
  MANAGE_USERS: "MANAGE_USERS",
  // Teams & Hierarchy (module 20, ADR-0031) — create teams, assign managers,
  // manage membership.
  MANAGE_TEAMS: "MANAGE_TEAMS",
  // Custom fields (module 24, ADR-0042) — the org-level field library. Note
  // this governs the DEFINITIONS only; enabling a field on a project is a
  // project-LEAD action, and setting a value is an ordinary issue edit.
  MANAGE_CUSTOM_FIELDS: "MANAGE_CUSTOM_FIELDS",
  // Code integration (module 34, ADR-0053) — connections to a git host. Org
  // level rather than project level because a connection holds a secret and
  // spans every project the organization has.
  MANAGE_CODE_CONNECTIONS: "MANAGE_CODE_CONNECTIONS",
  // Timesheet admin (module 39, ADR-0084): activities, categories, clients
  // and the timesheet policy. A console capability, so never grantable.
  MANAGE_TIMESHEETS: "MANAGE_TIMESHEETS",
  // Not an admin-console capability: read-only sight of everyone's timesheets
  // (ADR-0059 §6.4, ADR-0083 §2). Admins hold it; a MEMBER holds it only by a
  // grant (GRANTABLE_CAPABILITIES).
  VIEW_TIME_REPORTS: "VIEW_TIME_REPORTS",
  // Not an admin-console capability either (ADR-0090): create projects while
  // the organization restricts it, and review project requests. Admins hold
  // it; a MEMBER only by a grant.
  CREATE_PROJECTS: "CREATE_PROJECTS",
} as const;

export type AdminCapability = (typeof AdminCapability)[keyof typeof AdminCapability];

const ALL_CAPABILITIES: readonly AdminCapability[] = Object.values(AdminCapability);

/**
 * The capabilities an admin may grant to a MEMBER (ADR-0083 §1). The console
 * capabilities stay with the ADMIN role and are never grantable; a value that
 * later leaves this list stops working at once, whatever the table holds.
 */
export const GRANTABLE_CAPABILITIES = [
  AdminCapability.VIEW_TIME_REPORTS,
  AdminCapability.CREATE_PROJECTS,
] as const;
export type GrantableCapability = (typeof GRANTABLE_CAPABILITIES)[number];

export function isGrantableCapability(value: string): value is GrantableCapability {
  return (GRANTABLE_CAPABILITIES as readonly string[]).includes(value);
}

// The single point where people become capabilities. An org ADMIN holds every
// capability; a MEMBER holds the allow-listed ones granted to them (ADR-0083).
export function resolveCapabilities(actor: Actor): ReadonlySet<AdminCapability> {
  if (actor.orgRole === "ADMIN") return new Set(ALL_CAPABILITIES);
  return new Set((actor.grants ?? []).filter(isGrantableCapability));
}

export function hasCapability(actor: Actor, capability: AdminCapability): boolean {
  return resolveCapabilities(actor).has(capability);
}

// The server-side guard every admin service method calls first (Coding
// Standards §7). Throws ForbiddenError → 403 at the route boundary.
export function requireCapability(actor: Actor, capability: AdminCapability): void {
  if (!hasCapability(actor, capability)) {
    throw new ForbiddenError("You do not have permission to perform this admin action.");
  }
}
