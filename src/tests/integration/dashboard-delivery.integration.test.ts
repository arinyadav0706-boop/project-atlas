import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/shared/lib/db";
import { DashboardService } from "@/features/dashboards/services/dashboard.service";
import { DeliveryService } from "@/features/reports/services/delivery.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { ForbiddenError, NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import type { DeliveryDto } from "@/features/reports/types/delivery.types";
import type { WidgetDataDto } from "@/features/dashboards/types/dashboard.types";
import type { StatusCategoryDto } from "@/features/workflow/types/workflow.types";
import { PUT as putWidgets } from "@/app/api/dashboards/[dashboardId]/widgets/route";
import { GET as getData } from "@/app/api/dashboards/[dashboardId]/data/route";
import { GET as getDelivery } from "@/app/api/reports/delivery/route";
import { isDeliveryWidgetType, setWidgetsSchema } from "@/features/dashboards/validation/dashboard.schemas";
import { deliveryOptionsPayload } from "@/features/dashboards/lib/delivery-widget";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Integration — real Postgres. Delivery cards on dashboards (25_dashboards
// BR-15, ADR-0097): stored in the existing enum + filter column, computed by
// DeliveryService, and equal to the Delivery page for the same options.

// The route tests call the real handlers; only the session lookup is stubbed.
const session = vi.hoisted(() => ({ actor: null as Actor | null }));
vi.mock("@/features/authentication/services/actor.service", () => {
  const current = async () => {
    if (!session.actor) throw new Error("no session");
    return session.actor;
  };
  return { requireActor: current, requireMutationActor: current };
});

const DAY = 86_400_000;
let counter = 0;

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

async function project(organizationId: string, leadId: string, key: string, status: "ACTIVE" | "ARCHIVED" = "ACTIVE") {
  const p = await createProjectWithStatuses({ data: { organizationId, key, name: `P ${key}`, createdBy: leadId, status } });
  await prisma.projectMember.create({ data: { projectId: p.id, userId: leadId, role: "LEAD" } });
  return p;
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
  for (const [i, row] of rows.entries()) {
    await prisma.auditLog.update({ where: { id: row.id }, data: { createdAt: new Date(Date.now() - path[i]![1] * DAY) } });
  }
  const lastDone = path.findLastIndex(([c], i) => c === "DONE" && (i === 0 || path[i - 1]![0] !== "DONE"));
  if (lastDone >= 0) {
    await prisma.issue.updateMany({
      where: { id: issueId, status: "DONE" },
      data: { resolvedAt: new Date(Date.now() - path[lastDone]![1] * DAY) },
    });
  }
}

/**
 * An organization with two active projects and an archived one. The owner
 * leads WEB and the archived OLD; the outsider is in no project at all.
 */
async function world() {
  const org = await prisma.organization.create({ data: { name: "Org dd", domain: "dd.example.com" } });
  const owner = await prisma.user.create({ data: { organizationId: org.id, email: "owner-dd@x.com", name: "Owner" } });
  const outsider = await prisma.user.create({ data: { organizationId: org.id, email: "out-dd@x.com", name: "Outsider" } });
  const dev = await prisma.user.create({ data: { organizationId: org.id, email: "dev-dd@x.com", name: "Dev" } });
  const team = await prisma.team.create({ data: { organizationId: org.id, name: "Mobile" } });
  await prisma.teamMembership.create({ data: { teamId: team.id, userId: dev.id } });

  const web = await project(org.id, owner.id, "WEB");
  // APP's lead is someone else: the owner isn't a member there.
  const app = await project(org.id, dev.id, "APP");
  const old = await project(org.id, owner.id, "OLD");

  const ownerActor: Actor = { userId: owner.id, orgRole: "MEMBER", organizationId: org.id };
  const devActor: Actor = { userId: dev.id, orgRole: "MEMBER", organizationId: org.id };
  const outsiderActor: Actor = { userId: outsider.id, orgRole: "MEMBER", organizationId: org.id };

  // WEB: one cycled and finished 3 days ago, one finished straight from To do,
  // one in progress, one to do.
  const a = await issue(web.id, owner.id, owner.id);
  await history(ownerActor, web.id, a.id, [["IN_PROGRESS", 6], ["DONE", 3]]);
  const b = await issue(web.id, owner.id);
  await history(ownerActor, web.id, b.id, [["DONE", 10]]);
  const c = await issue(web.id, owner.id, dev.id);
  await history(ownerActor, web.id, c.id, [["IN_PROGRESS", 1]]);
  await issue(web.id, owner.id);
  // APP: Mobile's work, finished 20 days ago after a 5-day cycle, plus open.
  const d = await issue(app.id, dev.id, dev.id);
  await history(devActor, app.id, d.id, [["IN_PROGRESS", 25], ["DONE", 20]]);
  await issue(app.id, dev.id, dev.id);
  // OLD: finished work on a project archived afterwards never counts.
  const e = await issue(old.id, owner.id, owner.id);
  await history(ownerActor, old.id, e.id, [["IN_PROGRESS", 4], ["DONE", 2]]);
  await prisma.project.update({ where: { id: old.id }, data: { status: "ARCHIVED" } });

  const dashboard = await DashboardService.create(ownerActor, { name: "Exec", visibility: "SHARED" });
  return { org, owner, outsider, dev, team, web, app, old, ownerActor, devActor, outsiderActor, dashboard };
}

type World = Awaited<ReturnType<typeof world>>;

async function addDeliveryCards(w: World) {
  return DashboardService.setWidgets(w.ownerActor, w.dashboard.id, {
    widgets: [
      { title: "Throughput", type: "THROUGHPUT", width: "MEDIUM", options: { weeks: 12, projectId: null, teamId: null } },
      { title: "Cycle time", type: "CYCLE_TIME", width: "MEDIUM", options: { weeks: 4, projectId: null, teamId: null } },
      {
        title: "By project",
        type: "DELIVERY_ROLLUP",
        width: "LARGE",
        options: { weeks: 12, projectId: null, teamId: null, groupBy: "PROJECT" },
      },
      {
        title: "Mobile by team",
        type: "DELIVERY_ROLLUP",
        width: "LARGE",
        options: { weeks: 26, projectId: null, teamId: w.team.id, groupBy: "TEAM" },
      },
      { title: "Open bugs", type: "STAT", width: "SMALL", filter: { openOnly: true } },
    ],
  });
}

function card<K extends WidgetDataDto["kind"]>(data: WidgetDataDto | undefined, kind: K): Extract<WidgetDataDto, { kind: K }> {
  if (data?.kind !== kind) throw new Error(`expected ${kind}, got ${data?.kind}`);
  return data as Extract<WidgetDataDto, { kind: K }>;
}

/** Everything but `listScope`, which is per viewer as on the Delivery page. */
function sameForEveryone(data: WidgetDataDto): unknown {
  return "listScope" in data ? { ...data, listScope: null } : data;
}

describe("delivery cards: stored in the existing enum and filter column", () => {
  it("creates and lists the three types with their options", async () => {
    const w = await world();
    const saved = await addDeliveryCards(w);
    expect(saved.widgets.map((x) => [x.type, x.options])).toEqual([
      ["THROUGHPUT", { weeks: 12, projectId: null, teamId: null, groupBy: null }],
      ["CYCLE_TIME", { weeks: 4, projectId: null, teamId: null, groupBy: null }],
      ["DELIVERY_ROLLUP", { weeks: 12, projectId: null, teamId: null, groupBy: "PROJECT" }],
      ["DELIVERY_ROLLUP", { weeks: 26, projectId: null, teamId: w.team.id, groupBy: "TEAM" }],
      ["STAT", null],
    ]);
    // The options sit in the filter column; no column was added for them.
    const rows = await prisma.dashboardWidget.findMany({ where: { dashboardId: w.dashboard.id }, orderBy: { position: "asc" } });
    expect(rows[3]!.filter).toEqual({ weeks: 26, projectId: null, teamId: w.team.id, groupBy: "TEAM" });
    expect(rows.every((r) => r.savedViewId === null)).toBe(true);
    // A reorder through the API's own reader keeps ids and options.
    const payload = [...saved.widgets].reverse().map((x) =>
      x.options && isDeliveryWidgetType(x.type)
        ? { id: x.id, title: x.title, type: x.type, width: x.width, options: deliveryOptionsPayload(x.type, x.options) }
        : { id: x.id, title: x.title, type: x.type, width: x.width, filter: x.filter },
    );
    const reordered = await DashboardService.setWidgets(w.ownerActor, w.dashboard.id, setWidgetsSchema.parse({ widgets: payload }));
    expect(reordered.widgets.map((x) => x.id)).toEqual([...saved.widgets].reverse().map((x) => x.id));
    expect(reordered.widgets.map((x) => x.options)).toEqual([...saved.widgets].reverse().map((x) => x.options));
  });
});

describe("delivery cards equal the Delivery page", () => {
  it("carries the same numbers as DeliveryService for each card's options", async () => {
    const w = await world();
    await addDeliveryCards(w);
    const now = new Date();
    const cards = await DashboardService.data(w.ownerActor, w.dashboard.id, now);
    const throughput = card(cards[0], "throughput");
    const cycle = card(cards[1], "cycleTime");
    const byProject = card(cards[2], "rollup");
    const byTeam = card(cards[3], "rollup");

    const twelve = await DeliveryService.get(w.ownerActor, { weeks: 12 }, now);
    const four = await DeliveryService.get(w.ownerActor, { weeks: 4 }, now);
    const mobile = await DeliveryService.get(w.ownerActor, { weeks: 26, teamId: w.team.id }, now);

    expect(throughput.weeks).toEqual(twelve.weeks);
    expect(throughput.throughput).toEqual(twelve.throughput);
    expect(throughput.range).toEqual(twelve.range);
    expect(cycle.weeks).toEqual(four.weeks);
    expect(cycle.cycleTime).toEqual(four.cycleTime);
    expect(byProject.rows).toEqual(twelve.byProject);
    expect(byProject.totals).toEqual(twelve.totals);
    expect(byTeam.rows).toEqual(mobile.byTeam);
    expect(byTeam.totals).toEqual(mobile.totals);
    expect(byTeam.scope).toEqual({ project: null, team: "Mobile" });

    // And the numbers are the ones this world holds: WEB 2 + APP 1 finished in
    // 12 weeks (OLD is archived), 3 open across both active projects.
    expect(twelve.throughput.total).toBe(3);
    expect(twelve.totals).toMatchObject({ open: 3, done: 3 });
    expect(four.cycleTime).toMatchObject({ doneCount: 3, sampleSize: 2 });
    expect(mobile.totals).toMatchObject({ done: 1, open: 2 });
  });

  it("matches what GET /api/reports/delivery returns for the same window and grouping", async () => {
    const w = await world();
    await addDeliveryCards(w);
    session.actor = w.ownerActor;

    const dataRes = await getData(new NextRequest(`http://test/api/dashboards/${w.dashboard.id}/data`), {
      params: Promise.resolve({ dashboardId: w.dashboard.id }),
    });
    expect(dataRes.status).toBe(200);
    const cards = (await dataRes.json()) as WidgetDataDto[];

    const page = async (q: string) => {
      const res = await getDelivery(new NextRequest(`http://test/api/reports/delivery?${q}`));
      expect(res.status).toBe(200);
      return (await res.json()) as DeliveryDto;
    };
    const twelve = await page("weeks=12");
    const mobile = await page(`weeks=26&teamId=${w.team.id}`);

    const [throughput, , byProject, byTeam] = cards;
    expect(throughput).toMatchObject({ kind: "throughput", weeks: twelve.weeks, throughput: twelve.throughput, listScope: twelve.listScope });
    expect(byProject).toMatchObject({ kind: "rollup", groupBy: "PROJECT", rows: twelve.byProject, totals: twelve.totals });
    expect(byTeam).toMatchObject({ kind: "rollup", groupBy: "TEAM", rows: mobile.byTeam, totals: mobile.totals, filters: mobile.filters });
  });

  it("narrows to one project as the page's project filter does", async () => {
    const w = await world();
    await DashboardService.setWidgets(w.ownerActor, w.dashboard.id, {
      widgets: [{ title: "APP", type: "THROUGHPUT", width: "MEDIUM", options: { weeks: 12, projectId: w.app.id, teamId: null } }],
    });
    const now = new Date();
    const [card] = await DashboardService.data(w.ownerActor, w.dashboard.id, now);
    const page = await DeliveryService.get(w.ownerActor, { weeks: 12, projectId: w.app.id }, now);
    expect(card).toMatchObject({
      kind: "throughput",
      throughput: page.throughput,
      filters: { projectId: w.app.id, teamId: null },
      scope: { project: { key: "APP", name: "P APP" }, team: null },
    });
    expect(page.throughput.total).toBe(1);
  });
});

describe("who sees delivery cards (BR-15)", () => {
  it("shows every viewer of a shared dashboard the same delivery numbers, over every active project", async () => {
    const w = await world();
    await addDeliveryCards(w);
    const now = new Date();
    const mine = await DashboardService.data(w.ownerActor, w.dashboard.id, now);
    // In no project at all, yet the delivery cards read the whole organization.
    const theirs = await DashboardService.data(w.outsiderActor, w.dashboard.id, now);
    expect(theirs.slice(0, 4).map(sameForEveryone)).toEqual(mine.slice(0, 4).map(sameForEveryone));
    expect(theirs[0]).toMatchObject({ kind: "throughput", throughput: { total: 3 } });
    // listScope differs as on the Delivery page: what each one's Issues list holds.
    expect(theirs[0]).toMatchObject({ listScope: { counted: 2, listed: 0 } });
    // The issue card beside them keeps BR-3: the outsider sees none of it.
    expect(theirs[4]).toMatchObject({ kind: "stat", count: 0, projectsInScope: 0 });
    expect(card(mine[4], "stat").projectsInScope).toBeGreaterThan(0);
  });

  it("keeps a private dashboard private, and editing to its owner", async () => {
    const w = await world();
    await addDeliveryCards(w);
    await DashboardService.update(w.ownerActor, w.dashboard.id, { visibility: "PRIVATE" });
    await expect(DashboardService.data(w.outsiderActor, w.dashboard.id)).rejects.toBeInstanceOf(NotFoundError);
    await DashboardService.update(w.ownerActor, w.dashboard.id, { visibility: "SHARED" });
    await expect(
      DashboardService.setWidgets(w.outsiderActor, w.dashboard.id, {
        widgets: [{ title: "Mine now", type: "THROUGHPUT", width: "SMALL", options: { weeks: 4, projectId: null, teamId: null } }],
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("never reaches another organization's projects", async () => {
    const w = await world();
    const other = await prisma.organization.create({ data: { name: "Other", domain: "other.example.com" } });
    const stranger = await prisma.user.create({ data: { organizationId: other.id, email: "s@other.com", name: "S" } });
    const foreign = await project(other.id, stranger.id, "FOR");
    await expect(
      DashboardService.setWidgets(w.ownerActor, w.dashboard.id, {
        widgets: [{ title: "T", type: "THROUGHPUT", width: "SMALL", options: { weeks: 4, projectId: foreign.id, teamId: null } }],
      }),
    ).rejects.toMatchObject({ name: "ValidationError" });
  });

  it("turns a card unavailable when its project is archived, instead of widening to every project", async () => {
    const w = await world();
    await DashboardService.setWidgets(w.ownerActor, w.dashboard.id, {
      widgets: [{ title: "APP", type: "CYCLE_TIME", width: "MEDIUM", options: { weeks: 12, projectId: w.app.id, teamId: null } }],
    });
    await prisma.project.update({ where: { id: w.app.id }, data: { status: "ARCHIVED" } });
    const [card] = await DashboardService.data(w.ownerActor, w.dashboard.id);
    expect(card).toMatchObject({ kind: "unavailable" });

    // The stale card doesn't block saving the dashboard around it.
    const saved = await DashboardService.get(w.ownerActor, w.dashboard.id);
    const stale = saved.widgets[0]!;
    await DashboardService.setWidgets(w.ownerActor, w.dashboard.id, {
      widgets: [
        { title: "Open", type: "STAT", width: "SMALL", filter: {} },
        { id: stale.id, title: "APP (archived)", type: "CYCLE_TIME", width: "MEDIUM", options: { weeks: 12, projectId: w.app.id, teamId: null } },
      ],
    });
    expect((await DashboardService.get(w.ownerActor, w.dashboard.id)).widgets.map((x) => x.title)).toEqual(["Open", "APP (archived)"]);
  });
});

describe("PUT /api/dashboards/{id}/widgets with delivery options", () => {
  async function put(w: World, widgets: unknown[]) {
    session.actor = w.ownerActor;
    return putWidgets(
      new NextRequest(`http://test/api/dashboards/${w.dashboard.id}/widgets`, {
        method: "PUT",
        body: JSON.stringify({ widgets }),
        headers: { "content-type": "application/json" },
      }),
      { params: Promise.resolve({ dashboardId: w.dashboard.id }) },
    );
  }

  it("saves valid options", async () => {
    const w = await world();
    const res = await put(w, [{ title: "Rollup", type: "DELIVERY_ROLLUP", width: "LARGE", options: { weeks: 4, groupBy: "TEAM" } }]);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { widgets: { options: unknown }[] };
    expect(body.widgets[0]!.options).toEqual({ weeks: 4, projectId: null, teamId: null, groupBy: "TEAM" });
  });

  it("is a 422 for invalid options, and stores nothing", async () => {
    const w = await world();
    const invalid = [
      [{ title: "T", type: "THROUGHPUT", options: { weeks: 7 } }],
      [{ title: "T", type: "THROUGHPUT", options: { weeks: 12, groupBy: "TEAM" } }],
      [{ title: "T", type: "CYCLE_TIME", options: { weeks: 12, extra: true } }],
      [{ title: "T", type: "DELIVERY_ROLLUP", options: { groupBy: "STATUS" } }],
      [{ title: "T", type: "THROUGHPUT" }],
      [{ title: "T", type: "THROUGHPUT", options: {}, filter: { type: "BUG" } }],
      [{ title: "T", type: "STAT", options: { weeks: 12 } }],
      [{ title: "T", type: "THROUGHPUT", options: { projectId: "no-such-project" } }],
      [{ title: "T", type: "DELIVERY_ROLLUP", options: { teamId: "no-such-team" } }],
    ];
    for (const widgets of invalid) {
      const res = await put(w, widgets);
      expect(res.status, JSON.stringify(widgets)).toBe(422);
    }
    expect(await prisma.dashboardWidget.count({ where: { dashboardId: w.dashboard.id } })).toBe(0);
  });
});
