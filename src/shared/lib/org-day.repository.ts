import { prisma } from "@/shared/lib/db";

// The organization's clock is the timesheet policy's time zone (ADR-0095).
// Prisma is imported only in *.repository.ts files; this read is shared by
// every feature that asks "what day is it", so it lives beside org-day.ts.

export const OrgDayRepository = {
  // Every live policy, oldest first. An organization has a handful at most
  // (one per scheduled change), and the in-force choice depends on the clock,
  // so the choice is made in org-day.ts rather than in SQL.
  policyZones(organizationId: string): Promise<{ effectiveFrom: Date; timezone: string }[]> {
    return prisma.timesheetPolicy.findMany({
      where: { organizationId, deletedAt: null },
      select: { effectiveFrom: true, timezone: true },
      orderBy: { effectiveFrom: "asc" },
    });
  },
};
