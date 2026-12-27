import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/shared/lib/db";
import { HomeService } from "@/features/home/services/home.service";
import { WorkloadService } from "@/features/workload/services/workload.service";
import { GET as getHome } from "@/app/api/home/route";
import { GET as getWorkload } from "@/app/api/workload/route";
import type { Actor } from "@/shared/types/actor";
import type { HomeDto, HomeTeamLoadDto } from "@/features/home/types/home.types";
import type { WorkloadDto } from "@/features/workload/types/workload.types";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Integration — real Postgres. Home's Team load (02_home BR-28, ADR-0100):
// built for exactly the people who may open a team on Workload, its numbers
// are GET /api/workload's for the same team, and showing it is not a
// management read (ADR-0096 §4).

// The route tests call the real handlers; only the session lookup is stubbed.
const session = vi.hoisted(() => ({ actor: null as Actor | null }));
vi.mock("@/features/authentication/services/actor.service", () => {
  const current = async () => {
    if (!session.actor) throw new Error("no session");
    return session.actor;
  };
  return { requireActor: current, requireMutationActor: current };
});

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

let seq = 0;

async function seed(tag: string) {
  const org = await prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
  const mk = (n: string, role: "ADMIN" | "MEMBER" = "MEMBER") =>
    prisma.user.create({ data: { organizationId: org.id, email: `${n}-${tag}@x.com`, name: n, orgRole: role } });
  const admin = await mk("Admin", "ADMIN");
  const mgr = await mk("Manager");
  const lead = await mk("Lead");
  const [ana, bo, cy, dee] = await Promise.all([mk("Ana"), mk("Bo"), mk("Cy"), mk("Dee")]);
  const [x1, x2, x3, x4, x5] = await Promise.all([mk("X1"), mk("X2"), mk("X3"), mk("X4"), mk("X5")]);

  // The manager's one team, and a bigger team nobody manages: an admin's
  // default is the bigger one (21_workload BR-12), the manager's is theirs.
  // A person is in one team at most.
  const squad = await prisma.team.create({ data: { organizationId: org.id, name: "Squad", managerId: mgr.id } });
  const big = await prisma.team.create({ data: { organizationId: org.id, name: "Big" } });
  await prisma.teamMembership.createMany({
    data: [
      ...[ana, bo, cy, dee].map((u) => ({ teamId: squad.id, userId: u.id })),
      ...[x1, x2, x3, x4, x5].map((u) => ({ teamId: big.id, userId: u.id })),
    ],
  });

  const project = await createProjectWithStatuses({ data: { organizationId: org.id, key: `P${tag}`, name: "Platform" } });
  await prisma.projectMember.create({ data: { projectId: project.id, userId: lead.id, role: "LEAD" } });

  const issue = async (assigneeId: string, estimateMinutes: number | null) => {
    seq += 1;
    return prisma.issue.create({
      data: {
        projectId: project.id,
        key: `K-${seq}`,
        type: "TASK",
        title: `Issue ${seq}`,
        status: "TODO",
        statusId: await statusFor(project.id, "TODO"),
        priority: "MEDIUM",
        assigneeId,
        reporterId: admin.id,
        estimateMinutes,
        rank: `r${seq.toString().padStart(5, "0")}`,
      },
    });
  };
  // A 40-hour week: Ana 100 h (Overloaded), Bo 30 h (Balanced), Cy 2 h and an
  // unestimated issue (Has room), Dee nothing (idle, under Has room).
  await issue(ana.id, 6000);
  await issue(bo.id, 1800);
  await issue(cy.id, 120);
  await issue(cy.id, null);
  await issue(x1.id, 3000);

  const actor = (id: string, orgRole: "ADMIN" | "MEMBER" = "MEMBER"): Actor => ({ userId: id, orgRole, organizationId: org.id });
  return { org, admin, mgr, lead, ana, bo, cy, dee, x1, squad, big, actor };
}

async function homeVia(actor: Actor): Promise<HomeDto> {
  session.actor = actor;
  const res = await getHome(new NextRequest("http://localhost/api/home"));
  expect(res.status).toBe(200);
  return (await res.json()) as HomeDto;
}

async function workloadVia(actor: Actor, teamId?: string): Promise<WorkloadDto> {
  session.actor = actor;
  const res = await getWorkload(new NextRequest(`http://localhost/api/workload${teamId ? `?teamId=${teamId}` : ""}`));
  expect(res.status).toBe(200);
  return (await res.json()) as WorkloadDto;
}

/** The panel's figures as GET /api/workload states them, read from its rows and totals. */
function expectSameNumbers(load: HomeTeamLoadDto, api: WorkloadDto) {
  const names = (status: string) => api.rows.filter((r) => r.status === status).map((r) => r.name);
  expect(load.team?.id).toBe(api.selectedTeamId);
  expect(load.team).toEqual(api.teams.find((t) => t.id === api.selectedTeamId));
  expect(load.teamCount).toBe(api.teams.length);
  expect(load.people).toBe(api.totals.people);
  expect(load.overloaded.count).toBe(api.totals.overloaded);
  expect(load.overloaded.people.map((p) => p.name)).toEqual(names("OVERLOADED"));
  expect(load.balanced.people.map((p) => p.name)).toEqual(names("BALANCED"));
  expect(load.balanced.count).toBe(names("BALANCED").length);
  expect(load.hasRoom.count).toBe(names("LIGHT").length + names("IDLE").length);
  expect(load.idle).toBe(api.totals.idle);
  expect(load.openIssues).toBe(api.totals.openIssues);
  expect(load.unestimated).toBe(api.totals.unestimated);
  expect(load.workingWeek).toBe(api.workingWeek.label);
  // Each named person carries the page's own weeks and band.
  for (const p of [...load.overloaded.people, ...load.balanced.people, ...load.hasRoom.people]) {
    const row = api.rows.find((r) => r.userId === p.userId)!;
    expect([p.weeksOfWork, p.status, p.openIssues]).toEqual([row.weeksOfWork, row.status, row.openIssues]);
  }
}

describe("who gets Team load (BR-22, BR-28)", () => {
  it("builds it for a team manager, on their team", async () => {
    const s = await seed("mgr");
    const load = await HomeService.teamLoad(s.actor(s.mgr.id));
    expect(load?.team).toMatchObject({ id: s.squad.id, name: "Squad", memberCount: 4 });
    expect(load?.overloaded.people.map((p) => p.name)).toEqual(["Ana"]);
    expect(load?.balanced.people.map((p) => p.name)).toEqual(["Bo"]);
    // Idle first, then light (21_workload BR-21).
    expect(load?.hasRoom.people.map((p) => p.name)).toEqual(["Dee", "Cy"]);
    expect(load).toMatchObject({ idle: 1, openIssues: 4, unestimated: 1, teamCount: 1 });
    expect(await HomeService.availablePanels(s.actor(s.mgr.id))).toContain("teamLoad");
  });

  it("builds it for an org admin holding MANAGE_TEAMS, on the largest team", async () => {
    const s = await seed("adm");
    const admin = s.actor(s.admin.id, "ADMIN");
    const load = await HomeService.teamLoad(admin);
    expect(load?.team).toMatchObject({ id: s.big.id, memberCount: 5 });
    expect(load?.teamCount).toBe(2);
    expect(await HomeService.availablePanels(admin)).toContain("teamLoad");
  });

  it("builds nothing for a member, nor for a project lead who manages no team", async () => {
    const s = await seed("mem");
    for (const id of [s.ana.id, s.lead.id]) {
      expect(await HomeService.teamLoad(s.actor(id))).toBeUndefined();
      expect(await HomeService.availablePanels(s.actor(id))).not.toContain("teamLoad");
      // The API carries no field at all, not an empty one.
      expect("teamLoad" in (await homeVia(s.actor(id)))).toBe(false);
    }
  });

  it("gives an admin in an organization without teams the panel's no-team state", async () => {
    const org = await prisma.organization.create({ data: { name: "bare", domain: "bare.example.com" } });
    const admin = await prisma.user.create({ data: { organizationId: org.id, email: "a@bare.com", name: "A", orgRole: "ADMIN" } });
    const load = await HomeService.teamLoad({ userId: admin.id, orgRole: "ADMIN", organizationId: org.id });
    expect(load).toMatchObject({ team: null, teamCount: 0, people: 0 });
  });
});

describe("Team load's numbers are GET /api/workload's (BR-28)", () => {
  it("for a manager: /api/home's panel equals /api/workload, default and by teamId", async () => {
    const s = await seed("eq1");
    const mgr = s.actor(s.mgr.id);
    const home = await homeVia(mgr);
    expect(home.teamLoad).toBeDefined();
    expectSameNumbers(home.teamLoad!, await workloadVia(mgr));
    expectSameNumbers(home.teamLoad!, await workloadVia(mgr, s.squad.id));
  });

  it("for an admin: the same, on the largest team", async () => {
    const s = await seed("eq2");
    const admin = s.actor(s.admin.id, "ADMIN");
    const home = await homeVia(admin);
    const api = await workloadVia(admin, s.big.id);
    expect(api.selectedTeamId).toBe(s.big.id);
    expectSameNumbers(home.teamLoad!, api);
  });

  it("moves with the work: shrinking Ana's estimate moves her out of Overloaded", async () => {
    const s = await seed("eq3");
    const mgr = s.actor(s.mgr.id);
    await prisma.issue.updateMany({ where: { assigneeId: s.ana.id }, data: { estimateMinutes: 600 } });
    const load = await HomeService.teamLoad(mgr);
    expect(load?.overloaded.count).toBe(0);
    expectSameNumbers(load!, await workloadVia(mgr));
  });
});

describe("Team load is not a management read (ADR-0096 §4, ADR-0100 §4)", () => {
  it("writes no MANAGEMENT_VIEW; the drill-in a name opens writes one", async () => {
    const s = await seed("aud");
    const mgr = s.actor(s.mgr.id);
    await HomeService.teamLoad(mgr);
    await homeVia(mgr);
    await homeVia(s.actor(s.admin.id, "ADMIN"));
    expect(await prisma.auditLog.count({ where: { action: "MANAGEMENT_VIEW" } })).toBe(0);

    // A name links to the Workload drill-in, which is audited as before.
    await WorkloadService.getUserIssues(mgr, s.ana.id);
    const rows = await prisma.auditLog.findMany({ where: { action: "MANAGEMENT_VIEW" } });
    expect(rows.map((r) => [r.actorId, r.entityId, r.afterData])).toEqual([[s.mgr.id, s.ana.id, { surface: "WORKLOAD" }]]);
  });
});
