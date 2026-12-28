import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { DeliveryService } from "@/features/reports/services/delivery.service";
import { DeliveryRepository } from "@/features/reports/repositories/delivery.repository";
import { ReportService } from "@/features/reports/services/report.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import { deliveryIssuesHref } from "@/features/reports/lib/delivery";
import { readListQuery } from "@/features/issues/lib/issue-list-query";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";
import type { Actor } from "@/shared/types/actor";
import type { CycleTimeData } from "@/features/reports/types/report.types";
import type { StatusCategoryDto } from "@/features/workflow/types/workflow.types";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Integration — real Postgres. Throughput, cycle time and the status rollup
// (12_Metrics §5, §13; 11_reports BR-10; ADR-0092), with history written by
// the code that really writes it, and every number checked against the list
// it opens.

const DAY = 86_400_000;

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}

let counter = 0;

async function org(tag: string) {
  const o = await prisma.organization.create({ data: { name: `Org ${tag}`, domain: `${tag}.example.com` } });
  const lead = await prisma.user.create({ data: { organizationId: o.id, email: `${tag}-lead@x.com`, name: `Lead ${tag}` } });
  const actor: Actor = { userId: lead.id, orgRole: "MEMBER", organizationId: o.id };
  return { org: o, lead, actor };
}

async function project(organizationId: string, leadId: string, key: string, status: "ACTIVE" | "ARCHIVED" = "ACTIVE") {
  const p = await createProjectWithStatuses({ data: { organizationId, key, name: `P ${key}`, createdBy: leadId, status } });
  await prisma.projectMember.create({ data: { projectId: p.id, userId: leadId, role: "LEAD" } });
  return p;
}

async function user(organizationId: string, name: string) {
  return prisma.user.create({ data: { organizationId, email: `${name}-${++counter}@x.com`, name } });
}

async function issue(projectId: string, reporterId: string, assigneeId: string | null = null) {
  counter += 1;
  return prisma.issue.create({
    data: {
      projectId,
      key: `K-${counter}`,
      type: "TASK",
      title: `Issue ${counter}`,
      status: "TODO",
      statusId: await statusFor(projectId, "TODO"),
      priority: "MEDIUM",
      reporterId,
      assigneeId,
      rank: `r-${counter}`,
    },
    select: { id: true },
  });
}

/** Moves an issue through `path` with the real transition, then dates each move `daysAgo`. */
async function history(actor: Actor, projectId: string, issueId: string, path: [StatusCategoryDto, number][]) {
  let { version } = await prisma.issue.findUniqueOrThrow({ where: { id: issueId }, select: { version: true } });
  for (const [category] of path) {
    ({ version } = await IssueService.transition(actor, issueId, await statusFor(projectId, category), version));
  }
  const rows = await prisma.auditLog.findMany({
    where: { entityId: issueId, action: "ISSUE_STATUS_CHANGED" },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  expect(rows).toHaveLength(path.length);
  for (const [i, row] of rows.entries()) {
    await prisma.auditLog.update({ where: { id: row.id }, data: { createdAt: new Date(Date.now() - path[i]![1] * DAY) } });
  }
  // The resolution date is stamped "now" by the transition; it belongs to the
  // last move into Done, which the rows above just backdated.
  const lastDone = path.findLastIndex(([c], i) => c === "DONE" && (i === 0 || path[i - 1]![0] !== "DONE"));
  await prisma.issue.updateMany({
    where: { id: issueId, status: "DONE" },
    data: { resolvedAt: new Date(Date.now() - path[lastDone]![1] * DAY) },
  });
}

/** How many issues the project Issues page lists for an href the Delivery page built. */
async function projectListCount(actor: Actor, href: string): Promise<number> {
  const url = new URL(href, "http://x");
  const projectId = url.pathname.split("/")[2]!;
  const { filter } = readListQuery(url.searchParams);
  const page = await IssueService.list(actor, projectId, { filter, take: 100 });
  // The page's header: the sum of its group totals, which must be its rows.
  const header = Object.values(page.statusCounts).reduce((a, b) => a + b, 0);
  expect(page.items).toHaveLength(header);
  return header;
}

beforeEach(reset);
afterAll(() => prisma.$disconnect());

describe("cycle time: first In Progress → last move into Done, Done now (12_Metrics §5)", () => {
  it("measures a reopened-and-redone issue to its latest finish, and drops one reopened since (audit scenarios A and B)", async () => {
    const { org: o, lead, actor } = await org("ct");
    const p = await project(o.id, lead.id, "CT");
    // A: In Progress 60 days ago, Done 50 days ago, reopened, Done again 5 days ago.
    const a = await issue(p.id, lead.id);
    await history(actor, p.id, a.id, [["IN_PROGRESS", 60], ["DONE", 50], ["IN_PROGRESS", 49], ["DONE", 5]]);
    // B: Done 10 days ago, reopened, open today.
    const b = await issue(p.id, lead.id);
    await history(actor, p.id, b.id, [["IN_PROGRESS", 12], ["DONE", 10], ["IN_PROGRESS", 3]]);

    const card = (await ReportService.runReport(actor, p.id, "cycle-time")).data as CycleTimeData;
    expect(card).toMatchObject({ sampleSize: 1, doneCount: 1, averageDays: 55, medianDays: 55, p85Days: 55 });

    const delivery = await DeliveryService.get(actor, { weeks: 12 });
    expect(delivery.cycleTime).toMatchObject({ sampleSize: 1, doneCount: 1, medianDays: 55 });
    // Throughput counts A once, in the week of its latest finish, not 50 days ago.
    expect(delivery.throughput.total).toBe(1);
    const fiveDaysAgo = new Date(Date.now() - 5 * DAY).toISOString().slice(0, 10);
    const week = delivery.weeks.find((w) => w.completed === 1)!;
    expect(week.start <= fiveDaysAgo && fiveDaysAgo <= week.end).toBe(true);
    // B is open work, in progress.
    expect(delivery.totals).toMatchObject({ IN_PROGRESS: 1, open: 1, done: 1 });
  });

  it("opens exactly the window's finished issues from the card's ⋯ (RP-5)", async () => {
    const { org: o, lead, actor } = await org("ln");
    const p = await project(o.id, lead.id, "LN");
    const inside = await issue(p.id, lead.id);
    await history(actor, p.id, inside.id, [["IN_PROGRESS", 4], ["DONE", 2]]);
    const straight = await issue(p.id, lead.id);
    await history(actor, p.id, straight.id, [["DONE", 3]]);
    const outside = await issue(p.id, lead.id);
    await history(actor, p.id, outside.id, [["IN_PROGRESS", 50], ["DONE", 40]]);

    const card = (await ReportService.runReport(actor, p.id, "cycle-time")).data as CycleTimeData;
    expect(card).toMatchObject({ doneCount: 2, sampleSize: 1, averageDays: 2 });
    const href = `/projects/${p.id}/issues?completedFrom=${card.completedFrom}&completedTo=${card.completedTo}`;
    expect(await projectListCount(actor, href)).toBe(card.doneCount);
  });
});

describe("the Delivery page (11_reports BR-10)", () => {
  async function world() {
    const { org: o, lead, actor } = await org("dv");
    const parent = await prisma.team.create({ data: { organizationId: o.id, name: "Engineering" } });
    const child = await prisma.team.create({ data: { organizationId: o.id, name: "Mobile", parentTeamId: parent.id } });
    const eng = await user(o.id, "Eng");
    const mob = await user(o.id, "Mob");
    const loner = await user(o.id, "Loner");
    await prisma.teamMembership.createMany({ data: [{ teamId: parent.id, userId: eng.id }, { teamId: child.id, userId: mob.id }] });

    const mine = await project(o.id, lead.id, "MINE");
    // A project the viewer is not a member of: still counted (Arin, 2026-12-27).
    const other = await project(o.id, eng.id, "OTHER");
    const archived = await project(o.id, lead.id, "ARCH", "ARCHIVED");

    await issue(mine.id, lead.id, eng.id); // To do, Engineering
    await issue(mine.id, lead.id, mob.id); // To do, Mobile
    await issue(other.id, lead.id, loner.id); // To do, no team
    await issue(other.id, lead.id, null); // To do, unassigned
    const done = await issue(other.id, lead.id, mob.id);
    await history({ ...actor, userId: eng.id }, other.id, done.id, [["IN_PROGRESS", 6], ["DONE", 2]]);
    await issue(archived.id, lead.id, eng.id); // archived: never counted

    // Another organization's work is invisible.
    const elsewhere = await org("zz");
    const theirs = await project(elsewhere.org.id, elsewhere.lead.id, "ZZ");
    await issue(theirs.id, elsewhere.lead.id, null);

    return { o, actor, parent, child, mine, other, archived };
  }

  it("counts every active project for any member", async () => {
    const { actor, mine, other } = await world();
    const data = await DeliveryService.get(actor, { weeks: 4 });
    expect(data.projects.map((p) => p.key).sort()).toEqual(["MINE", "OTHER"]);
    expect(data.totals).toEqual({ TODO: 4, IN_PROGRESS: 0, IN_REVIEW: 0, open: 4, done: 1 });
    expect(data.byProject.map((p) => [p.id, p.open, p.done])).toEqual([
      [mine.id, 2, 0],
      [other.id, 2, 1],
    ].sort((a, b) => (b[1] as number) - (a[1] as number) || (b[2] as number) - (a[2] as number)));
    // The same numbers for an org admin: the scope is the organization's, not the caller's.
    const admin = await DeliveryService.get({ ...actor, orgRole: "ADMIN" }, { weeks: 4 });
    expect(admin.totals).toEqual(data.totals);
  });

  it("rolls up by the assignee's team, sub-teams under their parent, with No team and Unassigned rows", async () => {
    const { actor, parent, child } = await world();
    const data = await DeliveryService.get(actor, { weeks: 4 });
    expect(data.byTeam.map((t) => [t.name, t.depth, t.open, t.done])).toEqual([
      ["Engineering", 0, 1, 0],
      ["Mobile", 1, 1, 1],
      ["No team", 0, 1, 0],
      ["Unassigned", 0, 1, 0],
    ]);
    const sum = (key: "open" | "done") => data.byTeam.reduce((s, t) => s + t[key], 0);
    expect(sum("open")).toBe(data.totals.open);
    expect(sum("done")).toBe(data.totals.done);

    // The team filter is the issue list's: direct members only.
    const engOnly = await DeliveryService.get(actor, { weeks: 4, teamId: parent.id });
    expect(engOnly.totals).toMatchObject({ open: 1, done: 0 });
    expect(engOnly.byTeam.map((t) => t.name)).toEqual(["Engineering"]);
    const mobile = await DeliveryService.get(actor, { weeks: 4, teamId: child.id });
    expect(mobile.totals).toMatchObject({ open: 1, done: 1 });
    expect(mobile.throughput.total).toBe(1);
  });

  // RP-21 (ADR-0098): the viewer is a member of MINE only, not of OTHER, and
  // every cross-project list still holds exactly its number.
  it("every number opens a list holding exactly what it counts, for a member of only some projects", async () => {
    const { actor, other, child } = await world();
    const viewer: Actor = actor;
    const data = await DeliveryService.get(viewer, { weeks: 4 });
    const scope = data.filters;
    const range = { kind: "completed" as const, from: data.range.from, to: data.range.to };

    // A project row's cells open that project's own list.
    const row = data.byProject.find((p) => p.id === other.id)!;
    expect(await projectListCount(viewer, deliveryIssuesHref(scope, { kind: "status", status: "TODO" }, { projectId: other.id })!)).toBe(row.TODO);
    expect(await projectListCount(viewer, deliveryIssuesHref(scope, range, { projectId: other.id })!)).toBe(row.done);

    // Across projects: the Issues workspace, under the same filter — the
    // list's own total and the view panel's count both.
    const count = async (href: string) => {
      const filter = parseIssueFilter(new URL(href, "http://x").searchParams);
      expect(filter.scope).toBe("all");
      const [panel] = await SavedViewService.countFilters(viewer, [filter]);
      const list = await SavedViewService.queryIssues(viewer, filter, undefined, { take: 100 });
      expect(list.items).toHaveLength(list.totalCount);
      expect(panel!.count).toBe(list.totalCount);
      return list.totalCount;
    };
    expect(await count(deliveryIssuesHref(scope, range)!)).toBe(data.throughput.total);
    expect(await count(deliveryIssuesHref(scope, { kind: "open" })!)).toBe(data.totals.open);
    const mobile = data.byTeam.find((t) => t.id === child.id)!;
    expect(await count(deliveryIssuesHref(scope, { kind: "open" }, { team: { kind: "TEAM", teamId: child.id } })!)).toBe(mobile.open);
    const unassigned = data.byTeam.find((t) => t.kind === "UNASSIGNED")!;
    expect(await count(deliveryIssuesHref(scope, { kind: "open" }, { team: { kind: "UNASSIGNED" } })!)).toBe(unassigned.open);
    // RP-22: No team opens its list too, and that list holds its number.
    const noTeam = data.byTeam.find((t) => t.kind === "NO_TEAM")!;
    expect(noTeam.open).toBe(1);
    expect(await count(deliveryIssuesHref(scope, { kind: "open" }, { team: { kind: "NO_TEAM" } }))).toBe(noTeam.open);
    expect(await count(deliveryIssuesHref(scope, range, { team: { kind: "NO_TEAM" } }))).toBe(noTeam.done);
    for (const week of data.weeks) {
      expect(await count(deliveryIssuesHref(scope, { kind: "completed", from: week.start, to: week.end })!)).toBe(week.completed);
    }
  });

  it("counts a deactivated member's work under no team, as the team's list does (ADR-0096 §3)", async () => {
    const { actor, child } = await world();
    const mob = await prisma.teamMembership.findFirstOrThrow({ where: { teamId: child.id }, select: { userId: true } });
    await prisma.user.update({ where: { id: mob.userId }, data: { isActive: false } });

    const data = await DeliveryService.get(actor, { weeks: 4 });
    expect(data.byTeam.find((t) => t.id === child.id)).toMatchObject({ open: 0, done: 0 });
    expect(data.byTeam.find((t) => t.kind === "NO_TEAM")).toMatchObject({ open: 2, done: 1 });
    const filter = parseIssueFilter(
      new URL(deliveryIssuesHref(data.filters, { kind: "open" }, { team: { kind: "TEAM", teamId: child.id } })!, "http://x").searchParams,
    );
    expect((await SavedViewService.queryIssues(actor, filter)).totalCount).toBe(0);
    expect((await DeliveryService.get(actor, { weeks: 4, teamId: child.id })).totals).toMatchObject({ open: 0, done: 0 });

    // RP-22: the No team list is what No team counts, the deactivated
    // person's work included.
    const listed = async (href: string) =>
      (await SavedViewService.queryIssues(actor, parseIssueFilter(new URL(href, "http://x").searchParams))).totalCount;
    const range = { kind: "completed" as const, from: data.range.from, to: data.range.to };
    expect(await listed(deliveryIssuesHref(data.filters, { kind: "open" }, { team: { kind: "NO_TEAM" } }))).toBe(2);
    expect(await listed(deliveryIssuesHref(data.filters, range, { team: { kind: "NO_TEAM" } }))).toBe(1);
  });

  it("counts a deleted team's members under No team, and its list agrees (RP-22)", async () => {
    const { actor, parent, mine } = await world();
    await prisma.team.update({ where: { id: parent.id }, data: { deletedAt: new Date() } });

    const data = await DeliveryService.get(actor, { weeks: 4 });
    const noTeam = data.byTeam.find((t) => t.kind === "NO_TEAM")!;
    expect(noTeam).toMatchObject({ open: 2, done: 0 });
    const filter = parseIssueFilter(
      new URL(deliveryIssuesHref(data.filters, { kind: "open" }, { team: { kind: "NO_TEAM" } }), "http://x").searchParams,
    );
    expect(filter).toMatchObject({ noTeam: true, openOnly: true, scope: "all" });
    expect((await SavedViewService.queryIssues(actor, filter, undefined, { take: 100 })).totalCount).toBe(noTeam.open);

    // Inside one project, its own Issues page holds the project's share.
    const inMine = await DeliveryService.get(actor, { weeks: 4, projectId: mine.id });
    const mineNoTeam = inMine.byTeam.find((t) => t.kind === "NO_TEAM")!;
    const href = deliveryIssuesHref(inMine.filters, { kind: "open" }, { team: { kind: "NO_TEAM" } });
    expect(href).toBe(`/projects/${mine.id}/issues?openOnly=true&noTeam=true`);
    expect(await projectListCount(actor, href)).toBe(mineNoTeam.open);
    expect(mineNoTeam.open).toBe(1);
  });

  it("drops a filter that names an archived project or another organization's team", async () => {
    const { actor, archived } = await world();
    const foreignTeam = await prisma.team.create({
      data: { organizationId: (await prisma.organization.findFirstOrThrow({ where: { name: "Org zz" } })).id, name: "Theirs" },
    });
    const data = await DeliveryService.get(actor, { weeks: 4, projectId: archived.id, teamId: foreignTeam.id });
    expect(data.filters).toEqual({ projectId: null, teamId: null });
    expect(data.totals.open).toBe(4);
  });

  it("narrows to one project", async () => {
    const { actor, mine } = await world();
    const data = await DeliveryService.get(actor, { weeks: 4, projectId: mine.id });
    expect(data.filters.projectId).toBe(mine.id);
    expect(data.totals).toMatchObject({ open: 2, done: 0 });
  });
});

describe("the finished window is the same instants in any session time zone", () => {
  // `resolvedAt` is a `timestamp` (UTC wall clock); the window arrives as
  // Dates. Compared raw, Postgres reads the column in the session's zone, so a
  // server defaulting to Asia/Kolkata moved every week boundary by 5½ hours.
  it("finds an issue finished at 12:00 UTC in [11:00, 13:00) and not in [06:00, 07:00)", async () => {
    const { org: o, lead } = await org("tz");
    const p = await project(o.id, lead.id, "TZ");
    const { id } = await issue(p.id, lead.id);
    await prisma.issue.update({
      where: { id },
      data: { status: "DONE", statusId: await statusFor(p.id, "DONE"), resolvedAt: new Date("2026-12-10T12:00:00Z") },
    });
    const scope = { kind: "project" as const, projectId: p.id };
    const db = (await prisma.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`)[0]!.db;
    try {
      for (const zone of ["Asia/Kolkata", "UTC", "America/New_York"]) {
        await prisma.$executeRawUnsafe(`ALTER DATABASE "${db}" SET timezone TO '${zone}'`);
        // A new session picks the database's setting up.
        await prisma.$disconnect();
        const session = await prisma.$queryRaw<{ tz: string }[]>`SELECT current_setting('TimeZone') AS tz`;
        expect(session[0]?.tz).toBe(zone);
        const hit = await DeliveryRepository.finishedIssues(scope, new Date("2026-12-10T11:00:00Z"), new Date("2026-12-10T13:00:00Z"));
        expect(hit.map((r) => r.resolvedAt.toISOString())).toEqual(["2026-12-10T12:00:00.000Z"]);
        const shifted = await DeliveryRepository.finishedIssues(scope, new Date("2026-12-10T06:00:00Z"), new Date("2026-12-10T07:00:00Z"));
        expect(shifted).toEqual([]);
      }
    } finally {
      await prisma.$executeRawUnsafe(`ALTER DATABASE "${db}" RESET timezone`);
      await prisma.$disconnect();
    }
  });
});
