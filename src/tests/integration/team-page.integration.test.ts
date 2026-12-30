import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/shared/lib/db";
import { TeamService } from "@/features/teams/services/team.service";
import { GET as getTeams } from "@/app/api/admin/teams/route";
import { GET as getParentOptions } from "@/app/api/admin/teams/parent-options/route";
import type { Actor } from "@/shared/types/actor";
import type { TeamOptionPageDto, TeamPageDto } from "@/features/teams/types/team.types";

// Integration — real Postgres. Admin Teams reads a page, not every team
// (20_teams BR-12, FILT-31): the tree drawn from the lean rows so no
// sub-team is stranded from its parent, collapsed teams' descendants left
// out of the count, a flat search by team or manager name (SEC-7), and the
// Parent team picker without the team's own subtree (BR-4). MANAGE_TEAMS
// only, one organization only.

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

async function seedOrg(tag: string) {
  const org = await prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
  const person = (name: string, orgRole: "ADMIN" | "MEMBER" = "MEMBER") =>
    prisma.user.create({ data: { organizationId: org.id, email: `${tag}-${name}@x.com`.toLowerCase(), name, orgRole } });
  const admin = await person("Admin", "ADMIN");
  const member = await person("Member");
  const adminActor: Actor = { userId: admin.id, orgRole: "ADMIN", organizationId: org.id };
  const memberActor: Actor = { userId: member.id, orgRole: "MEMBER", organizationId: org.id };
  const team = (name: string, parentTeamId: string | null = null, managerId: string | null = null) =>
    prisma.team.create({ data: { organizationId: org.id, name, parentTeamId, managerId } });
  return { org, person, adminActor, memberActor, team };
}

async function readPage(actor: Actor, qs = ""): Promise<{ status: number; body: TeamPageDto }> {
  session.actor = actor;
  const res = await getTeams(new NextRequest(`http://localhost/api/admin/teams${qs}`));
  return { status: res.status, body: (await res.json()) as TeamPageDto };
}

async function readOptions(actor: Actor, qs = ""): Promise<{ status: number; body: TeamOptionPageDto }> {
  session.actor = actor;
  const res = await getParentOptions(new NextRequest(`http://localhost/api/admin/teams/parent-options${qs}`));
  return { status: res.status, body: (await res.json()) as TeamOptionPageDto };
}

const tree = (body: TeamPageDto) => body.rows.map((r) => `${"-".repeat(r.depth)}${r.team.name}`);
const optionNames = (body: TeamOptionPageDto) => body.items.map((t) => t.name);

describe("GET /admin/teams (20_teams BR-12, FILT-31)", () => {
  it("pages the tree by rows, each sub-team after its parent, with the counts", async () => {
    const s = await seedOrg("tp1");
    const eng = await s.team("Engineering");
    const plat = await s.team("Platform", eng.id);
    await s.team("Edge", plat.id);
    await s.team("Billing", eng.id);
    await s.team("Ops");
    const gone = await s.team("Gone");
    await prisma.team.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });

    const all = await readPage(s.adminActor);
    expect(all.status).toBe(200);
    expect(tree(all.body)).toEqual(["Engineering", "-Billing", "-Platform", "--Edge", "Ops"]);
    expect(all.body).toMatchObject({ total: 5, page: 1, pageSize: 25, teamCount: 5 });
    expect(all.body.rows.find((r) => r.team.name === "Engineering")?.hasChildren).toBe(true);
    expect(all.body.rows.find((r) => r.team.name === "Ops")?.hasChildren).toBe(false);

    // A page breaks between rows of the tree: the next one carries on under the same parent.
    const second = await readPage(s.adminActor, "?pageSize=2&page=2");
    expect(tree(second.body)).toEqual(["-Platform", "--Edge"]);
    expect(second.body).toMatchObject({ total: 5, page: 2, pageSize: 2 });
    expect(second.body.rows[0]!.team.parentTeamName).toBe("Engineering");

    // Past the last page reads the last.
    const past = await readPage(s.adminActor, "?pageSize=2&page=9");
    expect(past.body.page).toBe(3);
    expect(tree(past.body)).toEqual(["Ops"]);
  });

  it("leaves a collapsed team's descendants out of the page and its count", async () => {
    const s = await seedOrg("tp2");
    const eng = await s.team("Engineering");
    const plat = await s.team("Platform", eng.id);
    await s.team("Edge", plat.id);
    await s.team("Ops");

    const folded = await readPage(s.adminActor, `?collapsed=${eng.id}`);
    expect(tree(folded.body)).toEqual(["Engineering", "Ops"]);
    expect(folded.body).toMatchObject({ total: 2, teamCount: 4 });
    expect(folded.body.rows[0]!.hasChildren).toBe(true);

    const inner = await readPage(s.adminActor, `?collapsed=${plat.id}`);
    expect(tree(inner.body)).toEqual(["Engineering", "-Platform", "Ops"]);
  });

  it("brings each team's manager, members and sub-team names for its row and the delete sentence", async () => {
    const s = await seedOrg("tp3");
    const rahul = await s.person("Rahul");
    const eng = await s.team("Engineering", null, rahul.id);
    for (const name of ["C", "A", "B"]) await s.team(name, eng.id);
    await prisma.teamMembership.create({ data: { teamId: eng.id, userId: rahul.id } });

    const row = (await readPage(s.adminActor)).body.rows[0]!.team;
    expect(row).toMatchObject({
      name: "Engineering",
      manager: { id: rahul.id, name: "Rahul", avatarUrl: null },
      memberCount: 1,
      childTeamNames: ["A", "B", "C"],
      childTeamCount: 3,
      parentTeamName: null,
    });

    // The panel's read by id carries the same fields (BR-9's `?team=`).
    const detail = await TeamService.getDetail(s.adminActor, eng.id);
    expect(detail).toMatchObject({ childTeamNames: ["A", "B", "C"], childTeamCount: 3, memberCount: 1 });
    expect(detail.manager?.name).toBe("Rahul");
  });

  it("searches flat by team or manager name, % and _ literal (SEC-7), with how many match", async () => {
    const s = await seedOrg("tp4");
    const priya = await s.person("Priya");
    const eng = await s.team("Engineering");
    await s.team("Payments_core", eng.id, priya.id);
    await s.team("PaymentsXcore");
    await s.team("100% Ops");
    await s.team("Design");

    const byName = await readPage(s.adminActor, "?q=PAYMENTS");
    // Sorted here: how a collation orders "_" against "X" is not the point.
    expect(tree(byName.body).sort()).toEqual(["PaymentsXcore", "Payments_core"]);
    expect(byName.body).toMatchObject({ total: 2, teamCount: 5 });
    expect(byName.body.rows.every((r) => r.depth === 0 && !r.hasChildren)).toBe(true);

    expect(tree((await readPage(s.adminActor, "?q=priya")).body)).toEqual(["Payments_core"]);
    expect(tree((await readPage(s.adminActor, "?q=_")).body)).toEqual(["Payments_core"]);
    expect(tree((await readPage(s.adminActor, "?q=%25")).body)).toEqual(["100% Ops"]);
    const first = await readPage(s.adminActor, "?q=core&pageSize=1");
    const paged = await readPage(s.adminActor, "?q=core&pageSize=1&page=2");
    expect(paged.body).toMatchObject({ total: 2, page: 2 });
    expect([...tree(first.body), ...tree(paged.body)].sort()).toEqual(["PaymentsXcore", "Payments_core"]);
  });

  it("lists only the caller's organization, and only for MANAGE_TEAMS", async () => {
    const s = await seedOrg("tp5");
    await s.team("Ours");
    const other = await seedOrg("tp5x");
    await other.team("Theirs");
    await other.team("Ours too");

    const ours = await readPage(s.adminActor);
    expect(tree(ours.body)).toEqual(["Ours"]);
    expect(ours.body.teamCount).toBe(1);
    expect(tree((await readPage(s.adminActor, "?q=ours")).body)).toEqual(["Ours"]);
    expect((await readPage(s.memberActor)).status).toBe(403);
  });

  it("refuses a bad query", async () => {
    const s = await seedOrg("tp6");
    expect((await readPage(s.adminActor, "?pageSize=0")).status).toBe(422);
    expect((await readPage(s.adminActor, "?pageSize=101")).status).toBe(422);
    expect((await readPage(s.adminActor, "?page=0")).status).toBe(422);
    expect((await readPage(s.adminActor, `?q=${"x".repeat(81)}`)).status).toBe(422);
    expect((await readPage(s.adminActor, "?q=a%00b")).status).toBe(422);
    const tooMany = Array.from({ length: 201 }, (_, i) => `id${i}`).join(",");
    expect((await readPage(s.adminActor, `?collapsed=${tooMany}`)).status).toBe(422);
  });
});

describe("GET /admin/teams/parent-options (BR-4, BR-12)", () => {
  it("leaves out the team and everything under it, on the server", async () => {
    const s = await seedOrg("po1");
    const eng = await s.team("Engineering");
    const plat = await s.team("Platform", eng.id);
    await s.team("Edge", plat.id);
    await s.team("Ops");

    expect(optionNames((await readOptions(s.adminActor, `?teamId=${eng.id}`)).body)).toEqual(["Ops"]);
    expect(optionNames((await readOptions(s.adminActor, `?teamId=${plat.id}`)).body)).toEqual(["Engineering", "Ops"]);
    // A new team may go under any team.
    expect(optionNames((await readOptions(s.adminActor)).body)).toEqual(["Edge", "Engineering", "Ops", "Platform"]);
    // Asking for an excluded team by id doesn't bring it back.
    expect(optionNames((await readOptions(s.adminActor, `?teamId=${eng.id}&ids=${plat.id}`)).body)).toEqual(["Ops"]);
  });

  it("cuts the page at take, says so, and names the chosen parent past it", async () => {
    const s = await seedOrg("po2");
    const made = [];
    for (let i = 0; i < 5; i++) made.push(await s.team(`Team ${i}`));
    const page = await readOptions(s.adminActor, `?take=2&ids=${made[4]!.id},${made[0]!.id}`);
    expect(optionNames(page.body)).toEqual(["Team 0", "Team 1", "Team 4"]);
    expect(page.body.hasMore).toBe(true);
    const whole = await readOptions(s.adminActor, "?take=5");
    expect(whole.body.hasMore).toBe(false);
  });

  it("searches by name with % and _ literal (SEC-7)", async () => {
    const s = await seedOrg("po3");
    await s.team("a_b");
    await s.team("axb");
    await s.team("50% club");
    await s.team("500 club");
    expect(optionNames((await readOptions(s.adminActor, "?q=_")).body)).toEqual(["a_b"]);
    expect(optionNames((await readOptions(s.adminActor, "?q=%25")).body)).toEqual(["50% club"]);
    expect(optionNames((await readOptions(s.adminActor, "?q=CLUB")).body).sort()).toEqual(["50% club", "500 club"]);
  });

  it("is scoped to the caller's organization, and only for MANAGE_TEAMS", async () => {
    const s = await seedOrg("po4");
    const ours = await s.team("Ours");
    const other = await seedOrg("po4x");
    const theirs = await other.team("Theirs");
    expect(optionNames((await readOptions(s.adminActor, `?ids=${theirs.id}`)).body)).toEqual(["Ours"]);
    // Another organization's team id excludes nothing of ours.
    expect(optionNames((await readOptions(s.adminActor, `?teamId=${theirs.id}`)).body)).toEqual(["Ours"]);
    expect(optionNames((await readOptions(other.adminActor, `?teamId=${ours.id}`)).body)).toEqual(["Theirs"]);
    expect((await readOptions(s.memberActor)).status).toBe(403);
  });

  it("refuses a bad query", async () => {
    const s = await seedOrg("po5");
    expect((await readOptions(s.adminActor, "?take=0")).status).toBe(422);
    expect((await readOptions(s.adminActor, "?take=101")).status).toBe(422);
    expect((await readOptions(s.adminActor, "?q=a%00b")).status).toBe(422);
    const tooMany = Array.from({ length: 21 }, (_, i) => `id${i}`).join(",");
    expect((await readOptions(s.adminActor, `?ids=${tooMany}`)).status).toBe(422);
  });
});
