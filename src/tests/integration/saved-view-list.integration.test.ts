import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/shared/lib/db";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import { GET as getViews } from "@/app/api/saved-views/route";
import type { Actor } from "@/shared/types/actor";
import type { SavedViewListDto } from "@/features/saved-views/types/saved-view.types";

// Integration — real Postgres. The workspace's saved views read a page at a
// time (22_saved_views BR-16a, FILT-29): GET /saved-views for the View all
// dialog, the panel's own pages with their counts. Searched by name with `%`
// and `_` literal (SEC-7); only views the caller may open (BR-4).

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
  const person = async (name: string) => {
    const user = await prisma.user.create({ data: { organizationId: org.id, email: `${tag}-${name}@x.com`, name } });
    const actor: Actor = { userId: user.id, orgRole: "MEMBER", organizationId: org.id };
    return actor;
  };
  return { org, person };
}

async function views(
  owner: Actor,
  list: { name: string; visibility?: "PRIVATE" | "SHARED"; filter?: object }[],
) {
  const made = [];
  for (const v of list) {
    made.push(
      await prisma.savedView.create({
        data: {
          organizationId: owner.organizationId,
          ownerId: owner.userId,
          name: v.name,
          filter: v.filter ?? {},
          visibility: v.visibility ?? "PRIVATE",
          createdBy: owner.userId,
        },
      }),
    );
  }
  return made;
}

async function read(actor: Actor, qs = ""): Promise<{ status: number; body: SavedViewListDto }> {
  session.actor = actor;
  const res = await getViews(new NextRequest(`http://localhost/api/saved-views${qs}`));
  return { status: res.status, body: (await res.json()) as SavedViewListDto };
}

const names = (body: { views: { name: string }[] }) => body.views.map((v) => v.name);

describe("GET /saved-views (BR-16a, FILT-29)", () => {
  it("lists my views and shared ones by name, paged, with the total", async () => {
    const { person } = await seedOrg("sv1");
    const me = await person("Me");
    const priya = await person("Priya");
    await views(me, [{ name: "charlie" }, { name: "alpha", visibility: "SHARED" }]);
    await views(priya, [{ name: "bravo", visibility: "SHARED" }, { name: "secret" }]);
    const [gone] = await views(me, [{ name: "deleted" }]);
    await prisma.savedView.update({ where: { id: gone!.id }, data: { deletedAt: new Date() } });

    const all = await read(me);
    expect(all.status).toBe(200);
    expect(names(all.body)).toEqual(["alpha", "bravo", "charlie"]);
    expect(all.body).toMatchObject({ hasMore: false, total: 3 });

    const page = await read(me, "?take=2");
    expect(names(page.body)).toEqual(["alpha", "bravo"]);
    expect(page.body).toMatchObject({ hasMore: true, total: 3 });
  });

  it("searches any part of the name, any case, with LIKE wildcards taken literally", async () => {
    const { person } = await seedOrg("sv2");
    const me = await person("Me");
    await views(me, [{ name: "My bugs" }, { name: "bugs_open" }, { name: "100% done" }, { name: "Due soon" }]);

    const bugs = await read(me, "?q=BUG");
    expect(names(bugs.body).sort()).toEqual(["My bugs", "bugs_open"]);
    expect(bugs.body.total).toBe(2);
    expect(names((await read(me, "?q=%25")).body)).toEqual(["100% done"]);
    expect(names((await read(me, "?q=_")).body)).toEqual(["bugs_open"]);
    expect((await read(me, "?q=nothing")).body).toMatchObject({ views: [], total: 0, hasMore: false });
  });

  it("is scoped to the caller's organization", async () => {
    const { person } = await seedOrg("sv3");
    const me = await person("Me");
    await views(me, [{ name: "ours" }]);
    const stranger = await (await seedOrg("sv3x")).person("Stranger");
    await views(stranger, [{ name: "ours too", visibility: "SHARED" }]);
    expect(names((await read(me)).body)).toEqual(["ours"]);
    expect((await read(me, "?q=ours")).body.total).toBe(1);
  });

  it("names the ids in the page's filters, as the page does (BR-14c)", async () => {
    const { org, person } = await seedOrg("sv4");
    const me = await person("Me");
    const label = await prisma.label.create({ data: { organizationId: org.id, name: "backend", color: "#2563EB" } });
    await views(me, [{ name: "Backend work", filter: { labelIds: [label.id], assigneeId: me.userId } }]);
    const res = await read(me);
    expect(res.body.names.labels).toEqual({ [label.id]: "backend" });
    expect(res.body.names.people).toEqual({ [me.userId]: "Me" });
  });

  it("refuses a bad query", async () => {
    const me = await (await seedOrg("sv5")).person("Me");
    expect((await read(me, "?take=0")).status).toBe(422);
    expect((await read(me, "?take=101")).status).toBe(422);
    expect((await read(me, `?q=${"x".repeat(81)}`)).status).toBe(422);
    expect((await read(me, "?q=a%00b")).status).toBe(422);
    const tooMany = Array.from({ length: 21 }, (_, i) => `id${i}`).join(",");
    expect((await read(me, `?ids=${tooMany}`)).status).toBe(422);
  });

  it("names the asked-for ids after the page, only views the caller may open (FILT-32)", async () => {
    const { person } = await seedOrg("sv6");
    const me = await person("Me");
    const priya = await person("Priya");
    const [, , late] = await views(me, [{ name: "alpha" }, { name: "bravo" }, { name: "zulu" }]);
    const [privateTheirs] = await views(priya, [{ name: "priya private" }]);
    const [sharedTheirs] = await views(priya, [{ name: "priya shared", visibility: "SHARED" }]);
    const stranger = await (await seedOrg("sv6x")).person("Stranger");
    const [foreign] = await views(stranger, [{ name: "foreign", visibility: "SHARED" }]);

    const page = await read(me, `?take=1&ids=${late!.id},${privateTheirs!.id},${foreign!.id}`);
    expect(page.status).toBe(200);
    // The chosen view follows the page; another's private view and another
    // organization's are not named, and neither count is touched.
    expect(names(page.body)).toEqual(["alpha", "zulu"]);
    expect(page.body).toMatchObject({ hasMore: true, total: 4 });

    // An id already on the page isn't listed twice; a search still names it.
    expect(names((await read(me, `?ids=${sharedTheirs!.id}`)).body)).toEqual(["alpha", "bravo", "priya shared", "zulu"]);
    expect(names((await read(me, `?q=alp&ids=${late!.id}`)).body)).toEqual(["alpha", "zulu"]);
  });

  it("reads a dashboard's views by id, as far as the caller may open them (FILT-32)", async () => {
    const { person } = await seedOrg("sv7");
    const me = await person("Me");
    const priya = await person("Priya");
    const [mine] = await views(me, [{ name: "mine" }]);
    const [theirs] = await views(priya, [{ name: "theirs" }]);
    const found = await SavedViewService.visibleByIds(me, [mine!.id, theirs!.id, "no-such-view"]);
    expect(found.map((v) => v.name)).toEqual(["mine"]);
    expect(await SavedViewService.visibleByIds(me, [])).toEqual([]);
  });
});

describe("SavedViewService.page: the panel's lists (BR-16a)", () => {
  it("splits my views from others' shared ones, each with its count", async () => {
    const { person } = await seedOrg("sv6");
    const me = await person("Me");
    const priya = await person("Priya");
    await views(
      me,
      Array.from({ length: 10 }, (_, i) => ({ name: `mine ${i}`, visibility: i % 2 ? ("SHARED" as const) : ("PRIVATE" as const) })),
    );
    await views(priya, [
      { name: "p shared 1", visibility: "SHARED" },
      { name: "p shared 2", visibility: "SHARED" },
      { name: "p private" },
    ]);

    const mine = await SavedViewService.page(me, { owner: "mine", take: 8 });
    expect(mine.views).toHaveLength(8);
    expect(mine).toMatchObject({ hasMore: true, total: 10 });
    expect(mine.views.every((v) => v.owner.id === me.userId)).toBe(true);

    const shared = await SavedViewService.page(me, { owner: "shared", take: 5 });
    expect(names(shared)).toEqual(["p shared 1", "p shared 2"]);
    expect(shared).toMatchObject({ hasMore: false, total: 2 });

    // Priya sees my shared ones, never my private ones.
    expect((await SavedViewService.page(priya, { owner: "shared" })).total).toBe(5);
  });
});
