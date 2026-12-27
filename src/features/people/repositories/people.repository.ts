import { prisma } from "@/shared/lib/db";

// Prisma is imported ONLY in *.repository.ts files (Feature Architecture §2).

export interface PeopleSearch {
  organizationId: string;
  q?: string;
  cursor?: string;
  take: number;
  projectId?: string;
}

export const PeopleRepository = {
  // Keyset on (name, id): `id` breaks ties between people with the same name,
  // so a page boundary never skips or repeats anyone (ADR-0101 §1).
  search({ organizationId, q, cursor, take, projectId }: PeopleSearch) {
    return prisma.user.findMany({
      where: {
        organizationId,
        isActive: true,
        deletedAt: null,
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { email: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        avatarUrl: true,
        teamMemberships: {
          where: { team: { deletedAt: null } },
          select: { team: { select: { id: true, name: true } } },
          take: 1,
        },
        projectMemberships: projectId
          ? { where: { projectId, deletedAt: null }, select: { role: true }, take: 1 }
          : false,
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take,
    });
  },

  // The cursor must be one of this org's people; a foreign id would otherwise
  // position the page by another tenant's row.
  async cursorInOrg(cursor: string, organizationId: string): Promise<boolean> {
    const row = await prisma.user.findFirst({
      where: { id: cursor, organizationId },
      select: { id: true },
    });
    return row !== null;
  },
};
