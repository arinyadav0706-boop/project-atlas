import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { PeopleService } from "@/features/people/services/people.service";
import { TeamService } from "@/features/teams/services/team.service";
import { peopleQuerySchema } from "@/features/people/validation/people.schemas";
import { NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import type { PersonDto } from "@/features/people/types/people.types";
import { createProjectWithStatuses } from "./helpers/workflow";

// Tier 4 — the people directory (ADR-0101) against a REAL Postgres: own
// organization only, active people only, search, keyset pages that neither skip
// nor repeat, and each person's role in a project.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

async function org(tag: string) {
  return prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
}

async function person(
  organizationId: string,
  name: string,
  tag: string,
  extra: { isActive?: boolean; deletedAt?: Date; orgRole?: "ADMIN" | "MEMBER" } = {},
) {
  const slug = name.toLowerCase().replace(/\s+/g, ".");
  return prisma.user.create({
    data: { organizationId, name, email: `${slug}-${tag}@example.com`, ...extra },
  });
}

const search = (actor: Actor, query: Record<string, string> = {}) =>
  PeopleService.search(actor, peopleQuerySchema.parse(query));

async function everyone(actor: Actor, query: Record<string, string> = {}): Promise<PersonDto[]> {
  const all: PersonDto[] = [];
  let cursor: string | null = null;
  do {
    const page = await search(actor, { ...query, ...(cursor ? { cursor } : {}) });
    all.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return all;
}

describe("who is listed", () => {
  it("lists only active, non-deleted people of the caller's own organization", async () => {
    const a = await org("pa");
    const b = await org("pb");
    const me = await person(a.id, "Me Myself", "pa");
    await person(a.id, "Priya Shah", "pa");
    await person(a.id, "Gone Person", "pa", { isActive: false });
    await person(a.id, "Deleted Person", "pa", { deletedAt: new Date() });
    await person(b.id, "Priya Other", "pb");
    const actor: Actor = { userId: me.id, orgRole: "MEMBER", organizationId: a.id };

    const page = await search(actor);
    expect(page.items.map((p) => p.name)).toEqual(["Me Myself", "Priya Shah"]);
    expect(page.nextCursor).toBeNull();
    expect((await search(actor, { q: "priya" })).items.map((p) => p.name)).toEqual(["Priya Shah"]);
    expect((await search(actor, { q: "gone" })).items).toEqual([]);
  });

  it("returns directory fields only — no role, status or sign-in data", async () => {
    const a = await org("pf");
    const me = await person(a.id, "Admin Person", "pf", { orgRole: "ADMIN" });
    const actor: Actor = { userId: me.id, orgRole: "ADMIN", organizationId: a.id };
    const [row] = (await search(actor)).items;
    expect(Object.keys(row!).sort()).toEqual(["avatarUrl", "email", "id", "name", "projectRole", "team"]);
  });
});

describe("search", () => {
  it("matches any part of the name or the email, ignoring case", async () => {
    const a = await org("ps");
    const me = await person(a.id, "Arin Yadav", "ps");
    await person(a.id, "Priya Shah", "ps");
    await person(a.id, "Rahul Mehta", "ps");
    const actor: Actor = { userId: me.id, orgRole: "MEMBER", organizationId: a.id };

    expect((await search(actor, { q: "SHA" })).items.map((p) => p.name)).toEqual(["Priya Shah"]);
    expect((await search(actor, { q: "rahul.me" })).items.map((p) => p.name)).toEqual(["Rahul Mehta"]);
    expect((await search(actor, { q: "a" })).items.map((p) => p.name)).toEqual([
      "Arin Yadav",
      "Priya Shah",
      "Rahul Mehta",
    ]);
    // A full address that belongs to no one finds no one.
    expect((await search(actor, { q: "nobody-ps@example.com" })).items).toEqual([]);
  });

  it("treats %, _ and \\ as plain characters, not wildcards (SEC-7)", async () => {
    const a = await org("pw");
    const me = await person(a.id, "Arin Yadav", "pw");
    await prisma.user.create({ data: { organizationId: a.id, name: "Ann 100% Sure", email: "ann-pw@example.com" } });
    await prisma.user.create({ data: { organizationId: a.id, name: "Bo_b", email: "bo-pw@example.com" } });
    await prisma.user.create({ data: { organizationId: a.id, name: "Boxb", email: "boxb-pw@example.com" } });
    await prisma.user.create({ data: { organizationId: a.id, name: "Back\\Slash", email: "bs-pw@example.com" } });
    const actor: Actor = { userId: me.id, orgRole: "MEMBER", organizationId: a.id };

    const names = async (q: string) => (await search(actor, { q })).items.map((p) => p.name);
    expect(await names("%")).toEqual(["Ann 100% Sure"]);
    expect(await names("o_b")).toEqual(["Bo_b"]);
    expect(await names("_")).toEqual(["Bo_b"]);
    expect(await names("\\")).toEqual(["Back\\Slash"]);
  });
});

describe("pagination", () => {
  it("walks every person once, in name order, even when names repeat across a page boundary", async () => {
    const a = await org("pp");
    const me = await person(a.id, "Zed Last", "pp");
    for (let i = 0; i < 7; i += 1) {
      await prisma.user.create({
        data: { organizationId: a.id, name: "Sam Same", email: `sam${i}-pp@example.com` },
      });
    }
    await person(a.id, "Abe First", "pp");
    const actor: Actor = { userId: me.id, orgRole: "MEMBER", organizationId: a.id };

    const first = await search(actor, { limit: "3" });
    expect(first.items).toHaveLength(3);
    expect(first.nextCursor).toBe(first.items[2]!.id);

    const all = await everyone(actor, { limit: "3" });
    expect(all).toHaveLength(9);
    expect(new Set(all.map((p) => p.id)).size).toBe(9);
    expect(all[0]!.name).toBe("Abe First");
    expect(all[8]!.name).toBe("Zed Last");
    const names = all.map((p) => p.name);
    expect(names).toEqual([...names].sort());
  });

  it("neither skips nor repeats anyone when the last person on a page is deactivated before the next", async () => {
    const a = await org("pk");
    const me = await person(a.id, "Zed Me", "pk");
    const [, a2] = [
      await person(a.id, "A1", "pk"),
      await person(a.id, "A2", "pk"),
      await person(a.id, "A3", "pk"),
      await person(a.id, "A4", "pk"),
    ];
    const actor: Actor = { userId: me.id, orgRole: "MEMBER", organizationId: a.id };

    const first = await search(actor, { limit: "2" });
    expect(first.items.map((p) => p.name)).toEqual(["A1", "A2"]);
    expect(first.nextCursor).toBe(a2!.id);
    await prisma.user.update({ where: { id: a2!.id }, data: { isActive: false } });

    const second = await search(actor, { limit: "2", cursor: first.nextCursor! });
    expect(second.items.map((p) => p.name)).toEqual(["A3", "A4"]);
    await prisma.user.update({ where: { id: a2!.id }, data: { deletedAt: new Date() } });
    expect((await search(actor, { limit: "2", cursor: first.nextCursor! })).items.map((p) => p.name)).toEqual([
      "A3",
      "A4",
    ]);
  });

  it("refuses another organization's id as a cursor", async () => {
    const a = await org("pc");
    const b = await org("pd");
    const me = await person(a.id, "Me", "pc");
    const stranger = await person(b.id, "Stranger", "pd");
    const actor: Actor = { userId: me.id, orgRole: "MEMBER", organizationId: a.id };
    await expect(search(actor, { cursor: stranger.id })).rejects.toThrow(/expired/);
  });
});

describe("project and team context", () => {
  it("gives each person their live role in the project, and 404s a project elsewhere", async () => {
    const a = await org("pr");
    const b = await org("pr2");
    const lead = await person(a.id, "Lead Person", "pr");
    const viewer = await person(a.id, "Viewer Person", "pr");
    const removed = await person(a.id, "Removed Person", "pr");
    await person(a.id, "Outside Person", "pr");
    const project = await createProjectWithStatuses({ data: { organizationId: a.id, key: "PR", name: "PR" } });
    const foreign = await createProjectWithStatuses({ data: { organizationId: b.id, key: "PRX", name: "PRX" } });
    await prisma.projectMember.createMany({
      data: [
        { projectId: project.id, userId: lead.id, role: "LEAD" },
        { projectId: project.id, userId: viewer.id, role: "VIEWER" },
        { projectId: project.id, userId: removed.id, role: "MEMBER", deletedAt: new Date() },
      ],
    });
    const actor: Actor = { userId: lead.id, orgRole: "MEMBER", organizationId: a.id };

    const roles = Object.fromEntries(
      (await search(actor, { projectId: project.id })).items.map((p) => [p.name, p.projectRole]),
    );
    expect(roles).toEqual({
      "Lead Person": "LEAD",
      "Outside Person": null,
      "Removed Person": null,
      "Viewer Person": "VIEWER",
    });
    // Without a project nobody carries a role.
    expect((await search(actor)).items.every((p) => p.projectRole === null)).toBe(true);
    await expect(search(actor, { projectId: foreign.id })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("shows each person's current team, and none once that team is deleted", async () => {
    const a = await org("pt");
    const admin = await person(a.id, "Admin", "pt", { orgRole: "ADMIN" });
    const u1 = await person(a.id, "One", "pt");
    const adminActor: Actor = { userId: admin.id, orgRole: "ADMIN", organizationId: a.id };
    const alpha = await TeamService.create(adminActor, { name: "Alpha" });
    const beta = await TeamService.create(adminActor, { name: "Beta" });
    await TeamService.addMember(adminActor, alpha.id, u1.id);
    await TeamService.addMember(adminActor, beta.id, admin.id);

    const byName = async () => new Map((await search(adminActor)).items.map((p) => [p.name, p.team]));
    expect((await byName()).get("One")).toEqual({ id: alpha.id, name: "Alpha" });
    expect((await byName()).get("Admin")).toEqual({ id: beta.id, name: "Beta" });

    await TeamService.remove(adminActor, beta.id);
    expect((await byName()).get("Admin")).toBeNull();
  });
});
