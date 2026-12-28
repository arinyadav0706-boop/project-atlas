import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { DashboardService } from "@/features/dashboards/services/dashboard.service";
import { sliceHref } from "@/features/dashboards/lib/slice-href";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import { issueFilterToQuery } from "@/features/issues/lib/issue-filter-query";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Tier 4 — a dashboard LIST card's order and row age against a REAL Postgres
// (ADR-0072). The column is new and nullable, and the order comes from the
// shared builder, so a mocked repository would prove nothing.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

async function seed() {
  const org = await prisma.organization.create({ data: { name: "db", domain: "db.example.com" } });
  const lead = await prisma.user.create({
    data: { organizationId: org.id, email: "lead-db@x.com", name: "lead", orgRole: "MEMBER" },
  });
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: "DB", name: "Dash" },
  });
  await prisma.projectMember.create({ data: { projectId: project.id, userId: lead.id, role: "LEAD" } });

  // Created and touched in the same order, so "oldest
  // first" and "recently updated" give opposite orders.
  for (const [i, key] of ["DB-1", "DB-2", "DB-3"].entries()) {
    await prisma.issue.create({
      data: {
        projectId: project.id,
        key,
        type: "BUG",
        title: key,
        status: "TODO",
        statusId: await statusFor(project.id, "TODO"),
        priority: "MEDIUM",
        reporterId: lead.id,
        rank: `r${i}`,
        createdAt: new Date(Date.UTC(2026, 10, 1 + i)),
        updatedAt: new Date(Date.UTC(2026, 11, 8 + i)),
      },
    });
  }
  const actor: Actor = { userId: lead.id, orgRole: "MEMBER", organizationId: org.id };
  const dashboard = await DashboardService.create(actor, { name: "Mine", visibility: "PRIVATE" });
  return { actor, dashboard, lead, org };
}

describe("Dashboard list cards (ADR-0072)", () => {
  it("stores a list card's sort and lists in it, with each row's created date", async () => {
    const s = await seed();
    await DashboardService.setWidgets(s.actor, s.dashboard.id, {
      widgets: [
        { title: "Oldest", type: "LIST", width: "SMALL", filter: {}, sort: "CREATED_ASC" },
        { title: "Latest", type: "LIST", width: "SMALL", filter: {} },
      ],
    });
    const saved = await DashboardService.get(s.actor, s.dashboard.id);
    expect(saved.widgets.map((w) => w.sort)).toEqual(["CREATED_ASC", null]);

    const [oldest, latest] = await DashboardService.data(s.actor, s.dashboard.id);
    if (oldest?.kind !== "list" || latest?.kind !== "list") throw new Error("expected lists");
    expect(oldest.items.map((r) => r.key)).toEqual(["DB-1", "DB-2", "DB-3"]);
    expect(latest.items.map((r) => r.key)).toEqual(["DB-3", "DB-2", "DB-1"]);
    expect(oldest.items[0]!.createdAt).toBe("2026-11-01T00:00:00.000Z");
  });

  it("follows a saved view's sort instead of its own", async () => {
    const s = await seed();
    const view = await prisma.savedView.create({
      data: {
        organizationId: s.org.id,
        ownerId: s.lead.id,
        name: "Newest bugs",
        filter: { type: "BUG" },
        sort: "CREATED_DESC",
        visibility: "PRIVATE",
      },
    });
    await DashboardService.setWidgets(s.actor, s.dashboard.id, {
      widgets: [
        { title: "View", type: "LIST", width: "SMALL", filter: {}, savedViewId: view.id, sort: "CREATED_ASC" },
      ],
    });
    const [data] = await DashboardService.data(s.actor, s.dashboard.id);
    if (data?.kind !== "list") throw new Error("expected a list");
    expect(data.items.map((r) => r.key)).toEqual(["DB-3", "DB-2", "DB-1"]);
    expect((await DashboardService.get(s.actor, s.dashboard.id)).widgets[0]!.sort).toBeNull();
  });
});

// DSH-3 and FILT-21: every slice opens the list it counts. Each slice's link
// is parsed as the Issues route parses it and run through the Issues
// workspace's own query; its header total must be the slice's number, for a
// card over the viewer's projects and for one that reads every active project.
describe("a breakdown slice opens the list it counts (DSH-3, FILT-21)", () => {
  async function seedReach() {
    const org = await prisma.organization.create({ data: { name: "reach", domain: "reach.example.com" } });
    const me = await prisma.user.create({
      data: { organizationId: org.id, email: "me-reach@x.com", name: "Me", orgRole: "MEMBER" },
    });
    const other = await prisma.user.create({
      data: { organizationId: org.id, email: "other-reach@x.com", name: "Other", orgRole: "MEMBER" },
    });
    const mine = await createProjectWithStatuses({ data: { organizationId: org.id, key: "MINE", name: "Mine" } });
    const theirs = await createProjectWithStatuses({ data: { organizationId: org.id, key: "THEM", name: "Theirs" } });
    const archived = await createProjectWithStatuses({
      data: { organizationId: org.id, key: "OLD", name: "Old", status: "ARCHIVED" },
    });
    await prisma.projectMember.create({ data: { projectId: mine.id, userId: me.id, role: "MEMBER" } });
    await prisma.projectMember.create({ data: { projectId: theirs.id, userId: other.id, role: "LEAD" } });
    await prisma.projectMember.create({ data: { projectId: archived.id, userId: other.id, role: "LEAD" } });

    type Row = [project: { id: string; key: string }, status: "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE", priority: "HIGH" | "LOW", assigneeId: string | null];
    const rows: Row[] = [
      [mine, "TODO", "HIGH", me.id],
      [mine, "TODO", "LOW", null],
      [mine, "IN_REVIEW", "HIGH", other.id],
      [mine, "IN_REVIEW", "LOW", me.id],
      [mine, "IN_REVIEW", "LOW", null],
      [mine, "DONE", "HIGH", me.id],
      [theirs, "IN_REVIEW", "HIGH", other.id],
      [theirs, "IN_REVIEW", "LOW", me.id],
      [theirs, "TODO", "LOW", null],
      [archived, "IN_REVIEW", "HIGH", other.id],
    ];
    for (const [i, [project, status, priority, assigneeId]] of rows.entries()) {
      await prisma.issue.create({
        data: {
          projectId: project.id,
          key: `${project.key}-${i + 1}`,
          type: "TASK",
          title: `Issue ${i + 1}`,
          status,
          statusId: await statusFor(project.id, status),
          priority,
          assigneeId,
          reporterId: other.id,
          rank: `r${i}`,
        },
      });
    }
    const actor: Actor = { userId: me.id, orgRole: "MEMBER", organizationId: org.id };
    const dashboard = await DashboardService.create(actor, { name: "Reach", visibility: "PRIVATE" });
    return { actor, dashboard };
  }

  it("agrees slice by slice, over the viewer's projects and over every active one", async () => {
    const s = await seedReach();
    await DashboardService.setWidgets(s.actor, s.dashboard.id, {
      widgets: [
        { title: "Mine open", type: "BREAKDOWN", width: "MEDIUM", filter: { openOnly: true }, breakdownBy: "STATUS" },
        { title: "All open", type: "BREAKDOWN", width: "MEDIUM", filter: { scope: "all", openOnly: true }, breakdownBy: "STATUS" },
        { title: "All by person", type: "BREAKDOWN", width: "MEDIUM", filter: { scope: "all" }, breakdownBy: "ASSIGNEE" },
        { title: "Mine by priority", type: "BREAKDOWN", width: "MEDIUM", filter: {}, breakdownBy: "PRIORITY" },
        { title: "All in review", type: "STAT", width: "SMALL", filter: { scope: "all", status: "IN_REVIEW" } },
      ],
    });
    const data = await DashboardService.data(s.actor, s.dashboard.id);
    const widgets = (await DashboardService.get(s.actor, s.dashboard.id)).widgets;

    const counts = (i: number) => {
      const d = data[i];
      if (d?.kind !== "breakdown") throw new Error("expected a breakdown");
      return Object.fromEntries(d.slices.map((x) => [x.key, x.count]));
    };
    // The archived project counts nowhere; the member's own card skips "Theirs".
    expect(counts(0)).toEqual({ TODO: 2, IN_REVIEW: 3 });
    expect(counts(1)).toEqual({ TODO: 3, IN_REVIEW: 5 });
    expect(counts(3)).toEqual({ HIGH: 3, LOW: 3 });

    let checked = 0;
    for (const [i, d] of data.entries()) {
      if (d.kind === "breakdown") {
        for (const slice of d.slices) {
          const href = sliceHref(d.filter, widgets[i]!.breakdownBy!, slice.key);
          if (!href) continue;
          const filter = parseIssueFilter(new URL(href, "http://x").searchParams);
          const list = await SavedViewService.queryIssues(s.actor, filter);
          expect({ card: widgets[i]!.title, slice: slice.key, count: list.totalCount }).toEqual({
            card: widgets[i]!.title,
            slice: slice.key,
            count: slice.count,
          });
          checked += 1;
        }
      } else if (d.kind === "stat") {
        const list = await SavedViewService.queryIssues(s.actor, parseIssueFilter(issueFilterToQuery(d.filter)));
        expect(d.count).toBe(5);
        expect(list.totalCount).toBe(d.count);
        checked += 1;
      }
    }
    expect(checked).toBe(10);
  });
});

// DSH-24 (founder decision 2026-12-28, "cards match the list"): a manager's
// card filtered to a report, and a report's bar in a breakdown by assignee,
// count what the Issues list they open counts — that person's work in a
// project the manager isn't in included (22_saved_views BR-2a) — and the card
// writes the list's MANAGEMENT_VIEW row, once a day (ADR-0096 §4).
describe("a manager's card counts what its list counts (DSH-24)", () => {
  async function seedTeam() {
    const org = await prisma.organization.create({ data: { name: "mgr", domain: "mgr.example.com" } });
    const mk = (n: string) =>
      prisma.user.create({ data: { organizationId: org.id, email: `${n}-mgr@x.com`, name: n, orgRole: "MEMBER" } });
    const [mgr, rep, peer, plain] = [await mk("mgr"), await mk("rep"), await mk("peer"), await mk("plain")];
    const squad = await prisma.team.create({ data: { organizationId: org.id, name: "Squad", managerId: mgr.id } });
    await prisma.teamMembership.create({ data: { teamId: squad.id, userId: rep.id } });
    // A: the manager, the report, a peer and a plain member. B: the report only.
    const a = await createProjectWithStatuses({ data: { organizationId: org.id, key: "MA", name: "A" } });
    const b = await createProjectWithStatuses({ data: { organizationId: org.id, key: "MB", name: "B" } });
    for (const u of [mgr, rep, peer, plain]) {
      await prisma.projectMember.create({ data: { projectId: a.id, userId: u.id, role: "MEMBER" } });
    }
    await prisma.projectMember.create({ data: { projectId: b.id, userId: rep.id, role: "MEMBER" } });
    type Row = [project: { id: string; key: string }, status: "TODO" | "DONE", assigneeId: string | null];
    const rows: Row[] = [
      [a, "TODO", rep.id],
      [a, "DONE", rep.id],
      [a, "TODO", peer.id],
      [a, "TODO", null],
      [b, "TODO", rep.id],
      [b, "TODO", rep.id],
      [b, "DONE", rep.id],
    ];
    for (const [i, [project, status, assigneeId]] of rows.entries()) {
      await prisma.issue.create({
        data: {
          projectId: project.id,
          key: `${project.key}-${i + 1}`,
          type: "TASK",
          title: `Issue ${i + 1}`,
          status,
          statusId: await statusFor(project.id, status),
          priority: "MEDIUM",
          assigneeId,
          reporterId: mgr.id,
          rank: `r${i}`,
        },
      });
    }
    const actor = (id: string): Actor => ({ userId: id, orgRole: "MEMBER", organizationId: org.id });
    return { mgr: actor(mgr.id), plain: actor(plain.id), rep, peer, squad };
  }

  async function cards(actor: Actor, repId: string, teamId: string) {
    const dashboard = await DashboardService.create(actor, { name: "Team", visibility: "PRIVATE" });
    await DashboardService.setWidgets(actor, dashboard.id, {
      widgets: [
        { title: "Report", type: "STAT", width: "SMALL", filter: { assigneeId: repId } },
        { title: "Report open", type: "LIST", width: "MEDIUM", filter: { assigneeId: repId, openOnly: true } },
        { title: "Report by status", type: "BREAKDOWN", width: "MEDIUM", filter: { assigneeId: repId }, breakdownBy: "STATUS" },
        { title: "By person", type: "BREAKDOWN", width: "MEDIUM", filter: {}, breakdownBy: "ASSIGNEE" },
        { title: "Team", type: "STAT", width: "SMALL", filter: { teamId } },
      ],
    });
    return dashboard.id;
  }

  /** Every number on the dashboard against the Issues list its link opens. */
  async function expectCardsMatchLists(actor: Actor, dashboardId: string) {
    const data = await DashboardService.data(actor, dashboardId);
    const widgets = (await DashboardService.get(actor, dashboardId)).widgets;
    const seen: Record<string, number> = {};
    for (const [i, d] of data.entries()) {
      const title = widgets[i]!.title;
      const listed = async (filter: Parameters<typeof issueFilterToQuery>[0]) =>
        (await SavedViewService.queryIssues(actor, parseIssueFilter(issueFilterToQuery(filter)))).totalCount;
      if (d.kind === "stat") {
        expect({ title, count: await listed(d.filter) }).toEqual({ title, count: d.count });
        seen[title] = d.count;
      } else if (d.kind === "list") {
        expect({ title, count: await listed(d.filter) }).toEqual({ title, count: d.total });
        seen[title] = d.total;
      } else if (d.kind === "breakdown") {
        for (const slice of d.slices) {
          const href = sliceHref(d.filter, widgets[i]!.breakdownBy!, slice.key);
          if (!href) continue;
          const list = await SavedViewService.queryIssues(actor, parseIssueFilter(new URL(href, "http://x").searchParams));
          expect({ title, slice: slice.key, count: list.totalCount }).toEqual({ title, slice: slice.key, count: slice.count });
          seen[`${title}:${slice.key}`] = slice.count;
        }
        expect({ title, total: await listed(d.filter) }).toEqual({ title, total: d.total });
      }
    }
    return seen;
  }

  it("counts a report's work in a project the manager isn't in, card and bar alike", async () => {
    const s = await seedTeam();
    const id = await cards(s.mgr, s.rep.id, s.squad.id);
    const seen = await expectCardsMatchLists(s.mgr, id);
    // Five of the report's issues: two in A, three in B (the manager isn't in B).
    expect(seen["Report"]).toBe(5);
    expect(seen["Report open"]).toBe(3);
    expect(seen[`By person:${s.rep.id}`]).toBe(5);
    expect(seen[`By person:${s.peer.id}`]).toBe(1);
    expect(seen["By person:__none__"]).toBe(1);
    expect(seen["Team"]).toBe(5);
  });

  it("gives someone who manages nobody no extra reach", async () => {
    const s = await seedTeam();
    const id = await cards(s.plain, s.rep.id, s.squad.id);
    const seen = await expectCardsMatchLists(s.plain, id);
    expect(seen["Report"]).toBe(2);
    expect(seen[`By person:${s.rep.id}`]).toBe(2);
    expect(seen["Team"]).toBe(2);
    expect(await prisma.auditLog.count({ where: { action: "MANAGEMENT_VIEW" } })).toBe(0);
  });

  it("records the list's management read once a day, however often the dashboard loads", async () => {
    const s = await seedTeam();
    const id = await cards(s.mgr, s.rep.id, s.squad.id);
    await DashboardService.data(s.mgr, id);
    await DashboardService.data(s.mgr, id);
    // The Issues list it opens shares the row: same surface, same day.
    await SavedViewService.queryIssues(s.mgr, { assigneeId: s.rep.id });
    const rows = await prisma.auditLog.findMany({ where: { action: "MANAGEMENT_VIEW" } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actorId: s.mgr.userId, entityType: "User", entityId: s.rep.id });
    expect(rows[0]!.afterData).toMatchObject({ surface: "ISSUES" });
  });
});
