import { prisma } from "@/shared/lib/db";
import { insensitiveContains } from "@/shared/lib/insensitive-equals";

// Prisma is imported ONLY in *.repository.ts files (Feature Architecture §2).

export interface PeopleSearch {
  organizationId: string;
  q?: string;
  /** The last row of the previous page, as `cursorRow` found it. */
  after?: { id: string; name: string };
  take: number;
  projectId?: string;
}

export const PeopleRepository = {
  // Keyset on (name, id): `id` breaks ties between people with the same name,
  // so a page boundary never skips or repeats anyone (ADR-0101 §1). Spelled
  // out rather than Prisma's `cursor`, which positions by finding the cursor
  // row in the filtered list: once that person is deactivated it isn't there,
  // and the next page silently drops someone.
  search({ organizationId, q, after, take, projectId }: PeopleSearch) {
    return prisma.user.findMany({
      where: {
        organizationId,
        isActive: true,
        deletedAt: null,
        ...(after
          ? {
              AND: [
                {
                  OR: [
                    { name: { gt: after.name } },
                    { name: after.name, id: { gt: after.id } },
                  ],
                },
              ],
            }
          : {}),
        ...(q
          ? {
              OR: [
                { name: insensitiveContains(q) },
                { email: insensitiveContains(q) },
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
      take,
    });
  },

  // Where a page starts. The cursor must be one of this org's people; a foreign
  // id would otherwise position the page by another tenant's row. Active or
  // not: someone deactivated since the last page still marks the place.
  cursorRow(cursor: string, organizationId: string): Promise<{ id: string; name: string } | null> {
    return prisma.user.findFirst({
      where: { id: cursor, organizationId },
      select: { id: true, name: true },
    });
  },
};
