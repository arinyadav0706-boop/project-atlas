import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { CustomFieldService } from "@/features/custom-fields/services/custom-field.service";
import { ProjectService } from "@/features/projects/services/project.service";
import type { Actor } from "@/shared/types/actor";

// Integration — real Postgres. Admin → Custom fields' "Used in" count and its
// Unused tile (audit S-11/S-12): a deleted project no longer uses a field; an
// archived one still does, since its issues still carry the values.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

describe("a custom field's project count", () => {
  it("counts live and archived projects, not deleted ones", async () => {
    const org = await prisma.organization.create({ data: { name: "Org", domain: "usage.example.com" } });
    const admin = await prisma.user.create({
      data: { organizationId: org.id, email: "admin@usage.example.com", name: "Admin", orgRole: "ADMIN" },
    });
    const actor: Actor = { userId: admin.id, orgRole: "ADMIN", organizationId: org.id };

    const field = await CustomFieldService.create(actor, {
      name: "Customer",
      type: "TEXT",
      required: false,
      options: [],
    });
    const projects = await Promise.all(
      ["LV", "AR", "DL"].map((key) => ProjectService.create(actor, { key, name: `Project ${key}` })),
    );
    for (const p of projects) await CustomFieldService.setForProject(actor, p.id, { fieldIds: [field.id] });
    const [, archived, deleted] = projects;
    await prisma.project.update({ where: { id: archived!.id }, data: { status: "ARCHIVED" } });
    await prisma.project.update({ where: { id: deleted!.id }, data: { deletedAt: new Date() } });

    const [listed] = await CustomFieldService.list(actor);
    expect(listed!.projectCount).toBe(2);

    // Only a deleted project left: the field is unused, and no longer offered as a filter.
    await prisma.project.updateMany({ where: { id: { in: [projects[0]!.id, archived!.id] } }, data: { deletedAt: new Date() } });
    const [unused] = await CustomFieldService.list(actor);
    expect(unused!.projectCount).toBe(0);
    expect(await CustomFieldService.filterable(actor)).toEqual([]);
  });
});
