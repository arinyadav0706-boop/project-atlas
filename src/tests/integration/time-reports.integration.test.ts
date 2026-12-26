import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/shared/lib/db";
import { TimeReportService } from "@/features/timesheets/services/time-report.service";
import { TimeReportRepository } from "@/features/timesheets/repositories/time-report.repository";
import { UserRepository } from "@/features/authentication/repositories/user.repository";
import { NotFoundError, ValidationError } from "@/shared/lib/errors";
import {
  timeReportExportQuerySchema,
  timeReportItemsQuerySchema,
  timeReportQuerySchema,
} from "@/features/timesheets/validation/time-report.schemas";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Tier 4 — module 36 v2 (ADR-0085) against a REAL Postgres: who reports on
// whom, Approved only, reconciling groupings, Expected, the drill-down and
// the CSV exports with their audit rows.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

let rankSeq = 0;
const nextRank = () => `r${(rankSeq++).toString().padStart(5, "0")}`;

async function liveActor(userId: string): Promise<Actor> {
  const state = await UserRepository.findActorState(userId);
  if (!state) throw new Error("no user");
  return {
    userId,
    orgRole: state.orgRole,
    organizationId: state.organizationId,
    grants: state.capabilityGrants.map((g) => g.capability),
  };
}

// A past week, so every working day counts towards Expected (BR-7).
const WEEK = "2026-11-02"; // Monday
const FROM = "2026-11-02";
const TO = "2026-11-08";
const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

async function seed(tag: string) {
  const org = await prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
  await prisma.timesheetPolicy.create({
    data: { organizationId: org.id, effectiveFrom: d("2000-01-03"), timezone: "UTC", approverRelations: ["REPORTING"] },
  });
  const mk = (n: string, role: "ADMIN" | "MEMBER" = "MEMBER") =>
    prisma.user.create({ data: { organizationId: org.id, email: `${n}-${tag}@x.com`, name: n, orgRole: role } });
  const admin = await mk("admin", "ADMIN");
  const mgr = await mk("mgr");
  const ana = await mk("ana");
  const bo = await mk("bo");
  const cy = await mk("cy");
  const hr = await mk("hr");
  const squad = await prisma.team.create({ data: { organizationId: org.id, name: "Squad", managerId: mgr.id } });
  const sub = await prisma.team.create({ data: { organizationId: org.id, name: "Sub", parentTeamId: squad.id } });
  await prisma.teamMembership.createMany({
    data: [
      { teamId: squad.id, userId: ana.id },
      { teamId: squad.id, userId: bo.id },
      { teamId: sub.id, userId: cy.id },
    ],
  });
  const client = await prisma.client.create({ data: { organizationId: org.id, name: "Contoso", currency: "USD" } });
  const alpha = await createProjectWithStatuses({
    data: { organizationId: org.id, key: `A${tag}`, name: "Alpha", clientId: client.id },
  });
  const issue = await prisma.issue.create({
    data: {
      projectId: alpha.id,
      key: `A${tag}-1`,
      type: "TASK",
      title: "Build it",
      status: "TODO",
      statusId: await statusFor(alpha.id, "TODO"),
      priority: "MEDIUM",
      reporterId: admin.id,
      rank: nextRank(),
    },
  });
  const category = await prisma.activityCategory.create({ data: { organizationId: org.id, name: "Meetings" } });
  const standup = await prisma.activity.create({
    data: { organizationId: org.id, categoryId: category.id, name: "Stand-up" },
  });
  const a = {
    admin: await liveActor(admin.id),
    mgr: await liveActor(mgr.id),
    ana: await liveActor(ana.id),
    bo: await liveActor(bo.id),
    cy: await liveActor(cy.id),
    hr: await liveActor(hr.id),
  };
  return { org, admin, mgr, ana, bo, cy, hr, squad, sub, client, alpha, issue, standup, a };
}

type Seed = Awaited<ReturnType<typeof seed>>;

async function log(
  s: Seed,
  userId: string,
  date: string,
  minutes: number,
  opts: {
    kind?: "issue" | "activity";
    billable?: boolean;
    status?: "DRAFT" | "SUBMITTED" | "RETURNED" | "APPROVED";
    note?: string;
  } = {},
) {
  const policy = await prisma.timesheetPolicy.findFirstOrThrow({ where: { organizationId: s.org.id } });
  const sheet = await prisma.timesheet.upsert({
    where: { userId_periodStart: { userId, periodStart: d(WEEK) } },
    create: {
      organizationId: s.org.id,
      userId,
      periodStart: d(WEEK),
      periodEnd: d(TO),
      policyId: policy.id,
      status: opts.status ?? "DRAFT",
    },
    update: opts.status ? { status: opts.status } : {},
  });
  const issueLine = (opts.kind ?? "issue") === "issue";
  const work = issueLine
    ? { issueId: s.issue.id }
    : { activityId: s.standup.id };
  const row = await prisma.timesheetRow.create({ data: { timesheetId: sheet.id, position: 0, ...work } });
  return prisma.workLog.create({
    data: {
      organizationId: s.org.id,
      userId,
      minutes,
      workDate: d(date),
      billable: opts.billable ?? false,
      note: opts.note ?? null,
      timesheetId: sheet.id,
      timesheetRowId: row.id,
      ...work,
    },
  });
}

const q = (over: Record<string, string> = {}) => timeReportQuerySchema.parse({ from: FROM, to: TO, ...over });
const xq = (over: Record<string, string>) => timeReportExportQuerySchema.parse({ from: FROM, to: TO, ...over });

async function text(stream: ReadableStream<Uint8Array>): Promise<string> {
  // Keep the BOM: Response.text() would strip it.
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(await new Response(stream).arrayBuffer());
}

describe("scope (BR-11–BR-13)", () => {
  it("a member sees only themselves; anything wider is a 404", async () => {
    const s = await seed("s1");
    await log(s, s.ana.id, "2026-11-02", 120);
    await log(s, s.bo.id, "2026-11-02", 60);
    const r = await TimeReportService.report(s.a.ana, q());
    expect(r.scope.kind).toBe("me");
    expect(r.canSeeOthers).toBe(false);
    expect(r.teams).toEqual([]);
    expect(r.groupBy).toBe("project"); // BR-3: no Person for one person
    expect(r.totals.loggedMinutes).toBe(120);
    expect(r.person?.id).toBe(s.ana.id);
    await expect(TimeReportService.report(s.a.ana, q({ scope: "person", userId: s.bo.id }))).rejects.toBeInstanceOf(NotFoundError);
    await expect(TimeReportService.report(s.a.ana, q({ scope: "everyone" }))).rejects.toBeInstanceOf(NotFoundError);
    await expect(TimeReportService.report(s.a.ana, q({ scope: "team", teamId: s.squad.id }))).rejects.toBeInstanceOf(NotFoundError);
    await expect(TimeReportService.items(s.a.ana, timeReportItemsQuerySchema.parse({ userId: s.bo.id, from: FROM, to: TO }))).rejects.toBeInstanceOf(NotFoundError);
  });

  it("a manager sees their team and its descendants, never themselves, and nobody else", async () => {
    const s = await seed("s2");
    await log(s, s.mgr.id, "2026-11-02", 300);
    await log(s, s.cy.id, "2026-11-03", 90);
    await log(s, s.hr.id, "2026-11-03", 45);
    const r = await TimeReportService.report(s.a.mgr, q());
    expect(r.scope).toMatchObject({ kind: "team", teamId: s.squad.id, label: "Squad · includes Sub", people: 3 });
    expect(r.groupBy).toBe("person");
    expect(r.groups.items.map((g) => g.label).sort()).toEqual(["ana", "bo", "cy"]);
    expect(r.totals.loggedMinutes).toBe(90);
    expect(r.everyone).toBe(false);

    // The sub-team alone.
    const sub = await TimeReportService.report(s.a.mgr, q({ scope: "team", teamId: s.sub.id }));
    expect(sub.groups.items.map((g) => g.label)).toEqual(["cy"]);

    // Drill into cy (descendant) — fine; hr is out of scope; so is everyone.
    const cy = await TimeReportService.report(s.a.mgr, q({ scope: "person", userId: s.cy.id }));
    expect(cy.person?.name).toBe("cy");
    expect(cy.totals.loggedMinutes).toBe(90);
    expect(cy.weeks).toHaveLength(1);
    await expect(TimeReportService.report(s.a.mgr, q({ scope: "person", userId: s.hr.id }))).rejects.toBeInstanceOf(NotFoundError);
    await expect(TimeReportService.report(s.a.mgr, q({ scope: "everyone" }))).rejects.toBeInstanceOf(NotFoundError);

    // Their own time is still theirs to see.
    const me = await TimeReportService.report(s.a.mgr, q({ scope: "me" }));
    expect(me.totals.loggedMinutes).toBe(300);

    // Opening cy's time is a management read: one row however often it's
    // opened that day, and none for the team roll-ups or for their own time
    // (ADR-0096 §4). The refused hr never got that far.
    await TimeReportService.report(s.a.mgr, q({ scope: "person", userId: s.cy.id }));
    const views = await prisma.auditLog.findMany({ where: { action: "MANAGEMENT_VIEW" } });
    expect(views.map((v) => [v.actorId, v.entityId, v.afterData])).toEqual([
      [s.mgr.id, s.cy.id, { surface: "TIME_REPORT" }],
    ]);
  });

  it("a VIEW_TIME_REPORTS holder sees everyone; another organization's ids are 404", async () => {
    const s = await seed("s3");
    await prisma.userCapabilityGrant.create({
      data: { organizationId: s.org.id, userId: s.hr.id, capability: "VIEW_TIME_REPORTS", createdBy: s.admin.id },
    });
    const hr = await liveActor(s.hr.id);
    await log(s, s.mgr.id, "2026-11-02", 300);
    await log(s, s.hr.id, "2026-11-02", 30);
    const r = await TimeReportService.report(hr, q());
    expect(r.scope.kind).toBe("everyone");
    expect(r.scope.people).toBe(6);
    expect(r.totals.loggedMinutes).toBe(330);
    expect(r.teams.map((t) => t.name)).toEqual(["Squad", "Sub"]);

    const other = await seed("s3b");
    await expect(TimeReportService.report(hr, q({ scope: "person", userId: other.ana.id }))).rejects.toBeInstanceOf(NotFoundError);
    await expect(TimeReportService.report(hr, q({ scope: "team", teamId: other.squad.id }))).rejects.toBeInstanceOf(NotFoundError);
    await expect(TimeReportService.report(hr, q({ projectId: other.alpha.id }))).rejects.toBeInstanceOf(NotFoundError);
    await expect(TimeReportService.report(other.a.admin, q({ scope: "person", userId: s.ana.id }))).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("numbers (BR-2–BR-8)", () => {
  it("Approved only counts APPROVED weeks; totals reconcile across every grouping", async () => {
    const s = await seed("n1");
    await log(s, s.ana.id, "2026-11-02", 240, { billable: true, status: "APPROVED" });
    await log(s, s.ana.id, "2026-11-03", 60, { kind: "activity" });
    await log(s, s.bo.id, "2026-11-04", 180, { billable: true });
    await log(s, s.cy.id, "2026-11-05", 30, { kind: "activity", status: "SUBMITTED" });

    const all = await TimeReportService.report(s.a.mgr, q());
    expect(all.totals).toMatchObject({ loggedMinutes: 510, billableMinutes: 420, peopleWithTime: 3, daysLogged: 4, logCount: 4 });
    for (const groupBy of ["person", "project", "activity", "client"]) {
      const r = await TimeReportService.report(s.a.mgr, q({ groupBy }));
      const sum = r.groups.items.reduce((n, g) => n + g.loggedMinutes, 0);
      const billable = r.groups.items.reduce((n, g) => n + g.billableMinutes, 0);
      expect([groupBy, sum, billable]).toEqual([groupBy, 510, 420]);
      expect(r.totals.loggedMinutes).toBe(510);
    }
    const byProject = await TimeReportService.report(s.a.mgr, q({ groupBy: "project" }));
    expect(byProject.groups.items.map((g) => [g.label, g.code, g.sublabel, g.loggedMinutes])).toEqual([
      ["Alpha", s.alpha.key, "Contoso", 420],
      ["No project", null, null, 90],
    ]);
    const byActivity = await TimeReportService.report(s.a.mgr, q({ groupBy: "activity" }));
    expect(byActivity.groups.items.map((g) => [g.label, g.sublabel])).toEqual([
      ["Stand-up", "Meetings"],
      ["Issues", null],
    ]);

    const approved = await TimeReportService.report(s.a.mgr, q({ counts: "approved" }));
    expect(approved.counts).toBe("approved");
    expect(approved.totals).toMatchObject({ loggedMinutes: 300, billableMinutes: 240, peopleWithTime: 1 });

    // A project row filters the page (BR-5).
    const filtered = await TimeReportService.report(s.a.mgr, q({ projectId: s.alpha.id }));
    expect(filtered.filters.project?.name).toBe("Alpha");
    expect(filtered.totals.loggedMinutes).toBe(420);
  });

  it("Expected counts working days per active person; a deactivated person shows only with time and adds none", async () => {
    const s = await seed("n2");
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: s.org.id } });
    await prisma.user.update({ where: { id: s.bo.id }, data: { isActive: false } });
    await log(s, s.cy.id, "2026-11-02", 600);
    let r = await TimeReportService.report(s.a.mgr, q());
    expect(r.workingWeek.workingDays).toBe(5);
    expect(r.totals.expectedMinutes).toBe(2 * 5 * org.workingMinutesPerDay); // ana + cy
    expect(r.groups.items.map((g) => g.label).sort()).toEqual(["ana", "cy"]);
    expect(r.series.points).toHaveLength(7);
    expect(r.series.points[5]?.expectedMinutes).toBe(0); // Saturday

    await log(s, s.bo.id, "2026-11-03", 60);
    r = await TimeReportService.report(s.a.mgr, q());
    const bo = r.groups.items.find((g) => g.label === "bo");
    expect(bo).toMatchObject({ loggedMinutes: 60, expectedMinutes: 0 });
    expect(r.totals.expectedMinutes).toBe(2 * 5 * org.workingMinutesPerDay);

    // Soft-deleted logs and issues never count (BR-14).
    await prisma.issue.update({ where: { id: s.issue.id }, data: { deletedAt: new Date() } });
    r = await TimeReportService.report(s.a.mgr, q());
    expect(r.totals.loggedMinutes).toBe(0);
  });

  it("the drill-down's work items page and the range is capped at 366 days", async () => {
    const s = await seed("n3");
    await log(s, s.cy.id, "2026-11-02", 120, { billable: true });
    await log(s, s.cy.id, "2026-11-03", 30, { kind: "activity" });
    const first = await TimeReportService.items(s.a.mgr, timeReportItemsQuerySchema.parse({ userId: s.cy.id, from: FROM, to: TO, limit: "1" }));
    expect(first.total).toBe(2);
    expect(first.items[0]).toMatchObject({ kind: "issue", issueKey: s.issue.key, title: "Build it", project: "Alpha", client: "Contoso", loggedMinutes: 120, billableMinutes: 120 });
    const second = await TimeReportService.items(s.a.mgr, timeReportItemsQuerySchema.parse({ userId: s.cy.id, from: FROM, to: TO, limit: "1", cursor: first.nextCursor! }));
    expect(second.items[0]).toMatchObject({ kind: "activity", title: "Stand-up", activityCategory: "Meetings" });
    expect(second.nextCursor).toBeNull();

    expect(timeReportQuerySchema.safeParse({ from: "2026-01-01", to: "2027-01-01" }).success).toBe(true);
    expect(timeReportQuerySchema.safeParse({ from: "2026-01-01", to: "2027-01-02" }).success).toBe(false);
  });
});

describe("export (BR-15–BR-20)", () => {
  it("Summary: BOM, header, every row plus totals, audited with the parameters", async () => {
    const s = await seed("e1");
    await log(s, s.ana.id, "2026-11-02", 90, { billable: true });
    const file = await TimeReportService.exportReport(s.a.mgr, xq({ kind: "summary" }));
    expect(file.filename).toBe(`eagles-time-squad-${FROM}-to-${TO}.csv`);
    const csv = await text(file.body);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.slice(1).trimEnd().split("\r\n");
    expect(lines[0]).toBe("Person,Email,Team,Logged (h),Expected (h),Vs expected (%),Billable (h),Billable (%),Days logged");
    expect(lines).toHaveLength(1 + 3 + 1);
    expect(lines[1]).toContain(`ana,ana-e1@x.com,Squad,1.50,`);
    expect(lines[4]).toMatch(/^All 3 people,,,1\.50,/);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "TIME_EXPORTED" } });
    expect(audit.entityType).toBe("Organization");
    expect(audit.afterData).toMatchObject({ kind: "report_summary", rows: 3, params: { from: FROM, to: TO, counts: "all", groupBy: "person" } });
  });

  it("Detailed: one row per log, formula cells guarded, streamed and audited", async () => {
    const s = await seed("e2");
    await log(s, s.ana.id, "2026-11-02", 90, { billable: true, note: "=HYPERLINK(\"x\")" });
    await log(s, s.cy.id, "2026-11-03", 30, { kind: "activity", note: "a, b" });
    const file = await TimeReportService.exportReport(s.a.mgr, xq({ kind: "detail" }));
    const lines = (await text(file.body)).slice(1).trimEnd().split("\r\n");
    expect(lines[0]).toBe("Date,Person,Email,Team,Project,Issue,Issue title,Activity,Category,Client,Hours,Billable,Note,Week status");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe(`2026-11-02,ana,ana-e2@x.com,Squad,Alpha,${s.issue.key},Build it,,,Contoso,1.50,Yes,"'=HYPERLINK(""x"")",Draft`);
    expect(lines[2]).toBe(`2026-11-03,cy,cy-e2@x.com,Sub,,,,Stand-up,Meetings,,0.50,No,"a, b",Draft`);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "TIME_EXPORTED" } });
    expect(audit.afterData).toMatchObject({ kind: "report_detail", rows: 2 });
  });

  it("over 100,000 rows is a 422 before anything is written", async () => {
    const s = await seed("e3");
    const spy = vi.spyOn(TimeReportRepository, "totals").mockResolvedValue({ logged: 1, billable: 0, people: 1, days: 1, logs: 100_001 });
    try {
      await expect(TimeReportService.exportReport(s.a.mgr, xq({ kind: "detail" }))).rejects.toThrow(/Narrow the period or scope/);
      await expect(TimeReportService.exportReport(s.a.mgr, xq({ kind: "detail" }))).rejects.toBeInstanceOf(ValidationError);
    } finally {
      spy.mockRestore();
    }
    expect(await prisma.auditLog.count({ where: { action: "TIME_EXPORTED" } })).toBe(0);
    // Out of scope is 404, and audits nothing either.
    await expect(TimeReportService.exportReport(s.a.ana, xq({ kind: "summary", scope: "everyone" }))).rejects.toBeInstanceOf(NotFoundError);
    expect(await prisma.auditLog.count({ where: { action: "TIME_EXPORTED" } })).toBe(0);
  });

  it("team week: the Team tab's scope, every person, audited; a member gets 404", async () => {
    const s = await seed("e4");
    await log(s, s.ana.id, "2026-11-03", 120, { status: "SUBMITTED" });
    const file = await TimeReportService.exportTeamWeek(s.a.mgr, { periodStart: WEEK, status: "all", limit: 25 });
    expect(file.filename).toBe(`eagles-team-week-squad-${WEEK}.csv`);
    const lines = (await text(file.body)).slice(1).trimEnd().split("\r\n");
    expect(lines[0]).toBe(
      "Person,Email,Team,Status,Late,Overdue,Mon 2026-11-02 (h),Tue 2026-11-03 (h),Wed 2026-11-04 (h),Thu 2026-11-05 (h),Fri 2026-11-06 (h),Sat 2026-11-07 (h),Sun 2026-11-08 (h),Logged (h),Expected (h)",
    );
    expect(lines.slice(1).map((l) => l.split(",")[0]).sort()).toEqual(["ana", "bo", "cy"]);
    expect(lines.find((l) => l.startsWith("ana,"))).toContain(",Waiting,No,");
    const team = await TimeReportService.exportTeamWeek(s.a.mgr, { periodStart: WEEK, teamId: s.sub.id, status: "all", limit: 25 });
    expect(team.filename).toBe(`eagles-team-week-sub-${WEEK}.csv`);
    await expect(TimeReportService.exportTeamWeek(s.a.ana, { periodStart: WEEK, status: "all", limit: 25 })).rejects.toBeInstanceOf(NotFoundError);
    const audits = await prisma.auditLog.findMany({ where: { action: "TIME_EXPORTED" } });
    expect(audits.map((a) => (a.afterData as { kind: string; rows: number })).sort((a, b) => b.rows - a.rows)).toEqual([
      { kind: "team_week", rows: 3, params: expect.objectContaining({ periodStart: WEEK }) },
      { kind: "team_week", rows: 1, params: expect.objectContaining({ periodStart: WEEK, teamId: s.sub.id }) },
    ]);
  });
});
