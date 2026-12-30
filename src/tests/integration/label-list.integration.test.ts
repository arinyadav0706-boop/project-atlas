import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/shared/lib/db";
import { LabelService } from "@/features/labels/services/label.service";
import { GET as getLabels } from "@/app/api/labels/route";
import type { Actor } from "@/shared/types/actor";
import type { LabelListDto } from "@/features/labels/types/label.types";

// Integration — real Postgres. GET /labels as the label pickers and Label
// filters read it (17_labels BR-9, FILT-29): a first page by name, searched
// on the server, `%` and `_` literal (SEC-7), the exact match and the chosen
// ids always listed, nothing from another organization.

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
  const user = await prisma.user.create({ data: { organizationId: org.id, email: `${tag}@x.com`, name: tag } });
  const actor: Actor = { userId: user.id, orgRole: "MEMBER", organizationId: org.id };
  return { org, actor };
}

async function labels(organizationId: string, names: string[]) {
  const made = [];
  for (const name of names) {
    made.push(await prisma.label.create({ data: { organizationId, name, color: "#2563EB" }, select: { id: true, name: true, color: true } }));
  }
  return made;
}

async function read(actor: Actor, qs = ""): Promise<{ status: number; body: LabelListDto }> {
  session.actor = actor;
  const res = await getLabels(new NextRequest(`http://localhost/api/labels${qs}`));
  return { status: res.status, body: (await res.json()) as LabelListDto };
}

const names = (body: LabelListDto) => body.items.map((l) => l.name);

describe("GET /labels (17_labels BR-9, FILT-29)", () => {
  it("returns live labels by name, and says when the page was cut", async () => {
    const { org, actor } = await seedOrg("ll1");
    await labels(org.id, ["charlie", "alpha", "bravo"]);
    const [gone] = await labels(org.id, ["deleted"]);
    await prisma.label.update({ where: { id: gone!.id }, data: { deletedAt: new Date() } });

    const all = await read(actor);
    expect(all.status).toBe(200);
    expect(names(all.body)).toEqual(["alpha", "bravo", "charlie"]);
    expect(all.body).toMatchObject({ hasMore: false, canCreate: true, canManage: false });

    const page = await read(actor, "?take=2");
    expect(names(page.body)).toEqual(["alpha", "bravo"]);
    expect(page.body.hasMore).toBe(true);
  });

  it("searches any part of the name, any case, with LIKE wildcards taken literally", async () => {
    const { org, actor } = await seedOrg("ll2");
    await labels(org.id, ["Payments", "pay_later", "100% done", "payroll", "search"]);

    // Sorted here: where "Payments" sorts against "pay_later" is the collation's call.
    expect(names((await read(actor, "?q=PAY")).body).sort()).toEqual(["Payments", "pay_later", "payroll"]);
    // SEC-7: "%" and "_" are characters, not "anything".
    expect(names((await read(actor, "?q=%25")).body)).toEqual(["100% done"]);
    expect(names((await read(actor, "?q=_")).body)).toEqual(["pay_later"]);
    expect(names((await read(actor, "?q=y_l")).body)).toEqual(["pay_later"]);
    expect((await read(actor, "?q=nothing")).body.items).toEqual([]);
  });

  it("lists the label named exactly what was typed even past the cut (BR-3)", async () => {
    const { org, actor } = await seedOrg("ll3");
    await labels(org.id, ["a-bug", "b-bug", "bug"]);
    const res = await read(actor, "?q=BUG&take=1");
    expect(names(res.body)).toEqual(["a-bug", "bug"]);
    expect(res.body.hasMore).toBe(true);
    // Once, when the page already holds it.
    expect(names((await read(actor, "?q=BUG")).body)).toEqual(["a-bug", "b-bug", "bug"]);
  });

  it("names the chosen ids after the page, once, whatever the words", async () => {
    const { org, actor } = await seedOrg("ll4");
    const [a, , z] = await labels(org.id, ["alpha", "mid", "zulu"]);
    const res = await read(actor, `?take=1&ids=${z!.id},${a!.id}`);
    expect(names(res.body)).toEqual(["alpha", "zulu"]);
    expect(res.body.hasMore).toBe(true);
    expect(names((await read(actor, `?q=mid&ids=${z!.id}`)).body)).toEqual(["mid", "zulu"]);
  });

  it("is scoped to the caller's organization", async () => {
    const { org, actor } = await seedOrg("ll5");
    await labels(org.id, ["ours"]);
    const stranger = await seedOrg("ll5x");
    const [theirs] = await labels(stranger.org.id, ["theirs", "ours too"]);
    expect(names((await read(actor)).body)).toEqual(["ours"]);
    expect(names((await read(actor, "?q=ours")).body)).toEqual(["ours"]);
    // Their label's id asked of our organization names nothing; nor does their exact name.
    expect(names((await read(actor, `?ids=${theirs!.id}`)).body)).toEqual(["ours"]);
    expect((await read(actor, "?q=theirs")).body.items).toEqual([]);
  });

  it("refuses a bad query", async () => {
    const { actor } = await seedOrg("ll6");
    expect((await read(actor, "?take=0")).status).toBe(422);
    expect((await read(actor, "?take=101")).status).toBe(422);
    expect((await read(actor, `?q=${"x".repeat(51)}`)).status).toBe(422);
    expect((await read(actor, "?q=a%00b")).status).toBe(422);
    const tooMany = Array.from({ length: 51 }, (_, i) => `id${i}`).join(",");
    expect((await read(actor, `?ids=${tooMany}`)).status).toBe(422);
  });

  it("leaves the full list to the Settings table, a page at a time with a count (BR-10, FILT-32)", async () => {
    const { org, actor } = await seedOrg("ll7");
    await labels(org.id, Array.from({ length: 55 }, (_, i) => `label ${String(i).padStart(2, "0")}`));
    expect((await read(actor)).body.items).toHaveLength(50);

    const first = await LabelService.table(actor);
    expect(first.items.map((l) => l.name)).toEqual(Array.from({ length: 10 }, (_, i) => `label 0${i}`));
    expect(first).toMatchObject({ total: 55, page: 1, pageSize: 10, q: "" });

    const last = await LabelService.table(actor, { page: 3, pageSize: 25 });
    expect(last.items.map((l) => l.name)).toEqual(["label 50", "label 51", "label 52", "label 53", "label 54"]);
    // Past the last page reads the last.
    const past = await LabelService.table(actor, { page: 99, pageSize: 50 });
    expect(past.page).toBe(2);
    expect(past.items).toHaveLength(5);

    expect(await LabelService.count(actor)).toBe(55);
  });

  it("searches the Settings table by name with % and _ literal, in the caller's organization (SEC-7)", async () => {
    const { org, actor } = await seedOrg("ll8");
    await labels(org.id, ["50% done", "500 done", "a_b", "axb", "Alpha"]);
    const stranger = await seedOrg("ll8x");
    await labels(stranger.org.id, ["alpha theirs"]);

    const pct = await LabelService.table(actor, { q: "%" });
    expect(pct.items.map((l) => l.name)).toEqual(["50% done"]);
    expect(pct.total).toBe(1);
    expect((await LabelService.table(actor, { q: "_" })).items.map((l) => l.name)).toEqual(["a_b"]);
    const alpha = await LabelService.table(actor, { q: "ALPHA" });
    expect(alpha.items.map((l) => l.name)).toEqual(["Alpha"]);
    expect(alpha.q).toBe("ALPHA");
    expect(await LabelService.count(actor)).toBe(5);
  });

  it("names labels by id for the automation rules, only live ones of the organization (BR-9)", async () => {
    const { org, actor } = await seedOrg("ll9");
    const [a, gone] = await labels(org.id, ["kept", "gone"]);
    await prisma.label.update({ where: { id: gone!.id }, data: { deletedAt: new Date() } });
    const stranger = await seedOrg("ll9x");
    const [theirs] = await labels(stranger.org.id, ["theirs"]);

    const named = await LabelService.named(actor, [a!.id, gone!.id, theirs!.id, a!.id]);
    expect(named.map((l) => l.name)).toEqual(["kept"]);
    expect(await LabelService.named(actor, [])).toEqual([]);
  });
});
