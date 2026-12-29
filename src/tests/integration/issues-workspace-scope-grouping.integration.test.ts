import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { ForbiddenError } from "@/shared/lib/errors";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { BulkEditService } from "@/features/bulk-edit/services/bulk-edit.service";
import { bulkEditSchema } from "@/features/bulk-edit/validation/bulk-edit.schemas";
import { createSavedViewSchema } from "@/features/saved-views/validation/saved-view.schemas";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";
import { DUE_TODAY_BY_ASSIGNEE_HREF } from "@/features/home/lib/home-links";
import { startOfDay } from "@/shared/lib/day";
import { COUNT_CAP } from "@/features/saved-views/types/saved-view.types";
import type { Actor } from "@/shared/types/actor";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Integration — real Postgres. The Issues workspace over every active project
// (RP-21, ADR-0098) and grouped by person or priority (FILT-12, ADR-0099).

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

let n = 0;

async function world() {
  const org = await prisma.organization.create({ data: { name: "Scope", domain: "scope.example.com" } });
  const user = (name: string) =>
    prisma.user.create({ data: { organizationId: org.id, email: `${name}-${++n}@x.com`, name } });
  const lead = await user("Lead");
  const viewer = await user("Viewer");
  const ana = await user("Ana");
  const ben = await user("Ben");
  const project = async (key: string, status: "ACTIVE" | "ARCHIVED" = "ACTIVE") => {
    const p = await createProjectWithStatuses({ data: { organizationId: org.id, key, name: key, status, createdBy: lead.id } });
    await prisma.projectMember.create({ data: { projectId: p.id, userId: lead.id, role: "LEAD" } });
    return p;
  };
  const mine = await project("MINE");
  const theirs = await project("THEIRS");
  const archived = await project("ARCH", "ARCHIVED");
  await prisma.projectMember.create({ data: { projectId: mine.id, userId: viewer.id, role: "MEMBER" } });

  const today = startOfDay(new Date());
  const issue = async (
    projectId: string,
    opts: { assigneeId?: string | null; due?: Date | null; status?: "TODO" | "DONE"; priority?: "HIGH" | "LOW" | "MEDIUM" } = {},
  ) => {
    n += 1;
    const status = opts.status ?? "TODO";
    return prisma.issue.create({
      data: {
        projectId,
        key: `K-${n}`,
        type: "TASK",
        title: `Issue ${n}`,
        status,
        statusId: await statusFor(projectId, status),
        priority: opts.priority ?? "MEDIUM",
        reporterId: lead.id,
        assigneeId: opts.assigneeId ?? null,
        dueDate: opts.due ?? null,
        rank: `r-${String(n).padStart(4, "0")}`,
      },
      select: { id: true, version: true, projectId: true },
    });
  };

  // Due today, open: Ana has 2 (one in each project), Ben 1, nobody 1.
  await issue(mine.id, { assigneeId: ana.id, due: today, priority: "HIGH" });
  const theirsAna = await issue(theirs.id, { assigneeId: ana.id, due: today });
  await issue(theirs.id, { assigneeId: ben.id, due: today, priority: "LOW" });
  await issue(theirs.id, { due: today });
  // Due today but finished, due tomorrow, archived: never in "due today by assignee".
  await issue(theirs.id, { assigneeId: ben.id, due: today, status: "DONE" });
  await issue(theirs.id, { assigneeId: ben.id, due: new Date(today.getTime() + 86_400_000) });
  await issue(archived.id, { assigneeId: ana.id, due: today });

  const actor = (u: { id: string }, orgRole: "ADMIN" | "MEMBER" = "MEMBER"): Actor => ({
    userId: u.id,
    orgRole,
    organizationId: org.id,
  });
  return { org, lead, viewer, ana, ben, mine, theirs, theirsAna, actor };
}

describe("scope=all lists every active project, membership still governs edits (RP-21, ADR-0098)", () => {
  it("a non-member's list holds the other project's rows, read-only, and never an archived one", async () => {
    const w = await world();
    const viewer = w.actor(w.viewer);
    const own = await SavedViewService.queryIssues(viewer, { openOnly: true });
    const all = await SavedViewService.queryIssues(viewer, { openOnly: true, scope: "all" });
    expect(own.totalCount).toBe(1); // MINE only
    expect(all.totalCount).toBe(5); // MINE + THEIRS, open; ARCH never
    expect(all.projectsInScope).toBe(2);
    expect(all.items.filter((i) => i.projectId === w.theirs.id).every((i) => i.readOnly === true)).toBe(true);
    expect(all.items.filter((i) => i.projectId === w.mine.id).every((i) => i.readOnly === undefined)).toBe(true);
    // The panel's count agrees with the list.
    const [count] = await SavedViewService.countFilters(viewer, [{ openOnly: true, scope: "all" }]);
    expect(count!.count).toBe(all.totalCount);
  });

  it("refuses a non-member's inline edit (403) and status move from that list", async () => {
    const w = await world();
    const viewer = w.actor(w.viewer);
    await expect(
      IssueService.update(viewer, w.theirsAna.id, { priority: "HIGH", expectedVersion: w.theirsAna.version }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      IssueService.transition(viewer, w.theirsAna.id, await statusFor(w.theirs.id, "IN_PROGRESS"), w.theirsAna.version),
    ).rejects.toBeInstanceOf(ForbiddenError);
    const after = await prisma.issue.findUniqueOrThrow({ where: { id: w.theirsAna.id }, select: { priority: true, status: true } });
    expect(after).toEqual({ priority: "MEDIUM", status: "TODO" });
  });

  it("fails a non-member's bulk edit row by row, without touching it", async () => {
    const w = await world();
    const viewer = w.actor(w.viewer);
    const res = await BulkEditService.apply(
      viewer,
      bulkEditSchema.parse({ issueIds: [w.theirsAna.id], changes: { priority: "HIGHEST" } }),
    );
    expect(res.updated).toBe(0);
    expect(res.failed).toBe(1);
    expect((await prisma.issue.findUniqueOrThrow({ where: { id: w.theirsAna.id } })).priority).toBe("MEDIUM");
  });
});

describe("grouped by assignee (FILT-12, ADR-0099)", () => {
  it("Home's Due today by assignee groups open work due today by person, over the viewer's projects", async () => {
    const w = await world();
    const filter = parseIssueFilter(new URL(DUE_TODAY_BY_ASSIGNEE_HREF, "http://x").searchParams);
    // The lead is in both active projects.
    const result = await SavedViewService.queryGroups(w.actor(w.lead), filter, "assignee");
    expect(result.groups.map((g) => [g.key, g.total, g.items.length])).toEqual([
      [w.ana.id, 2, 2],
      [w.ben.id, 1, 1],
      [null, 1, 1],
    ]);
    expect(result.totalCount).toBe(4);
    expect(result.groups.reduce((s, g) => s + g.total, 0)).toBe(result.totalCount);
    // The viewer is in MINE only: their groups are their slice.
    const viewer = await SavedViewService.queryGroups(w.actor(w.viewer), filter, "assignee");
    expect(viewer.groups.map((g) => [g.key, g.total])).toEqual([[w.ana.id, 1]]);
  });

  it("groups by priority, most urgent first, and pages one group over the same scope", async () => {
    const w = await world();
    const lead = w.actor(w.lead);
    const result = await SavedViewService.queryGroups(lead, { due: "TODAY", openOnly: true }, "priority", "KEY_ASC", { take: 1 });
    expect(result.groups.map((g) => [g.key, g.total])).toEqual([
      ["HIGH", 1],
      ["MEDIUM", 2],
      ["LOW", 1],
    ]);
    const medium = result.groups[1]!;
    expect(medium.items).toHaveLength(1);
    expect(medium.nextCursor).not.toBeNull();
    const next = await SavedViewService.queryGroupPage(lead, { due: "TODAY", openOnly: true }, "priority", "MEDIUM", "KEY_ASC", {
      cursor: medium.nextCursor!,
      take: 1,
    });
    expect(next.items).toHaveLength(1);
    expect(next.items[0]!.id).not.toBe(medium.items[0]!.id);
    expect(next.nextCursor).toBeNull();
  });

  it("pages the Unassigned group by its key", async () => {
    const w = await world();
    const page = await SavedViewService.queryGroupPage(w.actor(w.lead), { due: "TODAY", openOnly: true }, "assignee", "none");
    expect(page.items.map((i) => i.assignee)).toEqual([null]);
  });

  it("a non-member's report-scoped grouped list reads every active project", async () => {
    const w = await world();
    const result = await SavedViewService.queryGroups(w.actor(w.viewer), { due: "TODAY", openOnly: true, scope: "all" }, "assignee");
    expect(result.totalCount).toBe(4);
    expect(result.groups.find((g) => g.key === w.ben.id)!.items.every((i) => i.readOnly)).toBe(true);
  });
});

describe("grouping past 10,000 matches (FILT-23)", () => {
  it("groups with exact group totals that open lists of that size; the count line stays capped", async () => {
    const w = await world();
    const statusId = await statusFor(w.theirs.id, "TODO");
    // 10,005 more open issues: Ana 6,000, Ben 4,005. One insert.
    await prisma.issue.createMany({
      data: Array.from({ length: COUNT_CAP + 5 }, (_, i) => ({
        projectId: w.theirs.id,
        key: `BULK-${i}`,
        type: "TASK" as const,
        title: `Bulk ${i}`,
        status: "TODO" as const,
        statusId,
        priority: "MEDIUM" as const,
        reporterId: w.lead.id,
        assigneeId: i < 6000 ? w.ana.id : w.ben.id,
        rank: `z-${String(i).padStart(6, "0")}`,
      })),
    });
    const lead = w.actor(w.lead);
    const grouped = await SavedViewService.queryGroups(lead, { openOnly: true }, "assignee");
    expect(grouped).toMatchObject({ totalCount: COUNT_CAP, totalCountCapped: true });
    // Ana: 6,000 + her 2 due today; Ben: 4,005 + 2 open of his; nobody: 1.
    expect(grouped.groups.map((g) => [g.key, g.total])).toEqual([
      [w.ana.id, 6002],
      [w.ben.id, 4007],
      [null, 1],
    ]);
    // Each number is the list its group opens.
    for (const g of grouped.groups) {
      const filter: IssueFilter = g.key ? { openOnly: true, assigneeId: g.key } : { openOnly: true, unassigned: true };
      const [counted] = await SavedViewService.countFilters(lead, [filter]);
      expect(counted!.count).toBe(Math.min(g.total, COUNT_CAP));
    }
  });
});

describe("a saved view keeps its grouping (ADR-0099)", () => {
  it("stores, restores and clears the group, and keeps scope=all in the filter", async () => {
    const w = await world();
    const viewer = w.actor(w.viewer);
    const created = await SavedViewService.create(
      viewer,
      createSavedViewSchema.parse({ name: "Due today by whom", filter: { due: "TODAY", scope: "all" }, group: "assignee" }),
    );
    expect(created.group).toBe("assignee");
    const row = await prisma.savedView.findUniqueOrThrow({ where: { id: created.id }, select: { group: true } });
    expect(row.group).toBe("ASSIGNEE");
    const opened = await SavedViewService.get(viewer, created.id);
    expect(opened).toMatchObject({ group: "assignee", filter: { due: "TODAY", scope: "all" } });
    const cleared = await SavedViewService.update(viewer, created.id, { group: null });
    expect(cleared.group).toBeNull();
    // A view saved before this change has no group: the flat list.
    const old = await SavedViewService.create(viewer, createSavedViewSchema.parse({ name: "Old", filter: {} }));
    expect(old.group).toBeNull();
  });
});
