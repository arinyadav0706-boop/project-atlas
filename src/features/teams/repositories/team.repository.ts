import type { Prisma } from "@prisma/client";
import { prisma } from "@/shared/lib/db";
import { insensitiveContains } from "@/shared/lib/insensitive-equals";
import { TEAM_CHILD_NAMES } from "@/features/teams/types/team.types";

// Prisma is imported ONLY in *.repository.ts files (Feature Architecture §4).
// RBAC, hierarchy/cycle checks, and audit live in the service.

const memberUserSelect = {
  select: { id: true, name: true, email: true, avatarUrl: true },
} as const;

// What a row of the admin list shows (20_teams BR-12).
const listRowSelect = {
  id: true,
  name: true,
  parentTeamId: true,
  manager: { select: { id: true, name: true, avatarUrl: true } },
  parentTeam: { select: { name: true } },
  _count: { select: { memberships: true } },
} as const;

// A search of the list: the team's name or its manager's, `%` and `_`
// literal (SEC-7).
function searchWhere(organizationId: string, q: string): Prisma.TeamWhereInput {
  return {
    organizationId,
    deletedAt: null,
    OR: [{ name: insensitiveContains(q) }, { manager: { name: insensitiveContains(q) } }],
  };
}

export const TeamRepository = {
  // The page's teams with what their rows show; the tree itself is drawn
  // from `hierarchyRows` (BR-12).
  listRowsByIds(organizationId: string, ids: string[]) {
    return prisma.team.findMany({
      where: { id: { in: ids }, organizationId, deletedAt: null },
      select: listRowSelect,
    });
  },

  searchCount(organizationId: string, q: string) {
    return prisma.team.count({ where: searchWhere(organizationId, q) });
  },

  searchPage(organizationId: string, q: string, page: { skip: number; take: number }) {
    return prisma.team.findMany({
      where: searchWhere(organizationId, q),
      select: listRowSelect,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: page.skip,
      take: page.take,
    });
  },

  // The Parent team picker's page by name, without the excluded subtree
  // (BR-4); the caller asks for one more than it shows to learn of more.
  parentOptionPage(organizationId: string, page: { q?: string; excludeIds: string[]; take: number }) {
    return prisma.team.findMany({
      where: {
        organizationId,
        deletedAt: null,
        ...(page.excludeIds.length > 0 ? { id: { notIn: page.excludeIds } } : {}),
        ...(page.q ? { name: insensitiveContains(page.q) } : {}),
      },
      select: { id: true, name: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: page.take,
    });
  },

  // These ids, as far as they are live teams of the organization outside the
  // excluded subtree: the chosen parent, named past the picker's page.
  parentOptionsByIds(organizationId: string, ids: string[], excludeIds: string[]) {
    const allowed = ids.filter((id) => !excludeIds.includes(id));
    return prisma.team.findMany({
      where: { id: { in: allowed }, organizationId, deletedAt: null },
      select: { id: true, name: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
  },

  // Lightweight rows for hierarchy traversal (cycle checks + managed-user set).
  hierarchyRows(organizationId: string) {
    return prisma.team.findMany({
      where: { organizationId, deletedAt: null },
      select: { id: true, name: true, parentTeamId: true, managerId: true },
    });
  },

  findById(id: string) {
    return prisma.team.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, organizationId: true, name: true, managerId: true, parentTeamId: true },
    });
  },

  findDetail(id: string) {
    return prisma.team.findFirst({
      where: { id, deletedAt: null },
      select: {
        ...listRowSelect,
        managerId: true,
        // By name: the panel shows the first 10 (Stitch 24f).
        memberships: { select: { user: memberUserSelect }, orderBy: { user: { name: "asc" } } },
        // The delete sentence's sub-teams (BR-6).
        childTeams: {
          where: { deletedAt: null },
          select: { name: true },
          orderBy: [{ name: "asc" }, { id: "asc" }],
          take: TEAM_CHILD_NAMES,
        },
        _count: { select: { memberships: true, childTeams: { where: { deletedAt: null } } } },
      },
    });
  },

  create(input: {
    organizationId: string;
    name: string;
    managerId: string | null;
    parentTeamId: string | null;
    actorId: string;
  }) {
    return prisma.team.create({
      data: {
        organizationId: input.organizationId,
        name: input.name,
        managerId: input.managerId,
        parentTeamId: input.parentTeamId,
        createdBy: input.actorId,
      },
      select: { id: true },
    });
  },

  update(
    id: string,
    data: { name?: string; managerId?: string | null; parentTeamId?: string | null },
    actorId: string,
  ) {
    return prisma.team.update({
      where: { id },
      data: { ...data, updatedBy: actorId },
      select: { id: true },
    });
  },

  // Soft-delete the team, re-parent its children to its parent, and hard-delete
  // its membership links — in one transaction (BR-6).
  async deleteWithReparent(id: string, newParentId: string | null, actorId: string) {
    await prisma.$transaction([
      prisma.team.updateMany({
        where: { parentTeamId: id },
        data: { parentTeamId: newParentId, updatedBy: actorId },
      }),
      prisma.teamMembership.deleteMany({ where: { teamId: id } }),
      prisma.team.update({
        where: { id },
        data: { deletedAt: new Date(), updatedBy: actorId },
      }),
    ]);
  },

  // Add a user to a team; because a user has at most one team (unique userId),
  // this MOVES them if already teamed (upsert on userId).
  addMember(teamId: string, userId: string, actorId: string) {
    return prisma.teamMembership.upsert({
      where: { userId },
      create: { teamId, userId, createdBy: actorId },
      update: { teamId, createdBy: actorId },
      select: { id: true },
    });
  },

  removeMember(teamId: string, userId: string) {
    return prisma.teamMembership.deleteMany({ where: { teamId, userId } });
  },

  // Reports (managed users) with their team name, for the My Team view.
  // Active people only (20_teams BR-8): the membership stays, so reactivating
  // someone brings them back, but a deactivated account is not a report.
  reportsByUserIds(userIds: string[]) {
    return prisma.teamMembership.findMany({
      where: { userId: { in: userIds }, user: { isActive: true, deletedAt: null } },
      select: { user: memberUserSelect, team: { select: { name: true } } },
      orderBy: { user: { name: "asc" } },
    });
  },

  // The team each person is in now (a person has at most one).
  teamNamesByUserIds(userIds: string[]) {
    return prisma.teamMembership.findMany({
      where: { userId: { in: userIds } },
      select: { userId: true, team: { select: { name: true } } },
    });
  },

  // Cheap check for the nav: does this user manage any (live) team?
  async managesAnyTeam(userId: string, organizationId: string): Promise<boolean> {
    const count = await prisma.team.count({
      where: { organizationId, managerId: userId, deletedAt: null },
    });
    return count > 0;
  },

  // Confirm a user can be given a team (manager or member): in the org, and
  // neither deactivated nor deleted, as project membership requires (BR-6).
  activeUserInOrg(userId: string, organizationId: string) {
    return prisma.user.findFirst({
      where: { id: userId, organizationId, isActive: true, deletedAt: null },
      select: { id: true },
    });
  },
};
