import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import { GET as getEpics } from "@/app/api/projects/[projectId]/epics/route";
import type { Actor } from "@/shared/types/actor";
import type { EpicListDto } from "@/features/issues/types/issue.types";
import { createProjectWithStatuses } from "./helpers/workflow";

// Integration — real Postgres. GET /projects/{id}/epics as the epic pickers
// read it (PERF-30, 04_issues BR-4c): a first page newest first, searched by
// title or key on the server, the chosen ids always named, nothing from
// another project or organization, and the read rules unchanged.

// The route tests call the real handler; only the session lookup is stubbed.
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
  const lead = await prisma.user.create({ data: { organizationId: org.id, email: `${tag}@x.com`, name: tag } });
  const actor: Actor = { userId: lead.id, orgRole: "MEMBER", organizationId: org.id };
  return { org, lead, actor };
}

async function seedProject(org: { id: string }, lead: { id: string }, key: string) {
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key, name: key, createdBy: lead.id },
  });
  await prisma.projectMember.create({
    data: { projectId: project.id, userId: lead.id, role: "LEAD", createdBy: lead.id },
  });
  return project;
}

/** Epics created a minute apart, oldest first, so "newest first" is certain. */
async function epics(actor: Actor, projectId: string, titles: string[]) {
  const made = [];
  for (const [i, title] of titles.entries()) {
    const epic = await IssueService.create(actor, projectId, { type: "EPIC", title, priority: "MEDIUM" });
    await prisma.issue.update({
      where: { id: epic.id },
      data: { createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)) },
    });
    made.push(epic);
  }
  return made;
}

async function read(actor: Actor, projectId: string, qs = ""): Promise<{ status: number; body: EpicListDto }> {
  session.actor = actor;
  const res = await getEpics(new NextRequest(`http://localhost/api/projects/${projectId}/epics${qs}`), {
    params: Promise.resolve({ projectId }),
  });
  return { status: res.status, body: (await res.json()) as EpicListDto };
}

describe("GET /projects/{id}/epics (PERF-30)", () => {
  it("returns live epics newest first, and says when the page was cut", async () => {
    const { org, lead, actor } = await seedOrg("el1");
    const p = await seedProject(org, lead, "ELA");
    const [a, b, c] = await epics(actor, p.id, ["Alpha", "Bravo", "Charlie"]);
    await IssueService.create(actor, p.id, { type: "TASK", title: "Alpha task", priority: "MEDIUM" });
    const gone = (await epics(actor, p.id, ["Deleted"]))[0]!;
    await prisma.issue.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });

    const all = await read(actor, p.id);
    expect(all.status).toBe(200);
    expect(all.body).toEqual({
      epics: [c, b, a].map((e) => ({ id: e!.id, key: e!.key, title: e!.title })),
      hasMore: false,
    });

    const page = await read(actor, p.id, "?take=2");
    expect(page.body.epics.map((e) => e.title)).toEqual(["Charlie", "Bravo"]);
    expect(page.body.hasMore).toBe(true);
  });

  it("searches title or key, any case, with LIKE wildcards taken literally", async () => {
    const { org, lead, actor } = await seedOrg("el2");
    const p = await seedProject(org, lead, "ELB");
    const [pay, , pct] = await epics(actor, p.id, ["Payments", "Search", "100% uptime"]);

    expect((await read(actor, p.id, "?q=PAY")).body.epics.map((e) => e.id)).toEqual([pay!.id]);
    expect((await read(actor, p.id, `?q=${encodeURIComponent(pay!.key.toLowerCase())}`)).body.epics[0]?.id).toBe(pay!.id);
    // SEC-7: "%" is a character, not "anything".
    expect((await read(actor, p.id, "?q=%25")).body.epics.map((e) => e.id)).toEqual([pct!.id]);
    expect((await read(actor, p.id, "?q=_")).body.epics).toEqual([]);
  });

  it("names the chosen ids after the page, once, and only this project's live epics", async () => {
    const { org, lead, actor } = await seedOrg("el3");
    const p = await seedProject(org, lead, "ELC");
    const other = await seedProject(org, lead, "ELD");
    const [oldest, , newest] = await epics(actor, p.id, ["Oldest", "Middle", "Newest"]);
    const [elsewhere] = await epics(actor, other.id, ["Elsewhere"]);
    const task = await IssueService.create(actor, p.id, { type: "TASK", title: "Not an epic", priority: "MEDIUM" });

    const ids = [oldest!.id, newest!.id, elsewhere!.id, task.id].join(",");
    const res = await read(actor, p.id, `?take=1&ids=${ids}`);
    // The page (Newest), then the chosen epic past it (Oldest); Newest isn't repeated.
    expect(res.body.epics.map((e) => e.title)).toEqual(["Newest", "Oldest"]);
    expect(res.body.hasMore).toBe(true);

    // A chosen epic is named even when the words don't match it.
    const searched = await read(actor, p.id, `?q=Mid&ids=${oldest!.id}`);
    expect(searched.body.epics.map((e) => e.title)).toEqual(["Middle", "Oldest"]);
  });

  it("keeps the read rules: any org member may read, another organization gets 404", async () => {
    const { org, lead, actor } = await seedOrg("el4");
    const p = await seedProject(org, lead, "ELE");
    await epics(actor, p.id, ["Visible"]);
    const outsiderUser = await prisma.user.create({
      data: { organizationId: org.id, email: "el4-other@x.com", name: "Other" },
    });
    const nonMember: Actor = { userId: outsiderUser.id, orgRole: "MEMBER", organizationId: org.id };
    expect((await read(nonMember, p.id)).body.epics.map((e) => e.title)).toEqual(["Visible"]);

    const stranger = await seedOrg("el4x");
    const [theirs] = await epics(stranger.actor, (await seedProject(stranger.org, stranger.lead, "ELX")).id, ["Theirs"]);
    expect((await read(stranger.actor, p.id)).status).toBe(404);
    // Their epic's id asked of our project names nothing.
    expect((await read(actor, p.id, `?ids=${theirs!.id}`)).body.epics.map((e) => e.title)).toEqual(["Visible"]);
  });

  it("refuses a bad query", async () => {
    const { org, lead, actor } = await seedOrg("el5");
    const p = await seedProject(org, lead, "ELF");
    expect((await read(actor, p.id, "?take=0")).status).toBe(422);
    expect((await read(actor, p.id, "?take=101")).status).toBe(422);
    expect((await read(actor, p.id, `?q=${"x".repeat(101)}`)).status).toBe(422);
    expect((await read(actor, p.id, "?q=a%00b")).status).toBe(422);
    const tooMany = Array.from({ length: 21 }, (_, i) => `id${i}`).join(",");
    expect((await read(actor, p.id, `?ids=${tooMany}`)).status).toBe(422);
  });
});
