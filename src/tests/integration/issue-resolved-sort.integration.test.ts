import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import { NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Recently resolved (04_issues BR-17a, FILT-3) against real Postgres: the
// order, the keyset cursor across the resolved/open boundary, the arrows, and
// that the new sort opens no new door.

beforeEach(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
});
afterAll(() => prisma.$disconnect());

const DAY = 86_400_000;
const BASE = Date.parse("2026-12-01T12:00:00.000Z");

async function seed() {
  const org = await prisma.organization.create({
    data: { name: "Resolved", domain: "resolved.example.com" },
  });
  const lead = await prisma.user.create({
    data: { organizationId: org.id, email: "lead@resolved.example.com", name: "Lead" },
  });
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: "RES", name: "Resolutions" },
  });
  await prisma.projectMember.create({
    data: { projectId: project.id, userId: lead.id, role: "LEAD" },
  });
  const [todo, done] = await Promise.all([
    statusFor(project.id, "TODO"),
    statusFor(project.id, "DONE"),
  ]);

  let n = 0;
  /** `resolvedOn` is days after Dec 1; absent means still open. */
  const issue = async (resolvedOn?: number) => {
    n += 1;
    const resolved = resolvedOn !== undefined;
    return prisma.issue.create({
      data: {
        title: `Issue ${n}`,
        type: "TASK",
        status: resolved ? "DONE" : "TODO",
        statusId: resolved ? done : todo,
        resolvedAt: resolved ? new Date(BASE + resolvedOn * DAY) : null,
        projectId: project.id,
        key: `RES-${n}`,
        priority: "MEDIUM",
        reporterId: lead.id,
        rank: `r${String(n).padStart(4, "0")}`,
      },
      select: { id: true, key: true, resolvedAt: true },
    });
  };
  const actor: Actor = { userId: lead.id, orgRole: "MEMBER", organizationId: org.id };
  return { org, project, lead, actor, issue };
}

/** Every page of the list, following `nextCursor` to the end. */
async function walk(actor: Actor, projectId: string, take: number): Promise<string[]> {
  const keys: string[] = [];
  let cursor: string | undefined;
  for (let guard = 0; guard < 100; guard += 1) {
    const page = await IssueService.list(actor, projectId, { sort: "RESOLVED_DESC", cursor, take });
    keys.push(...page.items.map((i) => i.key));
    if (!page.nextCursor) return keys;
    cursor = page.nextCursor;
  }
  throw new Error("the cursor never ran out");
}

describe("Recently resolved (04_issues BR-17a)", () => {
  it("lists the latest finish first, every open issue after every resolved one, ties by id", async () => {
    const s = await seed();
    const open1 = await s.issue();
    const old = await s.issue(1);
    const latest = await s.issue(9);
    const open2 = await s.issue();
    // Two finished in the same instant: their order is the id's, so it is stable.
    const tieA = await s.issue(5);
    const tieB = await s.issue(5);
    const [first, second] = [tieA, tieB].sort((a, b) => (a.id < b.id ? -1 : 1));
    const [openFirst, openSecond] = [open1, open2].sort((a, b) => (a.id < b.id ? -1 : 1));

    const page = await IssueService.list(s.actor, s.project.id, { sort: "RESOLVED_DESC" });
    expect(page.items.map((i) => i.key)).toEqual([
      latest.key,
      first!.key,
      second!.key,
      old.key,
      openFirst!.key,
      openSecond!.key,
    ]);
    // The row carries the instant, and nothing for the open ones.
    expect(page.items[0]!.resolvedAt).toBe(latest.resolvedAt!.toISOString());
    expect(page.items.at(-1)!.resolvedAt).toBeNull();
  });

  it("pages across the resolved/open boundary with every row exactly once", async () => {
    const s = await seed();
    // 14 resolved (some sharing an instant) and 12 open, interleaved by
    // creation, so the pages end inside the resolved run, on the boundary and
    // inside the open run.
    for (let i = 0; i < 25; i += 1) await s.issue(i % 2 === 0 ? Math.min(i, 20) : undefined);
    await s.issue(4);

    const all = (await IssueService.list(s.actor, s.project.id, { sort: "RESOLVED_DESC", take: 100 })).items;
    expect(all).toHaveLength(26);
    for (const take of [1, 4, 13, 14, 25]) {
      const keys = await walk(s.actor, s.project.id, take);
      expect(keys).toEqual(all.map((i) => i.key));
      expect(new Set(keys).size).toBe(26);
    }
    const firstOpen = all.findIndex((i) => i.resolvedAt === null);
    expect(firstOpen).toBe(14);
    expect(all.slice(firstOpen).every((i) => i.resolvedAt === null)).toBe(true);
  });

  it("walks with the arrows in the same order, across the boundary both ways", async () => {
    const s = await seed();
    await s.issue();
    await s.issue(3);
    await s.issue(7);
    await s.issue();
    const keys = (await IssueService.list(s.actor, s.project.id, { sort: "RESOLVED_DESC" })).items;

    for (let i = 0; i < keys.length; i += 1) {
      const at = await IssueService.neighbours(s.actor, s.project.id, keys[i]!.id, {
        filter: {},
        sort: "RESOLVED_DESC",
        group: "none",
      });
      expect(at.position).toBe(i + 1);
      expect(at.previousId).toBe(keys[i - 1]?.id ?? null);
      expect(at.nextId).toBe(keys[i + 1]?.id ?? null);
    }
  });

  it("is shown on the issue itself, and gone once it is reopened", async () => {
    const s = await seed();
    const finished = await s.issue(2);
    const detail = await IssueService.get(s.actor, finished.id);
    expect(detail.resolvedAt).toBe(finished.resolvedAt!.toISOString());

    const todo = await statusFor(s.project.id, "TODO");
    await IssueService.transition(s.actor, finished.id, todo, detail.version);
    expect((await IssueService.get(s.actor, finished.id)).resolvedAt).toBeNull();
  });

  it("opens no new door: another organization still can't read the project", async () => {
    const s = await seed();
    await s.issue(1);
    const other = await prisma.organization.create({
      data: { name: "Elsewhere", domain: "elsewhere.example.com" },
    });
    const stranger = await prisma.user.create({
      data: { organizationId: other.id, email: "x@elsewhere.example.com", name: "Stranger" },
    });
    const outsider: Actor = { userId: stranger.id, orgRole: "ADMIN", organizationId: other.id };
    await expect(
      IssueService.list(outsider, s.project.id, { sort: "RESOLVED_DESC" }),
    ).rejects.toBeInstanceOf(NotFoundError);

    // A colleague outside the project sees exactly what the default order shows them.
    const colleague = await prisma.user.create({
      data: { organizationId: s.org.id, email: "c@resolved.example.com", name: "Colleague" },
    });
    const peer: Actor = { userId: colleague.id, orgRole: "MEMBER", organizationId: s.org.id };
    const asResolved = await IssueService.list(peer, s.project.id, { sort: "RESOLVED_DESC" }).then(
      (p) => p.items.map((i) => i.id).sort(),
      (e: unknown) => (e as Error).constructor.name,
    );
    const asDefault = await IssueService.list(peer, s.project.id, {}).then(
      (p) => p.items.map((i) => i.id).sort(),
      (e: unknown) => (e as Error).constructor.name,
    );
    expect(asResolved).toEqual(asDefault);
  });
});
