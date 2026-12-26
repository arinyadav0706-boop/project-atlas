import { prisma } from "@/shared/lib/db";
import { normalizeEmail } from "@/features/authentication/lib/email";
import type { Prisma, OrgRole } from "@prisma/client";
import { insensitiveEquals } from "@/shared/lib/insensitive-equals";

// Prisma is imported ONLY in *.repository.ts files (Feature Architecture §2).
// All queries are org-scoped by the caller (F-1).

export interface UserListFilters {
  organizationId: string;
  q?: string;
  role?: OrgRole;
  status?: "active" | "invited" | "inactive";
  // Holders of a granted capability (ADR-0083, the "Time reports" filter).
  capability?: string;
  skip: number;
  take: number;
}

const userSelect = {
  id: true,
  name: true,
  email: true,
  avatarUrl: true,
  orgRole: true,
  isActive: true,
  lastLoginAt: true,
  passwordHash: true,
  createdAt: true,
  capabilityGrants: { where: { deletedAt: null }, select: { capability: true } },
} satisfies Prisma.UserSelect;

export type UserCountFilters = Omit<UserListFilters, "skip" | "take">;

// One `where` for the list and for the tile counts (ADR-0080), so a tile's
// number is always the total its filter would list.
function whereFor(filters: UserCountFilters): Prisma.UserWhereInput {
  return {
    organizationId: filters.organizationId,
    deletedAt: null,
    ...(filters.role ? { orgRole: filters.role } : {}),
    ...(filters.status === "invited"
      ? // The same test as the Invited pill (hasSignedIn), on active users.
        { isActive: true, lastLoginAt: null, passwordHash: null }
      : filters.status
        ? { isActive: filters.status === "active" }
        : {}),
    ...(filters.capability
      ? { capabilityGrants: { some: { capability: filters.capability, deletedAt: null } } }
      : {}),
    ...(filters.q
      ? {
          OR: [
            { name: { contains: filters.q, mode: "insensitive" } },
            { email: { contains: filters.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
}

export const UserManagementRepository = {
  async list(filters: UserListFilters) {
    const where = whereFor(filters);
    const [rows, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: userSelect,
        orderBy: [{ createdAt: "desc" }],
        skip: filters.skip,
        take: filters.take,
      }),
      prisma.user.count({ where }),
    ]);
    return { rows, total };
  },

  count(filters: UserCountFilters) {
    return prisma.user.count({ where: whereFor(filters) });
  },

  // BR-1a (GL-14): an invite for an address that exists in any letter case is
  // a duplicate.
  findByEmail(email: string) {
    return prisma.user.findFirst({
      where: { email: insensitiveEquals(email.trim()) },
      select: userSelect,
    });
  },

  // Org-scoped by-id (F-1) — returns null for another tenant's user.
  findInOrg(organizationId: string, userId: string) {
    return prisma.user.findFirst({
      where: { id: userId, organizationId, deletedAt: null },
      select: userSelect,
    });
  },

  invite(input: {
    organizationId: string;
    email: string;
    name: string;
    orgRole: OrgRole;
    actorId: string;
  }) {
    return prisma.user.create({
      data: {
        organizationId: input.organizationId,
        email: normalizeEmail(input.email),
        name: input.name,
        orgRole: input.orgRole,
        isActive: true,
        createdBy: input.actorId,
        updatedBy: input.actorId,
      },
      select: userSelect,
    });
  },

  /**
   * Role and/or status change. When `revokeGrants` is set (a promotion to
   * ADMIN, ADR-0083 §1) the person's live grants are revoked in the same
   * transaction, so no grant outlives the promotion even if a later step
   * fails. Returns the revoked capabilities for the audit.
   */
  async update(
    userId: string,
    data: { orgRole?: OrgRole; isActive?: boolean; actorId: string; revokeGrants?: boolean },
  ) {
    return prisma.$transaction(async (tx) => {
      let revoked: string[] = [];
      if (data.revokeGrants) {
        const live = await tx.userCapabilityGrant.findMany({
          where: { userId, deletedAt: null },
          select: { capability: true },
        });
        revoked = live.map((g) => g.capability);
        if (revoked.length > 0) {
          await tx.userCapabilityGrant.updateMany({
            where: { userId, deletedAt: null },
            data: { deletedAt: new Date(), updatedBy: data.actorId },
          });
        }
      }
      const user = await tx.user.update({
        where: { id: userId },
        data: {
          ...(data.orgRole !== undefined ? { orgRole: data.orgRole } : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
          updatedBy: data.actorId,
        },
        select: userSelect,
      });
      return { user, revoked };
    });
  },

  // ── Capability grants (ADR-0083) ─────────────────────────────────────────

  /**
   * Idempotent: true when a row was written. The partial unique index
   * (one live grant per person and capability) settles a double click.
   */
  async grant(input: { organizationId: string; userId: string; capability: string; actorId: string }) {
    const live = await prisma.userCapabilityGrant.findFirst({
      where: { userId: input.userId, capability: input.capability, deletedAt: null },
      select: { id: true },
    });
    if (live) return false;
    try {
      await prisma.userCapabilityGrant.create({
        data: {
          organizationId: input.organizationId,
          userId: input.userId,
          capability: input.capability,
          createdBy: input.actorId,
          updatedBy: input.actorId,
        },
      });
      return true;
    } catch (error) {
      if (error instanceof Error && "code" in error && (error as { code?: string }).code === "P2002") return false;
      throw error;
    }
  },

  /** Soft delete; true when a live grant was revoked. */
  async revoke(input: { userId: string; capability: string; actorId: string }) {
    const { count } = await prisma.userCapabilityGrant.updateMany({
      where: { userId: input.userId, capability: input.capability, deletedAt: null },
      data: { deletedAt: new Date(), updatedBy: input.actorId },
    });
    return count > 0;
  },

  // Count of OTHER active admins (excluding the target) — the last-admin guard
  // (BR-5). If this is 0, the target is the last active admin.
  countOtherActiveAdmins(organizationId: string, excludeUserId: string) {
    return prisma.user.count({
      where: {
        organizationId,
        orgRole: "ADMIN",
        isActive: true,
        deletedAt: null,
        id: { not: excludeUserId },
      },
    });
  },
};
