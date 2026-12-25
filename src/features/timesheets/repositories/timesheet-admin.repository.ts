import type { Prisma } from "@prisma/client";
import { prisma } from "@/shared/lib/db";
import { insensitiveEquals } from "@/shared/lib/insensitive-equals";

// Admin → Timesheets: activities, categories and the policy rows (ADR-0084).
// Prisma only here.

const activityAdminSelect = {
  id: true,
  categoryId: true,
  name: true,
  description: true,
  billable: true,
  notesRequired: true,
  requiresProject: true,
  requiresClient: true,
  visibleToAllTeams: true,
  position: true,
  archivedAt: true,
  teams: { select: { teamId: true } },
} as const;

export type AdminActivityRecord = Prisma.ActivityGetPayload<{ select: typeof activityAdminSelect }>;

export interface ActivityData {
  name?: string;
  categoryId?: string;
  description?: string | null;
  billable?: boolean | null;
  notesRequired?: boolean;
  requiresProject?: boolean;
  requiresClient?: boolean;
  visibleToAllTeams?: boolean;
  archivedAt?: Date | null;
  position?: number;
}

const policyRowSelect = {
  id: true,
  effectiveFrom: true,
  timezone: true,
  weekStartDay: true,
  dueWeekday: true,
  dueTime: true,
  reminderHoursBeforeDue: true,
  autoLockOnApproval: true,
  lockAfterDays: true,
  overtimeDailyMinutes: true,
  notesRequired: true,
  employeesMayOverrideBillable: true,
  defaultBillable: true,
  approverRelations: true,
  approvalMode: true,
  createdAt: true,
  createdBy: true,
  updatedAt: true,
  updatedBy: true,
  deletedAt: true,
} as const;

export type PolicyRow = Prisma.TimesheetPolicyGetPayload<{ select: typeof policyRowSelect }>;

export type PolicyWrite = Omit<
  Prisma.TimesheetPolicyUncheckedCreateInput,
  "id" | "organizationId" | "effectiveFrom" | "createdAt" | "createdBy" | "updatedAt" | "updatedBy" | "deletedAt" | "timesheets"
>;

export const TimesheetAdminRepository = {
  // ── Activities and categories ─────────────────────────────────────────────

  // Bounded by the caps (50 categories, 500 activities, 39 BR-3/BR-5).
  catalogue(organizationId: string) {
    return prisma.activityCategory.findMany({
      where: { organizationId, deletedAt: null },
      select: {
        id: true,
        name: true,
        position: true,
        archivedAt: true,
        activities: {
          where: { deletedAt: null },
          select: activityAdminSelect,
          orderBy: [{ position: "asc" }, { name: "asc" }, { id: "asc" }],
        },
      },
      orderBy: [{ position: "asc" }, { name: "asc" }, { id: "asc" }],
    });
  },

  // One grouped query on work_logs (organizationId, workDate) (39 BR-10).
  usageSince(organizationId: string, since: Date) {
    return prisma.workLog.groupBy({
      by: ["activityId"],
      where: { organizationId, deletedAt: null, workDate: { gte: since }, activityId: { not: null } },
      _sum: { minutes: true },
    });
  },

  pinnedCounts(activityIds: string[]) {
    if (activityIds.length === 0) return Promise.resolve([]);
    return prisma.pinnedTimesheetRow.groupBy({
      by: ["activityId"],
      where: { deletedAt: null, activityId: { in: activityIds } },
      _count: { _all: true },
    });
  },

  orgTeams(organizationId: string) {
    return prisma.team.findMany({
      where: { organizationId, deletedAt: null },
      select: { id: true, name: true, parentTeamId: true },
      orderBy: { name: "asc" },
      take: 500,
    });
  },

  countActivities(organizationId: string) {
    return prisma.activity.count({ where: { organizationId, deletedAt: null } });
  },

  countCategories(organizationId: string) {
    return prisma.activityCategory.count({ where: { organizationId, deletedAt: null } });
  },

  findActivity(organizationId: string, id: string) {
    return prisma.activity.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: { ...activityAdminSelect, category: { select: { name: true } } },
    });
  },

  findActivityByName(categoryId: string, name: string) {
    return prisma.activity.findFirst({
      where: { categoryId, deletedAt: null, name: insensitiveEquals(name) },
      select: { id: true, name: true, archivedAt: true },
    });
  },

  findCategory(organizationId: string, id: string) {
    return prisma.activityCategory.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: {
        id: true,
        name: true,
        position: true,
        archivedAt: true,
        _count: { select: { activities: { where: { deletedAt: null, archivedAt: null } } } },
      },
    });
  },

  findCategoryByName(organizationId: string, name: string) {
    return prisma.activityCategory.findFirst({
      where: { organizationId, deletedAt: null, name: insensitiveEquals(name) },
      select: { id: true, name: true, archivedAt: true },
    });
  },

  async lastPosition(where: { categoryId: string } | { organizationId: string; category: true }): Promise<number> {
    if ("categoryId" in where) {
      const r = await prisma.activity.aggregate({ where: { categoryId: where.categoryId, deletedAt: null }, _max: { position: true } });
      return r._max.position ?? -1;
    }
    const r = await prisma.activityCategory.aggregate({
      where: { organizationId: where.organizationId, deletedAt: null },
      _max: { position: true },
    });
    return r._max.position ?? -1;
  },

  teamsInOrg(organizationId: string, ids: string[]) {
    return prisma.team.findMany({
      where: { organizationId, deletedAt: null, id: { in: ids } },
      select: { id: true },
    });
  },

  createActivity(input: ActivityData & { organizationId: string; categoryId: string; name: string; teamIds: string[]; actorId: string }) {
    const { teamIds, actorId, ...data } = input;
    return prisma.activity.create({
      data: {
        ...data,
        createdBy: actorId,
        updatedBy: actorId,
        teams: { create: teamIds.map((teamId) => ({ teamId, createdBy: actorId })) },
      },
      select: { id: true },
    });
  },

  // Team links are a pure link table (hard delete, DB design §2.22); they are
  // replaced with the activity in one transaction.
  updateActivity(id: string, data: ActivityData, teamIds: string[] | undefined, actorId: string) {
    return prisma.$transaction(async (tx) => {
      if (teamIds !== undefined) {
        await tx.activityTeam.deleteMany({ where: { activityId: id } });
        if (teamIds.length) {
          await tx.activityTeam.createMany({ data: teamIds.map((teamId) => ({ activityId: id, teamId, createdBy: actorId })) });
        }
      }
      return tx.activity.update({ where: { id }, data: { ...data, updatedBy: actorId }, select: { id: true } });
    });
  },

  siblings(categoryId: string) {
    return prisma.activity.findMany({
      where: { categoryId, deletedAt: null },
      select: { id: true },
      orderBy: [{ position: "asc" }, { name: "asc" }, { id: "asc" }],
      take: 500,
    });
  },

  categoriesInOrder(organizationId: string) {
    return prisma.activityCategory.findMany({
      where: { organizationId, deletedAt: null },
      select: { id: true },
      orderBy: [{ position: "asc" }, { name: "asc" }, { id: "asc" }],
      take: 50,
    });
  },

  // Rewrites positions 0..n in the given order (bounded by the caps).
  renumber(kind: "activity" | "category", ids: string[], actorId: string) {
    return prisma.$transaction(
      ids.map((id, position) =>
        kind === "activity"
          ? prisma.activity.update({ where: { id }, data: { position, updatedBy: actorId }, select: { id: true } })
          : prisma.activityCategory.update({ where: { id }, data: { position, updatedBy: actorId }, select: { id: true } }),
      ),
    );
  },

  createCategory(input: { organizationId: string; name: string; position: number; actorId: string }) {
    return prisma.activityCategory.create({
      data: {
        organizationId: input.organizationId,
        name: input.name,
        position: input.position,
        createdBy: input.actorId,
        updatedBy: input.actorId,
      },
      select: { id: true },
    });
  },

  updateCategory(id: string, data: { name?: string; archivedAt?: Date | null }, actorId: string) {
    return prisma.activityCategory.update({ where: { id }, data: { ...data, updatedBy: actorId }, select: { id: true } });
  },

  // ── Policy ────────────────────────────────────────────────────────────────

  livePolicies(organizationId: string) {
    return prisma.timesheetPolicy.findMany({
      where: { organizationId, deletedAt: null },
      select: policyRowSelect,
      orderBy: { effectiveFrom: "asc" },
      take: 500,
    });
  },

  // Keyset on (effectiveFrom desc, id desc); cancelled rows included (BR-25).
  history(organizationId: string, after: { effectiveFrom: Date; id: string } | undefined, take: number) {
    const where = { organizationId };
    return Promise.all([
      prisma.timesheetPolicy.findMany({
        where: {
          ...where,
          ...(after
            ? {
                OR: [
                  { effectiveFrom: { lt: after.effectiveFrom } },
                  { effectiveFrom: after.effectiveFrom, id: { lt: after.id } },
                ],
              }
            : {}),
        },
        select: policyRowSelect,
        orderBy: [{ effectiveFrom: "desc" }, { id: "desc" }],
        take: take + 1,
      }),
      prisma.timesheetPolicy.count({ where }),
    ]);
  },

  // The live row just before `effectiveFrom`, for a history row's diff.
  previousLive(organizationId: string, effectiveFrom: Date) {
    return prisma.timesheetPolicy.findFirst({
      where: { organizationId, deletedAt: null, effectiveFrom: { lt: effectiveFrom } },
      select: policyRowSelect,
      orderBy: { effectiveFrom: "desc" },
    });
  },

  createPolicy(input: { organizationId: string; effectiveFrom: Date; values: PolicyWrite; actorId: string }) {
    return prisma.timesheetPolicy.create({
      data: {
        ...input.values,
        organizationId: input.organizationId,
        effectiveFrom: input.effectiveFrom,
        createdBy: input.actorId,
        updatedBy: input.actorId,
      },
      select: policyRowSelect,
    });
  },

  replacePolicy(id: string, values: PolicyWrite, actorId: string) {
    return prisma.timesheetPolicy.update({ where: { id }, data: { ...values, updatedBy: actorId }, select: policyRowSelect });
  },

  cancelPolicy(id: string, actorId: string) {
    return prisma.timesheetPolicy.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: actorId },
      select: policyRowSelect,
    });
  },

  // A week the scheduled row governs that has been submitted, approved or
  // locked; replacing or cancelling the row is then refused (BR-24).
  committedWeeksOn(policyId: string) {
    return prisma.timesheet.count({
      where: { policyId, deletedAt: null, OR: [{ status: { not: "DRAFT" } }, { lockedAt: { not: null } }] },
    });
  },

  // DRAFT weeks opened early (no hours can exist on future days, 37 BR-6).
  draftWeeksFrom(organizationId: string, from: Date) {
    return prisma.timesheet.findMany({
      where: { organizationId, deletedAt: null, status: "DRAFT", lockedAt: null, periodStart: { gte: from } },
      select: { id: true, userId: true, periodStart: true, policyId: true },
      take: 5000,
    });
  },

  rebindWeek(id: string, data: { policyId: string; periodStart: Date; periodEnd: Date }) {
    return prisma.timesheet.update({ where: { id }, data, select: { id: true } });
  },

  async approverCounts(organizationId: string) {
    const [activePeople, withFunctionalManager, projects, projectsWithLead] = await Promise.all([
      prisma.user.count({ where: { organizationId, deletedAt: null, isActive: true } }),
      prisma.user.count({ where: { organizationId, deletedAt: null, isActive: true, functionalManagerId: { not: null } } }),
      prisma.project.count({ where: { organizationId, deletedAt: null, status: "ACTIVE" } }),
      prisma.project.count({
        where: {
          organizationId,
          deletedAt: null,
          status: "ACTIVE",
          members: { some: { role: "LEAD", deletedAt: null } },
        },
      }),
    ]);
    return { activePeople, withFunctionalManager, projects, projectsWithLead };
  },

  userNames(ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  },
};
