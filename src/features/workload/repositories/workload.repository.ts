import type { Prisma } from "@prisma/client";
import { prisma } from "@/shared/lib/db";

// Prisma is imported ONLY in *.repository.ts files (Feature Architecture §4).
// Scope/RBAC and all arithmetic live in the service + lib/capacity.

/** How the service narrows a read: one project (BR-17), active sprints (BR-18). */
export interface OpenWorkNarrowing {
  projectId?: string;
  activeSprintOnly?: boolean;
}

const ACTIVE_ACCOUNT = { isActive: true, deletedAt: null } as const;

// "Open" for workload (21_workload BR-2): not Done, not deleted, in a live
// project of this organization that is not archived — work left open in an
// archived project is nobody's load (decided 2026-12-27). Every workload read
// goes through here so the rule cannot differ between the summary, the
// drill-in and Home.
function openWhere(organizationId: string, narrowing: OpenWorkNarrowing = {}): Prisma.IssueWhereInput {
  return {
    status: { not: "DONE" },
    deletedAt: null,
    project: { organizationId, deletedAt: null, status: { not: "ARCHIVED" } },
    ...(narrowing.projectId ? { projectId: narrowing.projectId } : {}),
    ...(narrowing.activeSprintOnly ? { sprint: { status: "ACTIVE", deletedAt: null } } : {}),
  };
}

// Minimal columns — this is an aggregation input. The dates feed the
// scheduling chain (BR-13, ADR-0035); the sprint join is the fallback source
// when an issue carries no due date of its own, and its id lets a link carry
// the one sprint the work sits in (BR-18).
const AGGREGATION_SELECT = {
  id: true,
  assigneeId: true,
  estimateMinutes: true,
  storyPoints: true,
  dueDate: true,
  // Project balance (BR-16) regroups this same result set, so the project
  // travels with the issue rather than costing a second read.
  project: { select: { id: true, key: true, name: true } },
  sprint: { select: { id: true, startDate: true, endDate: true } },
} as const;

// A grid cell's list (BR-22) reads the grid's columns, so it places each issue
// exactly as the grid did, plus what a row shows.
const CELL_SELECT = {
  ...AGGREGATION_SELECT,
  key: true,
  title: true,
  status: true,
} as const;

// A Total-row figure's list (BR-23) spans people, so each row names whose.
const COLUMN_SELECT = {
  ...CELL_SELECT,
  assignee: { select: { id: true, name: true } },
} as const;

const PERSON_SELECT = { id: true, name: true, email: true, avatarUrl: true } as const;

// The two scopes' issue reads, shared by the grid and the Total-row list
// (BR-23) so the list can't count different work from the row it opens.
function usersWhere(userIds: string[], organizationId: string, narrowing: OpenWorkNarrowing): Prisma.IssueWhereInput {
  return { assigneeId: { in: userIds }, ...openWhere(organizationId, narrowing) };
}

// Deactivated assignees are out, as they are from a team (12_Metrics §2).
function assignedInProjectWhere(
  projectId: string,
  organizationId: string,
  activeSprintOnly: boolean,
): Prisma.IssueWhereInput {
  return {
    assigneeId: { not: null },
    assignee: ACTIVE_ACCOUNT,
    ...openWhere(organizationId, { projectId, activeSprintOnly }),
  };
}

export const WorkloadRepository = {
  // The org's working week — the basis of every capacity figure (ADR-0034).
  workingWeek(organizationId: string) {
    return prisma.organization.findUnique({
      where: { id: organizationId },
      select: { workingMinutesPerDay: true, workingDaysPerWeek: true },
    });
  },

  // Teams in the org with their direct-member counts, for the picker. Active
  // accounts only: a deactivated member is not on the page, so they must not
  // inflate the count or win the default (BR-12).
  teamsWithCounts(organizationId: string, teamIds?: string[]) {
    return prisma.team.findMany({
      where: {
        organizationId,
        deletedAt: null,
        ...(teamIds ? { id: { in: teamIds } } : {}),
      },
      select: {
        id: true,
        name: true,
        _count: { select: { memberships: { where: { user: ACTIVE_ACCOUNT } } } },
      },
      orderBy: { name: "asc" },
    });
  },

  findTeam(teamId: string) {
    return prisma.team.findFirst({
      where: { id: teamId, deletedAt: null },
      select: { id: true, organizationId: true, name: true },
    });
  },

  // Direct members of one team (BR-7), active accounts only.
  teamMembers(teamId: string) {
    return prisma.teamMembership.findMany({
      where: { teamId, user: ACTIVE_ACCOUNT },
      select: { user: { select: PERSON_SELECT } },
      orderBy: { user: { name: "asc" } },
    });
  },

  // Active projects in which this person holds an explicit LEAD membership —
  // the project-lead scopes (BR-17). The count is the people a lead's view
  // lists by membership: active LEAD/MEMBER accounts (viewers can't be
  // assigned work).
  ledProjects(userId: string, organizationId: string) {
    return prisma.project.findMany({
      where: {
        organizationId,
        deletedAt: null,
        status: "ACTIVE",
        members: { some: { userId, role: "LEAD", deletedAt: null } },
      },
      select: {
        id: true,
        key: true,
        name: true,
        _count: {
          select: {
            members: {
              where: { deletedAt: null, role: { in: ["LEAD", "MEMBER"] }, user: ACTIVE_ACCOUNT },
            },
          },
        },
      },
      orderBy: { name: "asc" },
    });
  },

  // Whether the Workload page has anything for a lead (sidebar, Home).
  leadsAnyProject(userId: string, organizationId: string) {
    return prisma.projectMember.findFirst({
      where: {
        userId,
        role: "LEAD",
        deletedAt: null,
        project: { organizationId, deletedAt: null, status: "ACTIVE" },
      },
      select: { id: true },
    });
  },

  // A lead's project people by membership (BR-17), active accounts only.
  projectMembers(projectId: string) {
    return prisma.projectMember.findMany({
      where: { projectId, deletedAt: null, role: { in: ["LEAD", "MEMBER"] }, user: ACTIVE_ACCOUNT },
      select: { user: { select: PERSON_SELECT } },
      orderBy: { user: { name: "asc" } },
    });
  },

  // People assigned work in a lead's project who are no longer its members —
  // their work must not vanish from the lead's view (BR-17).
  activeUsersByIds(userIds: string[], organizationId: string) {
    return prisma.user.findMany({
      where: { id: { in: userIds }, organizationId, ...ACTIVE_ACCOUNT },
      select: PERSON_SELECT,
      orderBy: { name: "asc" },
    });
  },

  // Whether a person belongs in a lead's project view: a live membership, or
  // open work assigned to them there (the drill-in's scope check, BR-17).
  async personInProject(userId: string, projectId: string, organizationId: string): Promise<boolean> {
    const [member, assigned] = await Promise.all([
      prisma.projectMember.findFirst({
        where: { userId, projectId, deletedAt: null },
        select: { id: true },
      }),
      prisma.issue.findFirst({
        where: { assigneeId: userId, ...openWhere(organizationId, { projectId }) },
        select: { id: true },
      }),
    ]);
    return member !== null || assigned !== null;
  },

  // Open issues (BR-2) assigned to these people, across every live project in
  // the organization (BR-3), optionally narrowed (BR-18).
  openIssuesForUsers(userIds: string[], organizationId: string, narrowing: OpenWorkNarrowing = {}) {
    return prisma.issue.findMany({
      where: usersWhere(userIds, organizationId, narrowing),
      select: AGGREGATION_SELECT,
    });
  },

  // A team's Total-row list (BR-23): the team grid's read, with the rows'
  // columns and each issue's assignee.
  openColumnIssuesForUsers(userIds: string[], organizationId: string, narrowing: OpenWorkNarrowing = {}) {
    return prisma.issue.findMany({
      where: usersWhere(userIds, organizationId, narrowing),
      select: COLUMN_SELECT,
    });
  },

  // One person's open issues for a grid cell (BR-22): the grid's own read for
  // that person — same `openWhere`, same narrowing — with the row's columns.
  openIssuesForCell(userId: string, organizationId: string, narrowing: OpenWorkNarrowing = {}) {
    return prisma.issue.findMany({
      where: { assigneeId: userId, ...openWhere(organizationId, narrowing) },
      select: CELL_SELECT,
    });
  },

  // Every assigned open issue in one project, for a lead's view (BR-17).
  openAssignedIssuesInProject(projectId: string, organizationId: string, activeSprintOnly = false) {
    return prisma.issue.findMany({
      where: assignedInProjectWhere(projectId, organizationId, activeSprintOnly),
      select: AGGREGATION_SELECT,
    });
  },

  // A lead's project's Total-row list (BR-23): the same read as its grid.
  openColumnIssuesInProject(projectId: string, organizationId: string, activeSprintOnly = false) {
    return prisma.issue.findMany({
      where: assignedInProjectWhere(projectId, organizationId, activeSprintOnly),
      select: COLUMN_SELECT,
    });
  },

  // Open issues nobody is assigned, in these projects, counted per sprint
  // (BR-19). Per sprint so the service can tell whether they sit in exactly
  // one — the only case a link can carry.
  unassignedBySprint(projectIds: string[], organizationId: string, activeSprintOnly = false) {
    return prisma.issue.groupBy({
      by: ["sprintId"],
      where: {
        assigneeId: null,
        projectId: { in: projectIds },
        ...openWhere(organizationId, { activeSprintOnly }),
      },
      _count: { _all: true },
    });
  },

  // Logged minutes per issue for the issues we just fetched.
  loggedByIssue(issueIds: string[]) {
    return prisma.workLog.groupBy({
      by: ["issueId"],
      where: { issueId: { in: issueIds }, deletedAt: null },
      _sum: { minutes: true },
    });
  },

  // Just enough of one person's open issues to total or rank their remaining
  // effort (Home's personal panel, the drill-in). Highest priority first, which
  // decides ties in that ranking.
  openEstimatesForUser(
    userId: string,
    organizationId: string,
    take: number,
    narrowing: OpenWorkNarrowing = {},
  ) {
    return prisma.issue.findMany({
      where: { assigneeId: userId, ...openWhere(organizationId, narrowing) },
      select: { id: true, estimateMinutes: true },
      orderBy: [{ priority: "desc" }, { createdAt: "asc" }, { id: "asc" }],
      take,
    });
  },

  // The person drill-in (BR-11): the chosen open issues with project context.
  // Still filtered by person and organization; the ids only narrow it.
  openIssuesForUserDetailed(userId: string, organizationId: string, issueIds: string[]) {
    return prisma.issue.findMany({
      where: { id: { in: issueIds }, assigneeId: userId, ...openWhere(organizationId) },
      select: {
        id: true,
        key: true,
        title: true,
        type: true,
        status: true,
        priority: true,
        dueDate: true,
        estimateMinutes: true,
        project: { select: { id: true, key: true, name: true } },
      },
    });
  },
};
