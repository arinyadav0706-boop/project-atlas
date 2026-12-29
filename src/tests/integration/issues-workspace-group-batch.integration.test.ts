import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import { SavedViewRepository } from "@/features/saved-views/repositories/saved-view.repository";
import {
  MAX_KEYED_GROUPS,
  SEARCH_GROUP_BATCH,
  capKeyedGroups,
  narrowToGroup,
  orderKeyedGroups,
  type KeyedGrouping,
} from "@/features/issues/lib/issue-grouping";
import { COUNT_CAP, DEFAULT_SORT } from "@/features/saved-views/types/saved-view.types";
import type { Actor } from "@/shared/types/actor";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Integration — real Postgres. FILT-30 (a grouped search reads its groups ten
// at a time) and PERF-28 (the project count only under the count cap), checked
// against an oracle: the grouped read as it was before both changes, built
// from the same repository calls, so a small set must come out identical.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

const PEOPLE = MAX_KEYED_GROUPS + 3;

async function world() {
  const org = await prisma.organization.create({ data: { name: "Batch", domain: "batch.example.com" } });
  const people = await Promise.all(
    Array.from({ length: PEOPLE }, (_, i) =>
      prisma.user.create({ data: { organizationId: org.id, email: `p${i}@batch.example.com`, name: `Person ${i}` } }),
    ),
  );
  const lead = people[0]!;
  const projects: { id: string; key: string; todo: string }[] = [];
  for (const key of ["ALPHA", "BETA", "GAMMA"]) {
    const p = await createProjectWithStatuses({ data: { organizationId: org.id, key, name: key, createdBy: lead.id } });
    projects.push({ id: p.id, key: p.key, todo: await statusFor(p.id, "TODO") });
  }
  // Person i holds (i % 4) + 1 issues, spread over the projects; every other
  // one is a "Login" issue, so a search matches a different set of groups and
  // totals. Some are unassigned, and priorities vary.
  const priorities = ["HIGHEST", "HIGH", "MEDIUM", "LOW", "LOWEST"] as const;
  let n = 0;
  const rows = people.flatMap((person, i) =>
    Array.from({ length: (i % 4) + 1 }, (_, j) => {
      n += 1;
      const project = projects[(i + j) % projects.length]!;
      return {
        projectId: project.id,
        key: `${project.key}-${n}`,
        type: "TASK" as const,
        title: n % 2 === 0 ? `Login issue ${n}` : `Billing issue ${n}`,
        status: "TODO" as const,
        statusId: project.todo,
        priority: priorities[n % priorities.length]!,
        reporterId: lead.id,
        assigneeId: n % 7 === 0 ? null : person.id,
        rank: `r-${String(n).padStart(4, "0")}`,
        // Distinct times so the default order is total and the oracle's pages match.
        updatedAt: new Date(Date.UTC(2026, 11, 1) + n * 60_000),
      };
    }),
  );
  await prisma.issue.createMany({ data: rows });
  const actor: Actor = { userId: lead.id, orgRole: "MEMBER", organizationId: org.id } as Actor;
  return { org, actor, projects };
}

/** The grouped read before FILT-30 and PERF-28: always 30 groups, always the project count. */
async function oracle(organizationId: string, filter: IssueFilter, by: KeyedGrouping, take: number) {
  const scope = { activeProjectsOf: organizationId };
  const keyed =
    by === "assignee"
      ? (await SavedViewRepository.countByAssignee(scope, filter)).map((r) => ({ key: r.assigneeId, total: r._count._all }))
      : (await SavedViewRepository.countByPriority(scope, filter)).map((r) => ({ key: r.priority as string, total: r._count._all }));
  const { read, more } = capKeyedGroups(orderKeyedGroups(by, keyed));
  const groups = await Promise.all(
    read.map(async ({ key, total }) => {
      const rows = await SavedViewRepository.listIssues(scope, narrowToGroup(by, filter, key), DEFAULT_SORT, { take });
      const page = rows.slice(0, take);
      return { key, total, ids: page.map((r) => r.id), nextCursor: rows.length > take ? (page.at(-1)?.id ?? null) : null };
    }),
  );
  const counted = keyed.reduce((s, g) => s + g.total, 0);
  return {
    groups,
    more,
    totalCount: Math.min(counted, COUNT_CAP),
    totalCountCapped: counted > COUNT_CAP,
    projectsMatched: await SavedViewRepository.matchedProjectCount(scope, filter),
  };
}

type Grouped = Awaited<ReturnType<typeof SavedViewService.queryGroups>>;
const shape = (groups: Grouped["groups"]) =>
  groups.map((g) => ({ key: g.key, total: g.total, ids: g.items.map((i) => i.id), nextCursor: g.nextCursor }));

describe("grouped results are the same as before for small sets (FILT-30, PERF-28 oracle)", () => {
  it("without a search: one batch of 30, identical groups, pages, totals and project count", async () => {
    const w = await world();
    for (const by of ["assignee", "priority"] as const) {
      const filter: IssueFilter = { scope: "all" };
      const result = await SavedViewService.queryGroups(w.actor, filter, by, DEFAULT_SORT, { take: 2 });
      const before = await oracle(w.org.id, filter, by, 2);
      expect(shape(result.groups)).toEqual(before.groups);
      expect(result).toMatchObject({
        more: before.more,
        totalCount: before.totalCount,
        totalCountCapped: before.totalCountCapped,
        projectsMatched: before.projectsMatched,
      });
    }
  });

  it("with a search: batches of ten that join up to the same groups in the same order", async () => {
    const w = await world();
    const filter: IssueFilter = { scope: "all", search: "login" };
    const before = await oracle(w.org.id, filter, "assignee", 2);
    expect(before.groups.length).toBeGreaterThan(SEARCH_GROUP_BATCH);

    const batches: Grouped[] = [];
    let offset = 0;
    for (;;) {
      const batch = await SavedViewService.queryGroups(w.actor, filter, "assignee", DEFAULT_SORT, { take: 2, groupOffset: offset });
      batches.push(batch);
      offset += batch.groups.length;
      if (batch.more === 0) break;
    }
    expect(batches[0]!.groups).toHaveLength(SEARCH_GROUP_BATCH);
    const joined = shape(batches.flatMap((b) => b.groups));
    // The oracle read 30 and counted the rest; the batches read them all.
    expect(joined.slice(0, before.groups.length)).toEqual(before.groups);
    expect(joined).toHaveLength(before.groups.length + before.more);
    for (const b of batches) {
      expect(b).toMatchObject({ totalCount: before.totalCount, projectsMatched: before.projectsMatched });
    }
  });

  it("the flat list's project count is unchanged under the cap", async () => {
    const w = await world();
    for (const filter of [{ scope: "all" }, { scope: "all", search: "login" }, { scope: "all", search: "zzz-nothing" }] as IssueFilter[]) {
      const flat = await SavedViewService.queryIssues(w.actor, filter);
      expect(flat.projectsMatched).toBe(await SavedViewRepository.matchedProjectCount({ activeProjectsOf: w.org.id }, filter));
    }
  });
});

describe("past the count cap the project count is not read (PERF-28)", () => {
  it("says null on the flat and grouped reads, and 1 when only one project is in scope", async () => {
    const w = await world();
    const [alpha, beta] = w.projects;
    // COUNT_CAP issues more, split over two projects: past the cap in all.
    await prisma.issue.createMany({
      data: Array.from({ length: COUNT_CAP + 1 }, (_, i) => {
        const p = i % 2 === 0 ? alpha! : beta!;
        return {
          projectId: p.id,
          key: `BULK-${i}`,
          type: "TASK" as const,
          title: `Bulk ${i}`,
          status: "TODO" as const,
          statusId: p.todo,
          priority: "MEDIUM" as const,
          reporterId: w.actor.userId,
          rank: `z-${String(i).padStart(6, "0")}`,
        };
      }),
    });
    const flat = await SavedViewService.queryIssues(w.actor, { scope: "all" });
    expect(flat).toMatchObject({ totalCountCapped: true, projectsMatched: null, projectsInScope: 3 });
    const grouped = await SavedViewService.queryGroups(w.actor, { scope: "all" }, "priority");
    expect(grouped).toMatchObject({ totalCountCapped: true, projectsMatched: null, projectsInScope: 3 });
    // Under the cap again once narrowed to a search: counted as before.
    const searched = await SavedViewService.queryIssues(w.actor, { scope: "all", search: "login" });
    expect(searched.projectsMatched).toBe(3);
    // One project in scope: every match is in it, so the answer needs no read.
    const one = await SavedViewService.queryIssues(w.actor, { scope: "all", projectIds: [alpha!.id] });
    expect(one).toMatchObject({ projectsMatched: 1, projectsInScope: 1 });
  });
});
