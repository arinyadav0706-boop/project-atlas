import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Tier 4 — the issue filter's `teamId` against a REAL Postgres (22_saved_views
// BR-14a, ADR-0073). It goes through a relation the rest of the filter never
// touches, so only a real database proves the join is the one Workload reads.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

async function seed(tag: string) {
  const org = await prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
  const mk = (n: string) =>
    prisma.user.create({
      data: { organizationId: org.id, email: `${n}-${tag}@x.com`, name: n, orgRole: "MEMBER" },
    });
  const [ana, ben, cal] = [await mk("ana"), await mk("ben"), await mk("cal")];
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: `P${tag}`, name: "P" },
  });
  for (const u of [ana, ben, cal]) {
    await prisma.projectMember.create({ data: { projectId: project.id, userId: u.id, role: "MEMBER" } });
  }
  const team = await prisma.team.create({ data: { organizationId: org.id, name: "Squad" } });
  // Ana and Ben are in the team; Cal is not.
  for (const u of [ana, ben]) {
    await prisma.teamMembership.create({ data: { teamId: team.id, userId: u.id } });
  }
  let n = 0;
  const issue = async (assigneeId: string | null, estimateMinutes: number | null) => {
    n += 1;
    return prisma.issue.create({
      data: {
        projectId: project.id,
        key: `P${tag}-${n}`,
        type: "TASK",
        title: `issue ${n}`,
        status: "TODO",
        statusId: await statusFor(project.id, "TODO"),
        priority: "MEDIUM",
        reporterId: ana.id,
        rank: `r${n}`,
        assigneeId,
        estimateMinutes,
      },
    });
  };
  const actor: Actor = { userId: ana.id, orgRole: "MEMBER", organizationId: org.id };
  return { ana, ben, cal, team, issue, actor };
}

describe("teamId filter (BR-14a)", () => {
  it("lists only issues assigned to the team's direct members", async () => {
    const s = await seed("t1");
    await s.issue(s.ana.id, null);
    await s.issue(s.ben.id, 60);
    await s.issue(s.cal.id, null);
    await s.issue(null, null);

    const all = await SavedViewService.queryIssues(s.actor, { teamId: s.team.id });
    expect(all.items.map((i) => i.assignee?.name).sort()).toEqual(["ana", "ben"]);
    expect(all.totalCount).toBe(2);

    // The Workload banner's link: this team's open, unestimated issues.
    const unestimated = await SavedViewService.queryIssues(s.actor, {
      teamId: s.team.id,
      hasEstimate: false,
      openOnly: true,
    });
    expect(unestimated.items.map((i) => i.assignee?.name)).toEqual(["ana"]);
  });

  it("leaves out a deactivated member's issues, as Workload does (ADR-0096 §3)", async () => {
    const s = await seed("t4");
    await s.issue(s.ana.id, null);
    await s.issue(s.ben.id, null);
    await prisma.user.update({ where: { id: s.ben.id }, data: { isActive: false } });

    const unestimated = await SavedViewService.queryIssues(s.actor, {
      teamId: s.team.id,
      hasEstimate: false,
      openOnly: true,
    });
    expect(unestimated.items.map((i) => i.assignee?.name)).toEqual(["ana"]);
    expect(unestimated.totalCount).toBe(1);
    // The view panel's count shares the where.
    const [counted] = await SavedViewService.countFilters(s.actor, [{ teamId: s.team.id, hasEstimate: false, openOnly: true }]);
    expect(counted).toEqual({ count: 1, capped: false });
  });

  it("matches nobody for another organization's team", async () => {
    const s = await seed("t2");
    const other = await seed("t3");
    await s.issue(s.ana.id, null);
    const res = await SavedViewService.queryIssues(s.actor, { teamId: other.team.id });
    expect(res.items).toEqual([]);
  });
});
