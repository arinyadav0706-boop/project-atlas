import { prisma } from "@/shared/lib/db";

// The reads behind the people-visibility rule (ADR-0096). They read the team
// tables the teams feature writes, the same way Workload's repository does:
// the rule needs the hierarchy, not the teams feature's services, and going
// through TeamService would make TeamService (My team) and this rule depend on
// each other.
export const PeopleVisibilityRepository = {
  /** Every live team in the org: a bounded set (ADR-0032), walked in memory. */
  hierarchyRows(organizationId: string) {
    return prisma.team.findMany({
      where: { organizationId, deletedAt: null },
      select: { id: true, name: true, parentTeamId: true, managerId: true },
    });
  },

  memberIdsOfTeams(teamIds: string[]) {
    return prisma.teamMembership.findMany({
      where: { teamId: { in: teamIds } },
      select: { userId: true },
    });
  },

  userInOrg(userId: string, organizationId: string) {
    return prisma.user.findFirst({
      where: { id: userId, organizationId, deletedAt: null },
      select: { id: true },
    });
  },
};
