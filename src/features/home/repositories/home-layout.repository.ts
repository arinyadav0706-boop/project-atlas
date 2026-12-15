import { prisma } from "@/shared/lib/db";
import type { Prisma } from "@prisma/client";

// One Home layout per person (ADR-0068). Reset is a soft delete; saving again
// revives the same row.
export const HomeLayoutRepository = {
  async find(userId: string): Promise<Prisma.JsonValue | null> {
    const row = await prisma.homeLayout.findUnique({
      where: { userId },
      select: { layout: true, deletedAt: true },
    });
    return row && row.deletedAt === null ? row.layout : null;
  },

  save(userId: string, layout: Prisma.InputJsonValue) {
    return prisma.homeLayout.upsert({
      where: { userId },
      create: { userId, layout, createdBy: userId, updatedBy: userId },
      update: { layout, deletedAt: null, updatedBy: userId },
    });
  },

  reset(userId: string) {
    return prisma.homeLayout.updateMany({
      where: { userId, deletedAt: null },
      data: { deletedAt: new Date(), updatedBy: userId },
    });
  },
};
