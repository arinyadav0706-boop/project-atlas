import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { issueFilterWhere } from "@/features/issues/repositories/issue-filter.repository";
import { IssueService } from "@/features/issues/services/issue.service";
import { addDays, startOfDay } from "@/shared/lib/day";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// "What's due today, and by whom?" against real Postgres (04_issues BR-19..21):
// the due-today and start-day filters, the Issues page grouped by assignee
// and priority, the start date at creation, and the writes inline edit sends.

const NOW = new Date("2026-12-16T09:30:00.000Z");

beforeEach(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
});
afterAll(() => prisma.$disconnect());

async function seed() {
  const org = await prisma.organization.create({ data: { name: "Daily", domain: "daily.example.com" } });
  const person = (name: string) =>
    prisma.user.create({ data: { organizationId: org.id, email: `${name.toLowerCase()}@daily.example.com`, name } });
  const [lead, asha, ravi, viewer] = await Promise.all([person("Lead"), person("Asha"), person("Ravi"), person("Viewer")]);
  const project = await createProjectWithStatuses({ data: { organizationId: org.id, key: "DAY", name: "Daily" } });
  await prisma.projectMember.createMany({
    data: [
      { projectId: project.id, userId: lead.id, role: "LEAD" },
      { projectId: project.id, userId: asha.id, role: "MEMBER" },
      { projectId: project.id, userId: ravi.id, role: "MEMBER" },
      { projectId: project.id, userId: viewer.id, role: "VIEWER" },
    ],
  });
  let n = 0;
  const issue = async (data: {
    title?: string;
    due?: Date | null;
    start?: Date | null;
    status?: "TODO" | "DONE";
    assigneeId?: string | null;
    priority?: "HIGH" | "MEDIUM" | "LOW";
  }) => {
    n += 1;
    return prisma.issue.create({
      data: {
        title: data.title ?? `Issue ${n}`,
        type: "TASK",
        status: data.status ?? "TODO",
        statusId: await statusFor(project.id, data.status ?? "TODO"),
        projectId: project.id,
        key: `DAY-${n}`,
        dueDate: data.due ?? null,
        startDate: data.start ?? null,
        assigneeId: data.assigneeId ?? null,
        priority: data.priority ?? "MEDIUM",
        reporterId: lead.id,
        rank: `r${String(n).padStart(4, "0")}`,
      },
    });
  };
  const actor = (userId: string): Actor => ({ userId, orgRole: "MEMBER", organizationId: org.id });
  const titles = async (filter: IssueFilter) =>
    (
      await prisma.issue.findMany({
        // The service sets the org's today (ADR-0095); UTC here, as no policy.
        where: issueFilterWhere({ projectIds: [project.id] }, { today: NOW.toISOString().slice(0, 10), ...filter }),
        select: { title: true },
        orderBy: { rank: "asc" },
      })
    ).map((row) => row.title);
  return { project, lead, asha, ravi, viewer, issue, actor, titles };
}

describe("due today and start days (BR-19, BR-20)", () => {
  it("answers due today in every status, and leaves yesterday to Overdue", async () => {
    const s = await seed();
    await s.issue({ title: "today", due: new Date("2026-12-16T00:00:00Z") });
    await s.issue({ title: "today, done", due: new Date("2026-12-16T00:00:00Z"), status: "DONE" });
    await s.issue({ title: "yesterday", due: new Date("2026-12-15T00:00:00Z") });
    await s.issue({ title: "tomorrow", due: new Date("2026-12-17T00:00:00Z") });
    await s.issue({ title: "no date" });

    expect(await s.titles({ due: "TODAY" })).toEqual(["today", "today, done"]);
    expect(await s.titles({ due: "TODAY", openOnly: true })).toEqual(["today"]);
    expect(await s.titles({ due: "OVERDUE" })).toEqual(["yesterday"]);
  });

  it("answers started today and a start range, never matching an issue with no start", async () => {
    const s = await seed();
    await s.issue({ title: "started today", start: new Date("2026-12-16T00:00:00Z") });
    await s.issue({ title: "started Monday", start: new Date("2026-12-14T00:00:00Z") });
    await s.issue({ title: "no start" });

    expect(await s.titles({ startFrom: "2026-12-16", startTo: "2026-12-16" })).toEqual(["started today"]);
    expect(await s.titles({ startFrom: "2026-12-14", startTo: "2026-12-20" })).toEqual([
      "started today",
      "started Monday",
    ]);
    expect(await s.titles({ startTo: "2026-12-15" })).toEqual(["started Monday"]);
  });
});

describe("the Issues page grouped by assignee and priority (BR-19)", () => {
  it("answers due today, by whom: most-loaded first, Unassigned last, each with its first page", async () => {
    const s = await seed();
    const today = startOfDay(new Date());
    await s.issue({ title: "A1", due: today, assigneeId: s.asha.id });
    await s.issue({ title: "A2", due: today, assigneeId: s.asha.id });
    await s.issue({ title: "R1", due: today, assigneeId: s.ravi.id });
    await s.issue({ title: "nobody", due: today });
    await s.issue({ title: "R tomorrow", due: addDays(today, 1), assigneeId: s.ravi.id });
    await s.issue({ title: "A done", due: today, assigneeId: s.asha.id, status: "DONE" });

    const page = await IssueService.listGroupedBy(s.actor(s.lead.id), s.project.id, {
      by: "assignee",
      filter: { due: "TODAY", openOnly: true },
      take: 1,
    });

    expect(page.by).toBe("assignee");
    expect(page.more).toBe(0);
    expect(page.groups.map((g) => [g.key, g.total])).toEqual([
      [s.asha.id, 2],
      [s.ravi.id, 1],
      [null, 1],
    ]);
    // One row per group at take=1, and a cursor where there is more.
    expect(page.groups[0]!.items).toHaveLength(1);
    expect(page.groups[0]!.nextCursor).not.toBeNull();
    expect(page.groups[2]!.items.map((i) => i.title)).toEqual(["nobody"]);
  });

  it("reads the next batch of groups after the first, in order, and the arrows cross the batch edge (FILT-14, FILT-11)", async () => {
    const s = await seed();
    const org = await prisma.project.findUniqueOrThrow({ where: { id: s.project.id }, select: { organizationId: true } });
    // MAX_KEYED_GROUPS + 3 people: the first 30 hold two issues, the rest one.
    // Ties go by id, and ids made one after another sort in that order.
    const people = [];
    for (let i = 0; i < 33; i++) {
      people.push(
        await prisma.user.create({
          data: { organizationId: org.organizationId, email: `p${i}@daily.example.com`, name: `P${String(i).padStart(2, "0")}` },
        }),
      );
    }
    for (const [i, person] of people.entries()) {
      for (let k = 0; k < (i < 30 ? 2 : 1); k++) await s.issue({ title: `${person.name}-${k}`, assigneeId: person.id });
    }
    await s.issue({ title: "nobody" });
    const lead = s.actor(s.lead.id);
    const first = await IssueService.listGroupedBy(lead, s.project.id, { by: "assignee" });
    expect(first.groups).toHaveLength(30);
    expect(first).toMatchObject({ more: 4, total: 30 * 2 + 3 + 1 });
    const next = await IssueService.listGroupedBy(lead, s.project.id, { by: "assignee", groupOffset: 30 });
    expect(next.groups.map((g) => g.key)).toEqual([people[30]!.id, people[31]!.id, people[32]!.id, null]);
    expect(next).toMatchObject({ more: 0, total: first.total });
    // The order "Show more groups" draws is the order the arrows walk: the
    // last row of the first batch steps into the first row of the next.
    const lastOfFirst = first.groups.at(-1)!.items.at(-1)!;
    const arrows = await IssueService.neighbours(lead, s.project.id, lastOfFirst.id, {
      filter: {},
      sort: "RANK",
      group: "assignee",
    });
    expect(arrows.nextId).toBe(next.groups[0]!.items[0]!.id);
  });

  it("groups by priority, most urgent first, and narrows to one workflow status", async () => {
    const s = await seed();
    await s.issue({ title: "low", priority: "LOW" });
    await s.issue({ title: "high", priority: "HIGH" });
    await s.issue({ title: "high done", priority: "HIGH", status: "DONE" });

    const all = await IssueService.listGroupedBy(s.actor(s.lead.id), s.project.id, { by: "priority" });
    expect(all.groups.map((g) => [g.key, g.total])).toEqual([
      ["HIGH", 2],
      ["LOW", 1],
    ]);

    const todo = await statusFor(s.project.id, "TODO");
    const open = await IssueService.listGroupedBy(s.actor(s.lead.id), s.project.id, {
      by: "priority",
      statusId: todo,
    });
    expect(open.groups.map((g) => [g.key, g.total])).toEqual([
      ["HIGH", 1],
      ["LOW", 1],
    ]);
  });
});

describe("start date at creation (BR-20)", () => {
  it("saves the start day with the issue and shows it on the list row", async () => {
    const s = await seed();
    const created = await IssueService.create(s.actor(s.lead.id), s.project.id, {
      type: "TASK",
      title: "Planned",
      priority: "MEDIUM",
      startDate: "2026-12-16T00:00:00.000Z",
      dueDate: "2026-12-18T00:00:00.000Z",
    });
    expect(created.startDate).toBe("2026-12-16");
    const page = await IssueService.list(s.actor(s.lead.id), s.project.id, {});
    expect(page.items.find((i) => i.id === created.id)?.startDate).toBe("2026-12-16");
  });

  it("refuses a start after the due date", async () => {
    const s = await seed();
    await expect(
      IssueService.create(s.actor(s.lead.id), s.project.id, {
        type: "TASK",
        title: "Backwards",
        priority: "MEDIUM",
        startDate: "2026-12-19T00:00:00.000Z",
        dueDate: "2026-12-18T00:00:00.000Z",
      }),
    ).rejects.toThrow(/start date/);
  });
});

describe("the writes inline edit sends (BR-21)", () => {
  it("lets a member change priority and assignee with the row's version, and refuses a stale one", async () => {
    const s = await seed();
    const row = await s.issue({ title: "edit me" });
    const saved = await IssueService.update(s.actor(s.asha.id), row.id, {
      priority: "HIGH",
      expectedVersion: row.version,
    });
    expect(saved.priority).toBe("HIGH");
    expect(saved.version).toBe(row.version + 1);
    // The list's next edit carries the new version; the old one is a conflict.
    await expect(
      IssueService.update(s.actor(s.asha.id), row.id, { assigneeId: s.ravi.id, expectedVersion: row.version }),
    ).rejects.toThrow();
    const assigned = await IssueService.update(s.actor(s.asha.id), row.id, {
      assigneeId: s.ravi.id,
      expectedVersion: saved.version,
    });
    expect(assigned.assignee?.id).toBe(s.ravi.id);
  });

  it("refuses a viewer, whatever the client drew", async () => {
    const s = await seed();
    const row = await s.issue({ title: "read only" });
    await expect(
      IssueService.update(s.actor(s.viewer.id), row.id, { priority: "HIGH", expectedVersion: row.version }),
    ).rejects.toThrow();
    const todo = await statusFor(s.project.id, "DONE");
    await expect(IssueService.transition(s.actor(s.viewer.id), row.id, todo, row.version)).rejects.toThrow();
  });
});
