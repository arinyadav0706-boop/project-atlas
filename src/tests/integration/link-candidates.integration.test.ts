import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import { DependencyService } from "@/features/dependencies/services/dependency.service";
import { GET as getCandidates } from "@/app/api/issues/[issueId]/links/candidates/route";
import type { Actor } from "@/shared/types/actor";
import type { LinkCandidatesDto } from "@/features/dependencies/types/dependency.types";
import { createProjectWithStatuses } from "./helpers/workflow";

// Integration — real Postgres. GET /issues/{id}/links/candidates, the link
// row's search (27_dependencies BR-14, DEP-3): every project the caller can
// see and none they can't, never the issue itself, a typed key's exact match
// first, `%` and `_` literal (SEC-7), a capped page, and existing links marked.

const session = vi.hoisted(() => ({ actor: null as Actor | null }));
vi.mock("@/features/authentication/services/actor.service", () => {
  const current = async () => {
    if (!session.actor) throw new Error("no session");
    return session.actor;
  };
  return { requireActor: current, requireMutationActor: current };
});

beforeEach(() => prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE'));
afterAll(() => prisma.$disconnect());

async function seedOrg(tag: string) {
  const org = await prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
  const user = await prisma.user.create({ data: { organizationId: org.id, email: `${tag}@x.com`, name: tag } });
  const actor: Actor = { userId: user.id, orgRole: "MEMBER", organizationId: org.id };
  return { org, user, actor };
}

async function seedProject(orgId: string, userId: string, key: string, member = true) {
  const project = await createProjectWithStatuses({
    data: { organizationId: orgId, key, name: `${key} project`, createdBy: userId },
  });
  await prisma.projectMember.create({
    data: { projectId: project.id, userId, role: "LEAD", createdBy: userId },
  });
  if (!member) {
    // Made by its lead, who then left: the caller is not a member.
    await prisma.projectMember.updateMany({ where: { projectId: project.id }, data: { deletedAt: new Date() } });
  }
  return project;
}

const task = (actor: Actor, projectId: string, title: string) =>
  IssueService.create(actor, projectId, { type: "TASK", title, priority: "MEDIUM" });

async function search(actor: Actor, issueId: string, qs: string) {
  session.actor = actor;
  const res = await getCandidates(new NextRequest(`http://localhost/api/issues/${issueId}/links/candidates${qs}`), {
    params: Promise.resolve({ issueId }),
  });
  return { status: res.status, body: (await res.json()) as LinkCandidatesDto };
}

describe("GET /issues/{id}/links/candidates (DEP-3)", () => {
  it("searches titles across the caller's projects only, never the issue itself", async () => {
    const { org, user, actor } = await seedOrg("lc1");
    const a = await seedProject(org.id, user.id, "LCA");
    const b = await seedProject(org.id, user.id, "LCB");
    const hidden = await seedProject(org.id, user.id, "LCH", false);
    const self = await task(actor, a.id, "Login page auth");
    const inA = await task(actor, a.id, "Auth token refresh");
    const inB = await task(actor, b.id, "Rotate auth keys");
    await task(actor, a.id, "Unrelated");
    const gone = await task(actor, b.id, "Deleted auth thing");
    await prisma.issue.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });
    // The caller's lead row is gone, so an admin-made issue stands in.
    const admin: Actor = { ...actor, orgRole: "ADMIN" };
    const secret = await task(admin, hidden.id, "Secret auth migration");
    const other = await seedOrg("lc1b");
    const op = await seedProject(other.org.id, other.user.id, "LCO");
    await task(other.actor, op.id, "Other org auth");

    const res = await search(actor, self.id, "?q=AUTH");
    expect(res.status).toBe(200);
    expect(res.body.items.map((i) => i.id).sort()).toEqual([inA.id, inB.id].sort());
    expect(res.body.hasMore).toBe(false);
    const row = res.body.items.find((i) => i.id === inB.id)!;
    expect(row).toMatchObject({
      key: inB.key,
      title: "Rotate auth keys",
      type: "TASK",
      projectId: b.id,
      projectKey: "LCB",
      projectName: "LCB project",
      linked: [],
    });
    expect(row.workflowStatus.name).toBeTruthy();

    // An org admin sees every active project, so the hidden one too.
    const asAdmin = await search(admin, self.id, "?q=auth");
    expect(asAdmin.body.items.map((i) => i.id)).toContain(secret.id);
    expect(asAdmin.body.items.map((i) => i.id)).not.toContain(self.id);
  });

  it("lists a typed key's exact match first, and finds an issue number in every project", async () => {
    const { org, user, actor } = await seedOrg("lc2");
    const a = await seedProject(org.id, user.id, "LCK");
    const b = await seedProject(org.id, user.id, "LCM");
    const from = await task(actor, b.id, "Where the link starts");
    const made = [];
    for (let i = 0; i < 12; i++) made.push(await task(actor, a.id, `Issue ${i}`));
    const one = made[0]!; // LCK-1
    // LCK-10, LCK-11, LCK-12 are newer and also start with "LCK-1".
    const page = await search(actor, from.id, `?q=${one.key.toLowerCase()}&take=2`);
    expect(page.body.items[0]!.id).toBe(one.id);
    expect(page.body.items).toHaveLength(2);
    expect(page.body.hasMore).toBe(true);

    const byNumber = await search(actor, from.id, "?q=1");
    expect(byNumber.body.items).toEqual([]); // under two characters asks nothing
    const twelve = await search(actor, from.id, "?q=12");
    expect(twelve.body.items.map((i) => i.key)).toEqual(["LCK-12"]);
  });

  it("takes %, _ and \\ literally (SEC-7)", async () => {
    const { org, user, actor } = await seedOrg("lc3");
    const a = await seedProject(org.id, user.id, "LCS");
    const from = await task(actor, a.id, "Start");
    const pct = await task(actor, a.id, "Reach 100% uptime");
    const under = await task(actor, a.id, "Rename snake_case fields");
    await task(actor, a.id, "Plain words here");

    expect((await search(actor, from.id, "?q=0%25")).body.items.map((i) => i.id)).toEqual([pct.id]);
    expect((await search(actor, from.id, "?q=e_c")).body.items.map((i) => i.id)).toEqual([under.id]);
    expect((await search(actor, from.id, "?q=%25%25")).body.items).toEqual([]);
    expect((await search(actor, from.id, "?q=__")).body.items).toEqual([]);
  });

  it("marks existing links from this end, and the same link again is still the 409", async () => {
    const { org, user, actor } = await seedOrg("lc4");
    const a = await seedProject(org.id, user.id, "LCL");
    const from = await task(actor, a.id, "Payments rollout");
    const blocker = await task(actor, a.id, "Payments schema");
    await task(actor, a.id, "Payments copy");
    await DependencyService.create(actor, from.id, { type: "BLOCKS", direction: "inward", targetId: blocker.id });

    const res = await search(actor, from.id, "?q=payments");
    const byId = new Map(res.body.items.map((i) => [i.id, i.linked]));
    expect(byId.get(blocker.id)).toEqual(["IS_BLOCKED_BY"]);
    expect([...byId.values()].filter((l) => l.length === 0)).toHaveLength(1);
    await expect(
      DependencyService.create(actor, from.id, { type: "BLOCKS", direction: "inward", targetId: blocker.id }),
    ).rejects.toThrow("already linked");
    // The cycle refusal (BR-7) is untouched by the picker: the reverse is a loop.
    await expect(
      DependencyService.create(actor, from.id, { type: "BLOCKS", direction: "outward", targetId: blocker.id }),
    ).rejects.toThrow("blocking loop");
  });

  it("refuses a NUL or a page past 50, and an issue in another organisation", async () => {
    const { org, user, actor } = await seedOrg("lc5");
    const a = await seedProject(org.id, user.id, "LCN");
    const from = await task(actor, a.id, "Start");
    expect((await search(actor, from.id, "?q=a%00b")).status).toBe(422);
    expect((await search(actor, from.id, "?q=ab&take=51")).status).toBe(422);
    const other = await seedOrg("lc5b");
    expect((await search(other.actor, from.id, "?q=start")).status).toBe(404);
  });
});
