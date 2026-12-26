import { prisma } from "@/shared/lib/db";
import type { ProjectCreationPolicy } from "@prisma/client";

// Prisma is imported ONLY in *.repository.ts files (Feature Architecture §2).
export const OrganizationRepository = {
  findById(id: string) {
    return prisma.organization.findUnique({ where: { id } });
  },

  async findProjectCreationPolicy(id: string): Promise<ProjectCreationPolicy | null> {
    const row = await prisma.organization.findUnique({
      where: { id },
      select: { projectCreationPolicy: true },
    });
    return row?.projectCreationPolicy ?? null;
  },

  update(
    id: string,
    data: {
      name: string;
      domain?: string;
      workingMinutesPerDay?: number;
      workingDaysPerWeek?: number;
      projectCreationPolicy?: ProjectCreationPolicy;
      updatedBy: string;
    },
  ) {
    return prisma.organization.update({
      where: { id },
      data: {
        name: data.name,
        domain: data.domain,
        ...(data.workingMinutesPerDay !== undefined
          ? { workingMinutesPerDay: data.workingMinutesPerDay }
          : {}),
        ...(data.workingDaysPerWeek !== undefined
          ? { workingDaysPerWeek: data.workingDaysPerWeek }
          : {}),
        ...(data.projectCreationPolicy !== undefined
          ? { projectCreationPolicy: data.projectCreationPolicy }
          : {}),
        updatedBy: data.updatedBy,
      },
    });
  },
};
