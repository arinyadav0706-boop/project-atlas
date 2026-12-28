import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { FavoriteService } from "@/features/home/services/favorite.service";
import { ProjectDirectoryService } from "@/features/projects/services/project-directory.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { projectDirectoryQuerySchema } from "@/features/projects/validation/project.schemas";
import { ConflictError, ValidationError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Integration — real Postgres. The order, the paging and the totals of the
// Projects page are all worked out in SQL (03_projects.md BR-9).

async function seedOrg(tag = "dir") {
  const org = await prisma.organization.create({
    data: { name: "Org", domain: `${tag}.example.com` },
  });
  const person = (name: string) =>
    prisma.user.create({
      data: { organizationId: org.id, email: `${name}@${tag}.example.com`, name },
    });
  const me = await person("me");
  const actor: Actor = { userId: me.id, orgRole: "MEMBER", organizationId: org.id };
  return { org, me, actor, person };
}

/** Created a minute apart, so "newest" is never a tie unless a test wants one. */
let minute = 0;
function makeProject(
  organizationId: string,
  key: string,
  data: { name?: string; description?: string; status?: "ARCHIVED"; createdAt?: Date } = {},
) {
  minute += 1;
  return createProjectWithStatuses({
    data: {
      organizationId,
      key,
      name: `Project ${key}`,
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, minute)),
      ...data,
    },
  });
}

const opened = (userId: string, projectId: string, at: string) =>
  prisma.recentItem.create({
    data: {
      userId,
      entityType: "PROJECT",
      entityId: projectId,
      interactionType: "VIEWED",
      lastInteractedAt: new Date(at),
    },
  });

const list = (actor: Actor, query: Record<string, string> = {}) =>
  ProjectDirectoryService.list(actor, projectDirectoryQuerySchema.parse(query));
const keys = (page: { items: { key: string }[] }) => page.items.map((item) => item.key);

async function walk(actor: Actor, query: Record<string, string>) {
  const seen: string[] = [];
  let cursor: string | null = null;
  do {
    const page = await list(actor, { ...query, ...(cursor ? { cursor } : {}) });
    seen.push(...keys(page));
    cursor = page.nextCursor;
  } while (cursor && seen.length < 500);
  return seen;
}

beforeEach(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
});
afterAll(() => prisma.$disconnect());

describe("order (BR-9)", () => {
  it("puts starred first, then the ones I opened last, then the newest", async () => {
    const { org, me, actor, person } = await seedOrg();
    const p: Record<string, { id: string }> = {};
    for (const key of ["OLD", "SEEN", "JUST", "STAR", "SSEEN", "NEW"]) {
      p[key] = await makeProject(org.id, key);
    }
    await FavoriteService.starProject(actor, p.STAR!.id);
    await FavoriteService.starProject(actor, p.SSEEN!.id);
    await opened(me.id, p.SEEN!.id, "2026-03-01T00:00:00Z");
    await opened(me.id, p.JUST!.id, "2026-03-02T00:00:00Z");
    await opened(me.id, p.SSEEN!.id, "2026-02-01T00:00:00Z");

    // Somebody else's stars and visits change nothing for me.
    const other = await person("other");
    await FavoriteService.starProject({ ...actor, userId: other.id }, p.OLD!.id);
    await opened(other.id, p.OLD!.id, "2026-04-01T00:00:00Z");

    const page = await list(actor);
    expect(keys(page)).toEqual(["SSEEN", "STAR", "JUST", "SEEN", "NEW", "OLD"]);
    expect(page.items.map((i) => i.starred)).toEqual([true, true, false, false, false, false]);
  });

  it.each(["1", "2", "3", "7"])("visits every project once, %s at a time", async (take) => {
    const { org, me, actor } = await seedOrg();
    // Same creation time throughout: ties are where paging loses rows.
    const createdAt = new Date("2026-01-01T00:00:00.123Z");
    const ids: string[] = [];
    for (let i = 0; i < 11; i++) {
      ids.push((await makeProject(org.id, `K${i}`, { createdAt })).id);
    }
    for (const id of ids.slice(0, 3)) await FavoriteService.starProject(actor, id);
    for (const id of ids.slice(2, 6)) await opened(me.id, id, "2026-02-01T10:20:30.456Z");

    const all = keys(await list(actor, { take: "100" }));
    expect(all).toHaveLength(11);
    expect(await walk(actor, { take })).toEqual(all);
  });

  it("carries on from the same place when the last project is opened in between", async () => {
    const { org, me, actor } = await seedOrg();
    for (const key of ["A1", "B1", "C1", "D1"]) await makeProject(org.id, key);
    const first = await list(actor, { take: "2" });
    expect(keys(first)).toEqual(["D1", "C1"]);

    await opened(me.id, first.items[1]!.id, "2026-05-01T00:00:00Z");
    expect(keys(await list(actor, { take: "2", cursor: first.nextCursor! }))).toEqual(["B1", "A1"]);
  });

  it.each(["nonsense", Buffer.from("[1,2]").toString("base64url"), Buffer.from("null").toString("base64url")])(
    "refuses the cursor %j",
    async (cursor) => {
      const { actor } = await seedOrg();
      await expect(list(actor, { cursor })).rejects.toBeInstanceOf(ValidationError);
    },
  );
});

describe("what is in the list", () => {
  it("never shows deleted projects or another organization's", async () => {
    const { org, actor } = await seedOrg();
    const theirs = await seedOrg("other");
    await makeProject(org.id, "MINE");
    const gone = await makeProject(org.id, "GONE");
    await FavoriteService.starProject(actor, gone.id);
    await prisma.project.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });
    await makeProject(theirs.org.id, "THEIRS");

    const page = await list(actor);
    expect(keys(page)).toEqual(["MINE"]);
    expect(page).toMatchObject({ total: 1, counts: { active: 1, archived: 0, starred: 0 } });
  });

  it("searches name, key and description, and takes % and _ literally", async () => {
    const { org, actor } = await seedOrg();
    await makeProject(org.id, "PAY", { name: "Billing", description: "Cards and 100% of refunds" });
    await makeProject(org.id, "WEB", { name: "Payments site" });
    await makeProject(org.id, "OPS", { name: "Operations", description: "snake_case" });
    await makeProject(org.id, "PAY2", { name: "Old billing", status: "ARCHIVED" });

    expect(keys(await list(actor, { q: "pay" })).sort()).toEqual(["PAY", "WEB"]);
    expect(keys(await list(actor, { q: "REFUNDS" }))).toEqual(["PAY"]);
    expect(keys(await list(actor, { q: "100%" }))).toEqual(["PAY"]);
    expect(keys(await list(actor, { q: "%" }))).toEqual(["PAY"]);
    expect(keys(await list(actor, { q: "e_c" }))).toEqual(["OPS"]);
    expect(keys(await list(actor, { q: "\\" }))).toEqual([]);

    // The tabs keep counting everything; the totals follow the search.
    expect(await list(actor, { q: "pay" })).toMatchObject({
      total: 2,
      otherStatusTotal: 1,
      counts: { active: 3, archived: 1, starred: 0 },
    });
    expect(keys(await list(actor, { q: "pay", status: "ARCHIVED" }))).toEqual(["PAY2"]);
  });

  it("narrows to starred, and counts only active ones", async () => {
    const { org, actor } = await seedOrg();
    const a = await makeProject(org.id, "AA");
    await makeProject(org.id, "BB");
    const c = await makeProject(org.id, "CC", { status: "ARCHIVED" });
    await FavoriteService.starProject(actor, a.id);
    await FavoriteService.starProject(actor, c.id);

    const page = await list(actor, { starred: "true" });
    expect(keys(page)).toEqual(["AA"]);
    expect(page).toMatchObject({ total: 1, counts: { active: 2, archived: 1, starred: 1 } });
  });
});

describe("figures (metric definitions §8)", () => {
  it("counts issues by status, the active sprint, and the team, leaving out deleted ones", async () => {
    const { org, me, actor, person } = await seedOrg();
    const project = await makeProject(org.id, "FIG");
    const empty = await makeProject(org.id, "EMPTY");

    const joined = (day: number) => new Date(Date.UTC(2026, 0, day));
    const names = ["ann", "bob", "cat", "dan", "eve", "fay"];
    const people = new Map([["me", me]]);
    for (const name of names) people.set(name, await person(name));
    const member = (name: string, role: "LEAD" | "MEMBER" | "VIEWER", day: number, gone = false) =>
      prisma.projectMember.create({
        data: {
          projectId: project.id,
          userId: people.get(name)!.id,
          role,
          createdAt: joined(day),
          deletedAt: gone ? new Date() : null,
        },
      });
    await member("me", "MEMBER", 1);
    await member("ann", "VIEWER", 2);
    await member("bob", "LEAD", 3);
    await member("cat", "LEAD", 4);
    await member("dan", "MEMBER", 5);
    await member("eve", "MEMBER", 6);
    await member("fay", "LEAD", 0, true);

    const sprint = await prisma.sprint.create({
      data: { projectId: project.id, name: "Sprint 1", status: "ACTIVE" },
    });
    await prisma.sprint.create({ data: { projectId: project.id, name: "Next", status: "PLANNED" } });
    let n = 0;
    const issue = async (
      status: "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE",
      extra: { sprintId?: string; deletedAt?: Date } = {},
    ) => {
      n += 1;
      await prisma.issue.create({
        data: {
          projectId: project.id,
          key: `FIG-${n}`,
          type: "TASK",
          title: "x",
          reporterId: me.id,
          status,
          statusId: await statusFor(project.id, status),
          rank: `a${n}`,
          ...extra,
        },
      });
    };
    const inSprint = { sprintId: sprint.id };
    await issue("TODO", inSprint);
    await issue("DONE", inSprint);
    await issue("DONE", inSprint);
    await issue("DONE", { ...inSprint, deletedAt: new Date() });
    await issue("TODO");
    await issue("IN_PROGRESS");
    await issue("IN_REVIEW");
    await issue("TODO", { deletedAt: new Date() });

    const page = await list(actor);
    expect(page.items.find((i) => i.id === project.id)).toMatchObject({
      memberRole: "MEMBER",
      canManage: false,
      lead: { name: "bob" },
      leadCount: 2,
      memberCount: 6,
      members: [{ name: "bob" }, { name: "cat" }, { name: "me" }, { name: "ann" }],
      issues: { todo: 2, inProgress: 1, inReview: 1, done: 2 },
      activeSprint: { name: "Sprint 1", totalIssues: 3, doneIssues: 2, percentDone: 67 },
    });
    expect(page.items.find((i) => i.id === empty.id)).toMatchObject({
      memberRole: null,
      canManage: false,
      lead: null,
      leadCount: 0,
      memberCount: 0,
      members: [],
      issues: { todo: 0, inProgress: 0, inReview: 0, done: 0 },
      activeSprint: null,
    });

    // An admin can manage it without being made to look like a member.
    const asAdmin = await list({ ...actor, orgRole: "ADMIN" });
    expect(asAdmin.items.find((i) => i.id === empty.id)).toMatchObject({
      memberRole: null,
      canManage: true,
    });
  });
});

describe("keys (BR-10)", () => {
  it("refuses a key that is in use, and one whose project was deleted, and says which", async () => {
    const { actor } = await seedOrg();
    const first = await ProjectService.create(actor, { key: "ENG", name: "Engineering" });
    await expect(ProjectService.create(actor, { key: "ENG", name: "Again" })).rejects.toThrow(
      "ENG is already used by another project.",
    );
    await ProjectService.delete(actor, first.id);
    const reused = ProjectService.create(actor, { key: "ENG", name: "Again" });
    await expect(reused).rejects.toBeInstanceOf(ConflictError);
    await expect(reused).rejects.toThrow("ENG belonged to a project that was deleted.");
  });

  it("lets one of two people win the same key, and tells the other", async () => {
    const { actor } = await seedOrg();
    const results = await Promise.allSettled(
      [1, 2, 3].map((i) => ProjectService.create(actor, { key: "RACE", name: `Race ${i}` })),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const result of results) {
      if (result.status === "rejected") expect(result.reason).toBeInstanceOf(ConflictError);
    }
  });
});

describe("adding members by email (BR-6, 01_authentication BR-1a)", () => {
  it("never finds someone in another organization", async () => {
    const { actor } = await seedOrg("home");
    const project = await ProjectService.create(actor, { key: "OWN", name: "Own" });
    const other = await seedOrg("away");
    await other.person("outsider");

    await expect(
      ProjectService.addMember(actor, project.id, {
        email: "outsider@away.example.com",
        role: "MEMBER",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await prisma.projectMember.count({ where: { projectId: project.id } })).toBe(1);
  });

  it("finds a colleague whatever the case, and refuses case twins", async () => {
    const { org, actor, person } = await seedOrg("case");
    const project = await ProjectService.create(actor, { key: "CAS", name: "Case" });
    const bob = await person("bob");

    const added = await ProjectService.addMember(actor, project.id, {
      email: "BOB@case.example.com",
      role: "MEMBER",
    });
    expect(added.userId).toBe(bob.id);

    await person("ann");
    await prisma.user.create({
      data: { organizationId: org.id, email: "Ann@case.example.com", name: "Ann twin" },
    });
    await expect(
      ProjectService.addMember(actor, project.id, { email: "ann@case.example.com", role: "MEMBER" }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("adds a person once when two leads add them at the same moment, and tells the others", async () => {
    const { actor, person } = await seedOrg("race");
    const project = await ProjectService.create(actor, { key: "RCM", name: "Race members" });
    const cara = await person("cara");

    const results = await Promise.allSettled(
      [1, 2, 3, 4, 5].map(() =>
        ProjectService.addMember(actor, project.id, { email: "cara@race.example.com", role: "MEMBER" }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const result of results) {
      if (result.status === "rejected") {
        expect(result.reason).toBeInstanceOf(ConflictError);
        expect((result.reason as Error).message).toBe("That user is already a member of this project.");
      }
    }
    expect(await prisma.projectMember.count({ where: { projectId: project.id, userId: cara.id } })).toBe(1);
  });
});
