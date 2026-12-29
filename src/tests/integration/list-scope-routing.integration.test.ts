import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { DependencyService } from "@/features/dependencies/services/dependency.service";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// RBAC-11 and FILT-22 against a REAL Postgres: the dependency panel takes its
// scope from SavedViewService, and every-active-project lists read through a
// join on `projects` rather than an id list. Both must answer exactly what
// they answered before.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

async function seed() {
  const org = await prisma.organization.create({ data: { name: "ls", domain: "ls.example.com" } });
  const other = await prisma.organization.create({ data: { name: "ls2", domain: "ls2.example.com" } });
  const mk = (n: string, orgRole: "MEMBER" | "ADMIN" = "MEMBER", organizationId = org.id) =>
    prisma.user.create({ data: { organizationId, email: `${n}-ls@x.com`, name: n, orgRole } });
  const [mgr, rep, admin, stranger] = [await mk("mgr"), await mk("rep"), await mk("admin", "ADMIN"), await mk("str", "MEMBER", other.id)];
  // The manager manages the report, who also works in B, where the manager isn't.
  const squad = await prisma.team.create({ data: { organizationId: org.id, name: "Squad", managerId: mgr.id } });
  await prisma.teamMembership.create({ data: { teamId: squad.id, userId: rep.id } });
  const a = await createProjectWithStatuses({ data: { organizationId: org.id, key: "LA", name: "A" } });
  const b = await createProjectWithStatuses({ data: { organizationId: org.id, key: "LB", name: "B" } });
  const archived = await createProjectWithStatuses({
    data: { organizationId: org.id, key: "LZ", name: "Z", status: "ARCHIVED" },
  });
  const elsewhere = await createProjectWithStatuses({ data: { organizationId: other.id, key: "LO", name: "O" } });
  for (const u of [mgr, rep]) await prisma.projectMember.create({ data: { projectId: a.id, userId: u.id, role: "MEMBER" } });
  await prisma.projectMember.create({ data: { projectId: b.id, userId: rep.id, role: "MEMBER" } });
  let n = 0;
  const issue = async (project: { id: string; key: string }, assigneeId: string | null, reporterId = mgr.id) =>
    prisma.issue.create({
      data: {
        projectId: project.id,
        key: `${project.key}-${++n}`,
        type: "TASK",
        title: `Issue ${n}`,
        status: "TODO",
        statusId: await statusFor(project.id, "TODO"),
        priority: "MEDIUM",
        assigneeId,
        reporterId,
        rank: `r${n}`,
      },
    });
  const inA = await issue(a, mgr.id);
  const inB = await issue(b, rep.id);
  const inZ = await issue(archived, rep.id);
  await issue(a, rep.id);
  await issue(b, null);
  await issue(elsewhere, stranger.id, stranger.id);
  await prisma.issueLink.createMany({
    data: [
      { organizationId: org.id, sourceId: inB.id, targetId: inA.id, type: "BLOCKS" },
      { organizationId: org.id, sourceId: inZ.id, targetId: inA.id, type: "RELATES_TO" },
    ],
  });
  const actor = (id: string, orgRole: "MEMBER" | "ADMIN" = "MEMBER"): Actor => ({ userId: id, orgRole, organizationId: org.id });
  return { mgr: actor(mgr.id), admin: actor(admin.id, "ADMIN"), rep, a, b, inA, inB };
}

describe("the dependency panel's scope comes from SavedViewService (RBAC-11)", () => {
  it("doesn't widen for a manager: a report's project the manager isn't in stays restricted", async () => {
    const s = await seed();
    // The manager's Issues list filtered to the report DOES read B (BR-2a)…
    const reach = await SavedViewService.listScopes(s.mgr)({ assigneeId: s.rep.id });
    expect(reach.projects).toEqual({ projectIds: expect.arrayContaining([s.a.id, s.b.id]) });
    // …but the link panel isn't filtered to a person, so it reads A only.
    expect(await DependencyService.visibleProjectIds(s.mgr)).toEqual([s.a.id]);
    const links = await DependencyService.list(s.mgr, s.inA.id);
    expect(links.links.map((l) => l.issue.restricted).sort()).toEqual([true, true]);
  });

  it("gives an org admin every active project, as before: an archived project's issue stays restricted", async () => {
    const s = await seed();
    expect((await DependencyService.visibleProjectIds(s.admin)).sort()).toEqual([s.a.id, s.b.id].sort());
    const links = await DependencyService.list(s.admin, s.inA.id);
    const byKey = links.links.map((l) => (l.issue.restricted ? "restricted" : l.issue.key)).sort();
    expect(byKey).toEqual([s.inB.key, "restricted"].sort());
  });
});

describe("every active project is a join, with the same answer (FILT-22)", () => {
  it("lists, counts and groups exactly the org's active projects' issues for scope=all and an admin", async () => {
    const s = await seed();
    for (const [actor, filter] of [
      [s.mgr, { scope: "all" as const }],
      [s.admin, {}],
    ] as const) {
      const flat = await SavedViewService.queryIssues(actor, filter);
      // A and B only: not the archived project, not the other organization.
      expect(flat).toMatchObject({ totalCount: 4, projectsInScope: 2, projectsMatched: 2 });
      expect(new Set(flat.items.map((i) => i.projectId))).toEqual(new Set([s.a.id, s.b.id]));
      const grouped = await SavedViewService.queryGroups(actor, filter, "assignee");
      expect(grouped.groups.reduce((sum, g) => sum + g.total, 0)).toBe(4);
      expect(await SavedViewService.countFilters(actor, [filter])).toEqual([{ count: 4, capped: false }]);
    }
  });

  it("narrows by projectIds to active projects only", async () => {
    const s = await seed();
    const archived = await prisma.project.findFirstOrThrow({ where: { key: "LZ" } });
    const flat = await SavedViewService.queryIssues(s.mgr, { scope: "all", projectIds: [s.b.id, archived.id] });
    expect(flat).toMatchObject({ totalCount: 2, projectsInScope: 1 });
  });
});
