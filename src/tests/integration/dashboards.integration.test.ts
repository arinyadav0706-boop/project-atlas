import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { DashboardService } from "@/features/dashboards/services/dashboard.service";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Tier 4 — a dashboard LIST card's order and row age against a REAL Postgres
// (ADR-0072). The column is new and nullable, and the order comes from the
// shared builder, so a mocked repository would prove nothing.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

async function seed() {
  const org = await prisma.organization.create({ data: { name: "db", domain: "db.example.com" } });
  const lead = await prisma.user.create({
    data: { organizationId: org.id, email: "lead-db@x.com", name: "lead", orgRole: "MEMBER" },
  });
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: "DB", name: "Dash" },
  });
  await prisma.projectMember.create({ data: { projectId: project.id, userId: lead.id, role: "LEAD" } });

  // Created and touched in the same order, so "oldest
  // first" and "recently updated" give opposite orders.
  for (const [i, key] of ["DB-1", "DB-2", "DB-3"].entries()) {
    await prisma.issue.create({
      data: {
        projectId: project.id,
        key,
        type: "BUG",
        title: key,
        status: "TODO",
        statusId: await statusFor(project.id, "TODO"),
        priority: "MEDIUM",
        reporterId: lead.id,
        rank: `r${i}`,
        createdAt: new Date(Date.UTC(2026, 10, 1 + i)),
        updatedAt: new Date(Date.UTC(2026, 11, 8 + i)),
      },
    });
  }
  const actor: Actor = { userId: lead.id, orgRole: "MEMBER", organizationId: org.id };
  const dashboard = await DashboardService.create(actor, { name: "Mine", visibility: "PRIVATE" });
  return { actor, dashboard, lead, org };
}

describe("Dashboard list cards (ADR-0072)", () => {
  it("stores a list card's sort and lists in it, with each row's created date", async () => {
    const s = await seed();
    await DashboardService.setWidgets(s.actor, s.dashboard.id, {
      widgets: [
        { title: "Oldest", type: "LIST", width: "SMALL", filter: {}, sort: "CREATED_ASC" },
        { title: "Latest", type: "LIST", width: "SMALL", filter: {} },
      ],
    });
    const saved = await DashboardService.get(s.actor, s.dashboard.id);
    expect(saved.widgets.map((w) => w.sort)).toEqual(["CREATED_ASC", null]);

    const [oldest, latest] = await DashboardService.data(s.actor, s.dashboard.id);
    if (oldest?.kind !== "list" || latest?.kind !== "list") throw new Error("expected lists");
    expect(oldest.items.map((r) => r.key)).toEqual(["DB-1", "DB-2", "DB-3"]);
    expect(latest.items.map((r) => r.key)).toEqual(["DB-3", "DB-2", "DB-1"]);
    expect(oldest.items[0]!.createdAt).toBe("2026-11-01T00:00:00.000Z");
  });

  it("follows a saved view's sort instead of its own", async () => {
    const s = await seed();
    const view = await prisma.savedView.create({
      data: {
        organizationId: s.org.id,
        ownerId: s.lead.id,
        name: "Newest bugs",
        filter: { type: "BUG" },
        sort: "CREATED_DESC",
        visibility: "PRIVATE",
      },
    });
    await DashboardService.setWidgets(s.actor, s.dashboard.id, {
      widgets: [
        { title: "View", type: "LIST", width: "SMALL", filter: {}, savedViewId: view.id, sort: "CREATED_ASC" },
      ],
    });
    const [data] = await DashboardService.data(s.actor, s.dashboard.id);
    if (data?.kind !== "list") throw new Error("expected a list");
    expect(data.items.map((r) => r.key)).toEqual(["DB-3", "DB-2", "DB-1"]);
    expect((await DashboardService.get(s.actor, s.dashboard.id)).widgets[0]!.sort).toBeNull();
  });
});
