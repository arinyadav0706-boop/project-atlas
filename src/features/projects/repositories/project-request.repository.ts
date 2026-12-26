import { prisma } from "@/shared/lib/db";
import type { Prisma, ProjectRequestStatus } from "@prisma/client";

// Prisma is imported ONLY in *.repository.ts files (Feature Architecture §2).
// Project requests (ADR-0090). Every read takes the organization (F-1).

const REQUEST_INCLUDE = {
  requester: { select: { id: true, name: true, email: true, avatarUrl: true, isActive: true } },
  decidedBy: { select: { id: true, name: true } },
  project: { select: { id: true, key: true, name: true, deletedAt: true } },
} as const satisfies Prisma.ProjectRequestInclude;

export type ProjectRequestRecord = Prisma.ProjectRequestGetPayload<{
  include: typeof REQUEST_INCLUDE;
}>;

type Where = Prisma.ProjectRequestWhereInput;

export const ProjectRequestRepository = {
  findInOrg(organizationId: string, id: string): Promise<ProjectRequestRecord | null> {
    return prisma.projectRequest.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: REQUEST_INCLUDE,
    });
  },

  /**
   * Insert, unless the person already has `maxPending` waiting (BR-16): null
   * then. The count and the insert share a transaction under a per-person
   * advisory lock, so parallel requests can't all count below the cap.
   */
  createWithinCap(
    input: {
      organizationId: string;
      requesterId: string;
      name: string;
      key: string | null;
      reason: string;
    },
    maxPending: number,
  ): Promise<ProjectRequestRecord | null> {
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`project-request:${input.requesterId}`}))`;
      const pending = await tx.projectRequest.count({
        where: {
          organizationId: input.organizationId,
          requesterId: input.requesterId,
          status: "PENDING",
          deletedAt: null,
        },
      });
      if (pending >= maxPending) return null;
      return tx.projectRequest.create({
        data: { ...input, createdBy: input.requesterId, updatedBy: input.requesterId },
        include: REQUEST_INCLUDE,
      });
    });
  },

  /** The Projects page strip (BR-22): one indexed read, no counts. */
  listPendingBy(organizationId: string, requesterId: string, take: number): Promise<ProjectRequestRecord[]> {
    return prisma.projectRequest.findMany({
      where: { organizationId, requesterId, status: "PENDING", deletedAt: null },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take,
      include: REQUEST_INCLUDE,
    });
  },

  countPending(organizationId: string): Promise<number> {
    return prisma.projectRequest.count({
      where: { organizationId, status: "PENDING", deletedAt: null },
    });
  },

  /** One page, newest first, and the per-status counts of the same view. */
  async page(input: {
    organizationId: string;
    requesterId?: string;
    status?: ProjectRequestStatus;
    skip: number;
    take: number;
  }) {
    const view: Where = {
      organizationId: input.organizationId,
      deletedAt: null,
      ...(input.requesterId ? { requesterId: input.requesterId } : {}),
    };
    const where: Where = { ...view, ...(input.status ? { status: input.status } : {}) };
    const [rows, total, grouped] = await Promise.all([
      prisma.projectRequest.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: input.skip,
        take: input.take,
        include: REQUEST_INCLUDE,
      }),
      prisma.projectRequest.count({ where }),
      prisma.projectRequest.groupBy({ by: ["status"], where: view, _count: { _all: true } }),
    ]);
    return {
      rows,
      total,
      counts: grouped.map((g) => ({ status: g.status, count: g._count._all })),
    };
  },

  /**
   * PENDING → DECLINED or CANCELLED, only if still pending. Returns whether
   * this call made the change, so a second decision can be refused.
   */
  async decide(input: {
    organizationId: string;
    id: string;
    status: "DECLINED" | "CANCELLED";
    actorId: string;
    declineReason?: string | null;
  }): Promise<boolean> {
    const result = await prisma.projectRequest.updateMany({
      where: { id: input.id, organizationId: input.organizationId, status: "PENDING", deletedAt: null },
      data: {
        status: input.status,
        decidedById: input.status === "DECLINED" ? input.actorId : null,
        decidedAt: new Date(),
        declineReason: input.declineReason ?? null,
        updatedBy: input.actorId,
      },
    });
    return result.count === 1;
  },

  /**
   * PENDING → APPROVED inside the project-creating transaction (BR-19). The
   * condition on PENDING is the race guard: the second of two approvals
   * changes nothing and its caller rolls the project back.
   */
  async markApproved(
    tx: Prisma.TransactionClient,
    input: { id: string; organizationId: string; projectId: string; actorId: string },
  ): Promise<boolean> {
    const result = await tx.projectRequest.updateMany({
      where: { id: input.id, organizationId: input.organizationId, status: "PENDING", deletedAt: null },
      data: {
        status: "APPROVED",
        decidedById: input.actorId,
        decidedAt: new Date(),
        projectId: input.projectId,
        updatedBy: input.actorId,
      },
    });
    return result.count === 1;
  },

  /** Active admins and active members holding a live CREATE_PROJECTS grant (BR-17). */
  async reviewerIds(organizationId: string): Promise<string[]> {
    const users = await prisma.user.findMany({
      where: {
        organizationId,
        isActive: true,
        deletedAt: null,
        OR: [
          { orgRole: "ADMIN" },
          { capabilityGrants: { some: { capability: "CREATE_PROJECTS", deletedAt: null } } },
        ],
      },
      select: { id: true },
    });
    return users.map((u) => u.id);
  },

  async userName(userId: string): Promise<string | null> {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    return user?.name ?? null;
  },
};
