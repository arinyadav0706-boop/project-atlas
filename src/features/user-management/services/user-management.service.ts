import type { Actor } from "@/shared/types/actor";
import { ConflictError, NotFoundError, ValidationError } from "@/shared/lib/errors";
import { getAllowedEmailDomains } from "@/shared/lib/env";
import {
  AdminCapability,
  isGrantableCapability,
  requireCapability,
} from "@/features/admin/authz/capabilities";
import { AuditAction } from "@/features/admin/audit/audit-actions";
import { AuditLogService } from "@/features/admin/services/audit-log.service";
import { UserManagementRepository } from "@/features/user-management/repositories/user-management.repository";
import type {
  ManagedUserDto,
  ManagedUserPageDto,
  UserTotalsDto,
} from "@/features/user-management/types/user-management.types";
import type {
  InviteUserInput,
  UpdateUserAdminInput,
  UserListQuery,
} from "@/features/user-management/validation/user-management.schemas";
import { capabilityParamSchema } from "@/features/user-management/validation/user-management.schemas";

type UserRow = {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  orgRole: "ADMIN" | "MEMBER";
  isActive: boolean;
  lastLoginAt: Date | null;
  passwordHash: string | null;
  createdAt: Date;
  capabilityGrants: { capability: string }[];
};

function toDto(row: UserRow): ManagedUserDto {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    avatarUrl: row.avatarUrl,
    orgRole: row.orgRole,
    isActive: row.isActive,
    lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
    hasSignedIn: row.lastLoginAt !== null || row.passwordHash !== null,
    createdAt: row.createdAt.toISOString(),
    grantedCapabilities: row.capabilityGrants.map((g) => g.capability).filter(isGrantableCapability),
  };
}

async function auditGrant(
  actor: Actor,
  action: typeof AuditAction.CAPABILITY_GRANTED | typeof AuditAction.CAPABILITY_REVOKED,
  userId: string,
  capability: string,
  reason?: string,
) {
  await AuditLogService.record({
    organizationId: actor.organizationId,
    actorId: actor.userId,
    action,
    entityType: "User",
    entityId: userId,
    afterData: { capability, ...(reason ? { reason } : {}) },
  });
}

export const UserManagementService = {
  async list(actor: Actor, query: UserListQuery): Promise<ManagedUserPageDto> {
    requireCapability(actor, AdminCapability.MANAGE_USERS);
    const { rows, total } = await UserManagementRepository.list({
      organizationId: actor.organizationId,
      q: query.q,
      role: query.role,
      status: query.status,
      capability: query.capability,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });
    return {
      data: rows.map(toDto),
      pagination: { page: query.page, pageSize: query.pageSize, total },
    };
  },

  // The Users tiles (Stitch 24b, ADR-0080): each is the list total for one
  // filter, org-wide, whatever the table is filtered to.
  async totals(actor: Actor): Promise<UserTotalsDto> {
    requireCapability(actor, AdminCapability.MANAGE_USERS);
    const organizationId = actor.organizationId;
    const [all, active, deactivated, admins] = await Promise.all([
      UserManagementRepository.count({ organizationId }),
      UserManagementRepository.count({ organizationId, status: "active" }),
      UserManagementRepository.count({ organizationId, status: "inactive" }),
      UserManagementRepository.count({ organizationId, role: "ADMIN" }),
    ]);
    return { all, active, deactivated, admins };
  },

  async invite(actor: Actor, input: InviteUserInput): Promise<ManagedUserDto> {
    requireCapability(actor, AdminCapability.MANAGE_USERS);

    // BR-3: enforce the domain allow-list at invite time (fail fast).
    const allowed = getAllowedEmailDomains();
    if (allowed.length > 0) {
      const domain = input.email.split("@")[1] ?? "";
      if (!allowed.includes(domain)) {
        throw new ValidationError(
          `Email domain is not allowed. Permitted: ${allowed.join(", ")}.`,
        );
      }
    }

    // BR-2: a pre-existing row (in any org — email is globally unique) means we
    // can't create a duplicate; surface it rather than silently colliding.
    const existing = await UserManagementRepository.findByEmail(input.email);
    if (existing) {
      throw new ConflictError("A user with that email already exists.");
    }

    const created = await UserManagementRepository.invite({
      organizationId: actor.organizationId,
      email: input.email,
      name: input.name,
      orgRole: input.orgRole,
      actorId: actor.userId,
    });

    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.USER_INVITED,
      entityType: "User",
      entityId: created.id,
      afterData: { email: created.email, name: created.name, orgRole: created.orgRole },
    });

    return toDto(created);
  },

  async update(
    actor: Actor,
    userId: string,
    input: UpdateUserAdminInput,
  ): Promise<ManagedUserDto> {
    requireCapability(actor, AdminCapability.MANAGE_USERS);

    // F-1: only users in the actor's own org (never reveal another tenant's).
    const target = await UserManagementRepository.findInOrg(actor.organizationId, userId);
    if (!target) throw new NotFoundError("User not found.");

    // BR-9 (ADR-0080): your own role and status are another admin's to
    // change. Demoting yourself drops you out of the console mid-action.
    const changesSelf =
      target.id === actor.userId &&
      ((input.orgRole !== undefined && input.orgRole !== target.orgRole) ||
        (input.isActive !== undefined && input.isActive !== target.isActive));
    if (changesSelf) {
      throw new ConflictError("You can't change your own role or deactivate yourself.");
    }

    const nextRole = input.orgRole ?? target.orgRole;
    const nextActive = input.isActive ?? target.isActive;

    // BR-5/BR-9: the org must always keep at least one active ADMIN. If this
    // change would strip the target's active-admin status, ensure someone else
    // still holds it.
    const wasActiveAdmin = target.orgRole === "ADMIN" && target.isActive;
    const staysActiveAdmin = nextRole === "ADMIN" && nextActive;
    if (wasActiveAdmin && !staysActiveAdmin) {
      const others = await UserManagementRepository.countOtherActiveAdmins(
        actor.organizationId,
        target.id,
      );
      if (others === 0) {
        throw new ConflictError(
          "The organization must keep at least one active admin — promote someone else first.",
        );
      }
    }

    // ADR-0083 §1: a promotion revokes every grant, in the same transaction,
    // so a later demotion can't bring access back silently.
    const promoted = input.orgRole === "ADMIN" && target.orgRole !== "ADMIN";
    const { user: updated, revoked } = await UserManagementRepository.update(userId, {
      orgRole: input.orgRole,
      isActive: input.isActive,
      actorId: actor.userId,
      revokeGrants: promoted,
    });
    for (const capability of revoked) {
      await auditGrant(actor, AuditAction.CAPABILITY_REVOKED, userId, capability, "promoted to admin");
    }

    // BR-7: audit role and status changes separately (each with before/after).
    if (input.orgRole !== undefined && input.orgRole !== target.orgRole) {
      await AuditLogService.record({
        organizationId: actor.organizationId,
        actorId: actor.userId,
        action: AuditAction.USER_ROLE_CHANGED,
        entityType: "User",
        entityId: userId,
        beforeData: { orgRole: target.orgRole },
        afterData: { orgRole: updated.orgRole },
      });
    }
    if (input.isActive !== undefined && input.isActive !== target.isActive) {
      await AuditLogService.record({
        organizationId: actor.organizationId,
        actorId: actor.userId,
        action: AuditAction.USER_STATUS_CHANGED,
        entityType: "User",
        entityId: userId,
        beforeData: { isActive: target.isActive },
        afterData: { isActive: updated.isActive },
      });
    }

    return toDto(updated);
  },

  /**
   * PUT /admin/users/{userId}/capabilities/{capability} (ADR-0083 §1,
   * 14_user_management BR-10–BR-12). Only an active MEMBER of the caller's
   * org; an ADMIN — which includes the caller — already holds everything.
   */
  async grantCapability(actor: Actor, userId: string, capability: string): Promise<ManagedUserDto> {
    requireCapability(actor, AdminCapability.MANAGE_USERS);
    if (!capabilityParamSchema.safeParse(capability).success) {
      throw new ValidationError("That capability can't be granted.");
    }
    const target = await UserManagementRepository.findInOrg(actor.organizationId, userId);
    if (!target) throw new NotFoundError("User not found.");
    if (target.orgRole === "ADMIN") {
      throw new ConflictError(
        capability === AdminCapability.CREATE_PROJECTS
          ? "Admins can already create projects."
          : "Admins already see everyone's time.",
      );
    }
    if (!target.isActive) throw new ConflictError(`Reactivate ${target.name} first.`);
    const written = await UserManagementRepository.grant({
      organizationId: actor.organizationId,
      userId,
      capability,
      actorId: actor.userId,
    });
    if (written) await auditGrant(actor, AuditAction.CAPABILITY_GRANTED, userId, capability);
    const fresh = await UserManagementRepository.findInOrg(actor.organizationId, userId);
    return toDto(fresh ?? target);
  },

  // DELETE …/capabilities/{capability}: idempotent, allowed for a deactivated
  // person (BR-11).
  async revokeCapability(actor: Actor, userId: string, capability: string): Promise<ManagedUserDto> {
    requireCapability(actor, AdminCapability.MANAGE_USERS);
    if (!capabilityParamSchema.safeParse(capability).success) {
      throw new ValidationError("That capability can't be granted.");
    }
    const target = await UserManagementRepository.findInOrg(actor.organizationId, userId);
    if (!target) throw new NotFoundError("User not found.");
    const revoked = await UserManagementRepository.revoke({ userId, capability, actorId: actor.userId });
    if (revoked) await auditGrant(actor, AuditAction.CAPABILITY_REVOKED, userId, capability);
    const fresh = await UserManagementRepository.findInOrg(actor.organizationId, userId);
    return toDto(fresh ?? target);
  },
};
