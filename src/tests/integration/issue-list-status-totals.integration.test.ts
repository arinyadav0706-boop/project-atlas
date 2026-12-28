import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// A number and the list it opens agree (04_issues BR-10): Delivery's rollup
// and the Reports status card open `?status=` / `?openOnly=true` lists, and
// the header, each group's total and the pager must count the rows the filter
// returns — while the status chips keep counting every category.

beforeEach(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
});
afterAll(() => prisma.$disconnect());

async function seed() {
  const org = await prisma.organization.create({ data: { name: "Totals", domain: "totals.example.com" } });
  const lead = await prisma.user.create({
    data: { organizationId: org.id, email: "lead@totals.example.com", name: "Lead" },
  });
  const project = await createProjectWithStatuses({ data: { organizationId: org.id, key: "TOT", name: "Totals" } });
  await prisma.projectMember.create({ data: { projectId: project.id, userId: lead.id, role: "LEAD" } });
  const categories = ["TODO", "IN_PROGRESS", "DONE"] as const;
  for (const [i, status] of categories.entries()) {
    await prisma.issue.create({
      data: {
        title: status,
        type: "TASK",
        status,
        statusId: await statusFor(project.id, status),
        projectId: project.id,
        key: `TOT-${i + 1}`,
        reporterId: lead.id,
        rank: `r${i}`,
      },
    });
  }
  const actor: Actor = { userId: lead.id, orgRole: "MEMBER", organizationId: org.id };
  return { project, actor };
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

describe("status and openOnly totals on the project Issues page", () => {
  it("?status=TODO grouped by status: one group with rows, the header is 1", async () => {
    const s = await seed();
    const page = await IssueService.listGrouped(s.actor, s.project.id, { filter: { status: "TODO" } });

    expect(sum(page.groups.map((g) => g.total))).toBe(1);
    expect(page.groups.filter((g) => g.total > 0).map((g) => g.items.map((i) => i.title))).toEqual([["TODO"]]);
    // No ghost group: what the filter excludes has no total and no rows.
    for (const g of page.groups.filter((g) => g.total === 0)) expect(g.items).toEqual([]);
    expect(page.counts).toMatchObject({ ALL: 3, TODO: 1, IN_PROGRESS: 1, DONE: 1 });
  });

  it("?openOnly=true grouped by status: Done drops out of the header", async () => {
    const s = await seed();
    const page = await IssueService.listGrouped(s.actor, s.project.id, { filter: { openOnly: true } });

    expect(sum(page.groups.map((g) => g.total))).toBe(2);
    expect(page.groups.flatMap((g) => g.items.map((i) => i.title)).sort()).toEqual(["IN_PROGRESS", "TODO"]);
  });

  it("group=none: the flat list's total is its rows', so the pager offers no extra page", async () => {
    const s = await seed();
    for (const [filter, titles] of [
      [{ openOnly: true }, ["IN_PROGRESS", "TODO"]],
      [{ status: "DONE" as const }, ["DONE"]],
    ] as const) {
      const page = await IssueService.list(s.actor, s.project.id, { filter, take: 1 });
      const total = sum(Object.values(page.statusCounts));
      expect(total).toBe(titles.length);
      expect(page.nextCursor !== null).toBe(titles.length > 1);
      const rest = page.nextCursor
        ? await IssueService.list(s.actor, s.project.id, { filter, take: 1, cursor: page.nextCursor })
        : null;
      expect([...page.items, ...(rest?.items ?? [])].map((i) => i.title).sort()).toEqual([...titles]);
      expect(rest?.nextCursor ?? null).toBeNull();
    }
  });

  it("a group's next page reports the same filtered total (Show more)", async () => {
    const s = await seed();
    const done = await statusFor(s.project.id, "DONE");
    const page = await IssueService.list(s.actor, s.project.id, { filter: { openOnly: true }, statusId: done });
    expect(page.items).toEqual([]);
    expect(page.statusCounts[done] ?? 0).toBe(0);
  });
});
