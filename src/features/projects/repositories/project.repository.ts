import { prisma } from "@/shared/lib/db";
import { Prisma, type ProjectRole, type ProjectStatus } from "@prisma/client";
import { WorkflowRepository } from "@/features/workflow/repositories/workflow.repository";
import { ProjectRequestRepository } from "@/features/projects/repositories/project-request.repository";
import { insensitiveEquals } from "@/shared/lib/insensitive-equals";

/** Thrown inside the create transaction when the request is no longer PENDING. */
export class RequestAlreadyDecided extends Error {
  constructor() {
    super("The project request was already decided.");
    this.name = "RequestAlreadyDecided";
  }
}

// Prisma is imported ONLY in *.repository.ts files (Feature Architecture §2).
export const ProjectRepository = {
  // BR-1a (GL-14): letter case doesn't matter. Up to 3 rows, active first, so
  // the service can refuse twins rather than pick one. Scoped to the org: a
  // lead can only add people from their own organization (F-1).
  findUsersByEmail(organizationId: string, email: string) {
    return prisma.user.findMany({
      where: { organizationId, deletedAt: null, email: insensitiveEquals(email.trim()) },
      orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
      take: 3,
      select: { id: true, isActive: true },
    });
  },

  listActiveWithMembership(organizationId: string, userId: string) {
    return prisma.project.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: { createdAt: "asc" },
      include: {
        members: {
          where: { userId, deletedAt: null },
          select: { role: true },
        },
      },
    });
  },

  findById(id: string) {
    return prisma.project.findFirst({ where: { id, deletedAt: null } });
  },

  // Deleted projects too: their keys stay taken (03_projects.md BR-10).
  findByKey(organizationId: string, key: string) {
    return prisma.project.findUnique({
      where: { organizationId_key: { organizationId, key } },
    });
  },

  // Creator becomes LEAD atomically with project creation
  // (03_projects.md BR-1).
  createWithLead(input: {
    organizationId: string;
    key: string;
    name: string;
    description: string | null;
    creatorId: string;
    /** The LEAD, when it isn't the creator: an approved request's requester (BR-19). */
    leadId?: string;
    /** Approving this request is part of the same transaction (ADR-0090). */
    requestId?: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const project = await tx.project.create({
        data: {
          organizationId: input.organizationId,
          key: input.key,
          name: input.name,
          description: input.description,
          createdBy: input.creatorId,
        },
      });
      await tx.projectMember.create({
        data: {
          projectId: project.id,
          userId: input.leadId ?? input.creatorId,
          role: "LEAD",
          createdBy: input.creatorId,
        },
      });
      // In the SAME transaction (30_workflow BR-7): a project without statuses
      // cannot hold an issue, since `Issue.statusId` is required. Seeding it
      // afterwards would leave a window where creating an issue fails.
      await WorkflowRepository.seedDefaults(
        tx,
        project.id,
        input.organizationId,
        input.creatorId,
      );
      if (input.requestId) {
        const claimed = await ProjectRequestRepository.markApproved(tx, {
          id: input.requestId,
          organizationId: input.organizationId,
          projectId: project.id,
          actorId: input.creatorId,
        });
        // Someone else decided it first: throwing rolls the project back.
        if (!claimed) throw new RequestAlreadyDecided();
      }
      return project;
    });
  },

  update(
    id: string,
    data: {
      name?: string;
      description?: string | null;
      status?: ProjectStatus;
      clientId?: string | null;
      defaultBillable?: boolean | null;
    },
    actorId: string,
  ) {
    return prisma.project.update({
      where: { id },
      data: { ...data, updatedBy: actorId },
    });
  },

  softDelete(id: string, actorId: string) {
    return prisma.project.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: actorId },
    });
  },

  // `take` serves the header's face stack (PERF-17); the pickers read them all
  // until they move to the shared person picker (UX-29).
  listMembers(projectId: string, take?: number) {
    return prisma.projectMember.findMany({
      where: { projectId, deletedAt: null },
      include: {
        user: {
          select: { id: true, name: true, email: true, avatarUrl: true },
        },
      },
      orderBy: { createdAt: "asc" },
      take,
    });
  },

  countMembers(projectId: string) {
    return prisma.projectMember.count({ where: { projectId, deletedAt: null } });
  },

  /** The longest-standing lead, the one the header names (as `listMembers` order would). */
  findFirstLead(projectId: string) {
    return prisma.projectMember.findFirst({
      where: { projectId, deletedAt: null, role: "LEAD" },
      select: { user: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    });
  },

  findMember(projectId: string, userId: string) {
    return prisma.projectMember.findFirst({
      where: { projectId, userId, deletedAt: null },
    });
  },

  findMemberById(memberId: string) {
    return prisma.projectMember.findFirst({
      where: { id: memberId, deletedAt: null },
    });
  },

  // Includes soft-deleted rows: the (projectId, userId) unique constraint
  // spans them, so re-adding a removed member must restore the old row
  // rather than inserting a new one.
  findMemberIncludingRemoved(projectId: string, userId: string) {
    return prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
    });
  },

  // Null when the (projectId, userId) row already exists: two leads adding the
  // same person at once both pass the service's check, and the loser lands
  // here rather than on a 500.
  async addMember(projectId: string, userId: string, role: ProjectRole, actorId: string) {
    try {
      return await prisma.projectMember.create({
        data: { projectId, userId, role, createdBy: actorId },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return null;
      throw error;
    }
  },

  restoreMember(memberId: string, role: ProjectRole, actorId: string) {
    return prisma.projectMember.update({
      where: { id: memberId },
      data: { deletedAt: null, role, updatedBy: actorId },
    });
  },

  updateMemberRole(memberId: string, role: ProjectRole, actorId: string) {
    return prisma.projectMember.update({
      where: { id: memberId },
      data: { role, updatedBy: actorId },
    });
  },

  removeMember(memberId: string, actorId: string) {
    return prisma.projectMember.update({
      where: { id: memberId },
      data: { deletedAt: new Date(), updatedBy: actorId },
    });
  },

  countLeads(projectId: string) {
    return prisma.projectMember.count({
      where: { projectId, role: "LEAD", deletedAt: null },
    });
  },

  // Whether the user is LEAD of any live project in their org — the
  // "trusted curator" signal for managing org-wide labels (ADR-0018 BR-2).
  countLeadMemberships(userId: string, organizationId: string) {
    return prisma.projectMember.count({
      where: {
        userId,
        role: "LEAD",
        deletedAt: null,
        project: { organizationId, deletedAt: null },
      },
    });
  },
};
