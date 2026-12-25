import { prisma } from "@/shared/lib/db";
import { insensitiveEquals } from "@/shared/lib/insensitive-equals";

// Clients (ADR-0059 §3.1, ADR-0084 §3). Prisma only here.

const clientSelect = {
  id: true,
  organizationId: true,
  name: true,
  currency: true,
  defaultBillable: true,
  archivedAt: true,
} as const;

const liveProject = { deletedAt: null } as const;

export const ClientRepository = {
  async hasActive(organizationId: string): Promise<boolean> {
    const one = await prisma.client.findFirst({
      where: { organizationId, deletedAt: null, archivedAt: null },
      select: { id: true },
    });
    return one !== null;
  },

  picker(organizationId: string, q: string, take: number) {
    return prisma.client.findMany({
      where: {
        organizationId,
        deletedAt: null,
        archivedAt: null,
        ...(q ? { name: { contains: q, mode: "insensitive" as const } } : {}),
      },
      select: { id: true, name: true, defaultBillable: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take,
    });
  },

  // Keyset on (name, id) (05_Performance §Engineering standards 1).
  list(input: {
    organizationId: string;
    archived: boolean;
    q: string;
    after?: { name: string; id: string };
    take: number;
  }) {
    const where = {
      organizationId: input.organizationId,
      deletedAt: null,
      archivedAt: input.archived ? { not: null } : null,
      ...(input.q ? { name: { contains: input.q, mode: "insensitive" as const } } : {}),
    };
    return Promise.all([
      prisma.client.findMany({
        where: {
          ...where,
          ...(input.after
            ? {
                OR: [
                  { name: { gt: input.after.name } },
                  { name: input.after.name, id: { gt: input.after.id } },
                ],
              }
            : {}),
        },
        select: {
          ...clientSelect,
          _count: { select: { projects: { where: liveProject } } },
          projects: {
            where: liveProject,
            select: { id: true, key: true, name: true },
            orderBy: { name: "asc" },
            take: 3,
          },
        },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: input.take + 1,
      }),
      prisma.client.count({ where }),
    ]);
  },

  async summary(organizationId: string) {
    const [active, archived] = await Promise.all([
      prisma.client.count({ where: { organizationId, deletedAt: null, archivedAt: null } }),
      prisma.client.count({ where: { organizationId, deletedAt: null, archivedAt: { not: null } } }),
    ]);
    return { active, archived };
  },

  findById(organizationId: string, id: string) {
    return prisma.client.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: {
        ...clientSelect,
        _count: { select: { projects: { where: liveProject } } },
        projects: { where: liveProject, select: { id: true, key: true, name: true }, orderBy: { name: "asc" }, take: 3 },
      },
    });
  },

  findByName(organizationId: string, name: string) {
    return prisma.client.findFirst({
      where: { organizationId, deletedAt: null, name: insensitiveEquals(name) },
      select: clientSelect,
    });
  },

  create(input: { organizationId: string; name: string; currency: string; defaultBillable: boolean; actorId: string }) {
    return prisma.client.create({
      data: {
        organizationId: input.organizationId,
        name: input.name,
        currency: input.currency,
        defaultBillable: input.defaultBillable,
        createdBy: input.actorId,
        updatedBy: input.actorId,
      },
      select: { id: true },
    });
  },

  update(
    id: string,
    data: { name?: string; currency?: string; defaultBillable?: boolean; archivedAt?: Date | null },
    actorId: string,
  ) {
    return prisma.client.update({ where: { id }, data: { ...data, updatedBy: actorId }, select: { id: true } });
  },
};
