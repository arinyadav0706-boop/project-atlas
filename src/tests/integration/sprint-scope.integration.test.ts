import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import { SprintService } from "@/features/sprints/services/sprint.service";
import { ReportService } from "@/features/reports/services/report.service";
import { HomeService } from "@/features/home/services/home.service";
import { SprintScopeRepository } from "@/features/reports/repositories/sprint-scope.repository";
import type { BurndownData, VelocityData } from "@/features/reports/types/report.types";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Integration — real Postgres. ADR-0091: the committed scope recorded at
// start, the outcomes at completion, and the burndown and velocity that read
// them — the audit's sprint that "burned to zero" while 10 points carried over.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}

async function seed(tag: string) {
  const org = await prisma.organization.create({ data: { name: `Org ${tag}`, domain: `${tag}.example.com` } });
  const lead = await prisma.user.create({
    data: { organizationId: org.id, email: `${tag}-lead@example.com`, name: `Lead ${tag}` },
  });
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: tag.toUpperCase(), name: `Project ${tag}`, createdBy: lead.id },
  });
  await prisma.projectMember.create({ data: { projectId: project.id, userId: lead.id, role: "LEAD", createdBy: lead.id } });
  const actor: Actor = { userId: lead.id, orgRole: "MEMBER", organizationId: org.id };
  return { org, lead, project, actor };
}

async function task(actor: Actor, projectId: string, title: string, storyPoints: number) {
  const made = await IssueService.create(actor, projectId, { type: "TASK", title, priority: "MEDIUM" });
  await prisma.issue.update({ where: { id: made.id }, data: { storyPoints } });
  return made.id;
}

async function move(actor: Actor, issueId: string, sprintId: string | null) {
  const row = await prisma.issue.findUniqueOrThrow({ where: { id: issueId }, select: { version: true } });
  return SprintService.moveIssue(actor, issueId, { sprintId, expectedVersion: row.version });
}

async function finish(orgId: string, actor: Actor, projectId: string, issueId: string) {
  await prisma.issue.update({
    where: { id: issueId },
    data: { status: "DONE", statusId: await statusFor(projectId, "DONE") },
  });
  await prisma.auditLog.create({
    data: {
      organizationId: orgId,
      actorId: actor.userId,
      action: "ISSUE_STATUS_CHANGED",
      entityType: "Issue",
      entityId: issueId,
      beforeData: { status: "To Do", category: "TODO" },
      afterData: { status: "Done", category: "DONE" },
    },
  });
}

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
// Started two days ago, ends in five: today is inside it.
const dates = () => ({ startDate: iso(Date.now() - 2 * DAY), endDate: iso(Date.now() + 5 * DAY) });

beforeEach(reset);
afterAll(() => prisma.$disconnect());

describe("sprint scope (ADR-0091)", () => {
  it("records the committed scope at start, frozen, without subtasks", async () => {
    const { actor, project } = await seed("st");
    const a = await task(actor, project.id, "A", 3);
    const b = await task(actor, project.id, "B", 5);
    const sub = await IssueService.create(actor, project.id, { type: "SUBTASK", title: "sub", priority: "MEDIUM", parentId: a });
    const s = await SprintService.create(actor, project.id, { name: "S1" });
    await SprintService.update(actor, s.id, dates());
    await move(actor, a, s.id);
    await move(actor, b, s.id);
    // The subtask followed its parent into the sprint.
    expect((await prisma.issue.findUniqueOrThrow({ where: { id: sub.id } })).sprintId).toBe(s.id);

    await SprintService.start(actor, s.id);

    const sprint = await prisma.sprint.findUniqueOrThrow({ where: { id: s.id } });
    expect(sprint.scopeSnapshotAt).not.toBeNull();
    expect(sprint.scopeSnapshotLate).toBe(false);
    const rows = await prisma.sprintScopeIssue.findMany({ where: { sprintId: s.id }, orderBy: { storyPoints: "asc" } });
    expect(rows.map((r) => [r.issueId, r.committed, r.storyPoints, r.outcome])).toEqual([
      [a, true, 3, null],
      [b, true, 5, null],
    ]);

    // Re-estimating later does not rewrite what was committed.
    await prisma.issue.update({ where: { id: a }, data: { storyPoints: 8 } });
    const burndown = (await ReportService.runReport(actor, project.id, "burndown")).data as BurndownData;
    expect(burndown.scopeTracking).toBe("AT_START");
    expect(burndown.series!.committed).toBe(8);
  });

  it("the audit's sprint: committed, added, removed, done and carried over all add up", async () => {
    const { org, actor, project } = await seed("lc");
    const a = await task(actor, project.id, "A", 3);
    const b = await task(actor, project.id, "B", 5);
    const c = await task(actor, project.id, "C", 5);
    const x = await task(actor, project.id, "X", 8);
    const s = await SprintService.create(actor, project.id, { name: "S1" });
    await SprintService.update(actor, s.id, dates());
    for (const id of [a, b, c]) await move(actor, id, s.id);
    await SprintService.start(actor, s.id);

    // Mid-sprint: X joins, B leaves, A is finished.
    await move(actor, x, s.id);
    await move(actor, b, null);
    await finish(org.id, actor, project.id, a);

    const running = (await ReportService.runReport(actor, project.id, "burndown")).data as BurndownData;
    expect(running.series).toMatchObject({ committed: 13, added: 8, removed: 5, carriedOver: null });
    const today = running.series!.points.filter((p) => p.remaining !== null).at(-1)!;
    // 13 + 8 − 5 − 3
    expect(today).toMatchObject({ remaining: 13, scope: 16 });

    await SprintService.complete(actor, s.id, null);

    const completed = await prisma.sprint.findUniqueOrThrow({ where: { id: s.id } });
    expect(completed.completedAt).not.toBeNull();
    const outcomes = Object.fromEntries(
      (await prisma.sprintScopeIssue.findMany({ where: { sprintId: s.id } })).map((r) => [r.issueId, [r.committed, r.outcome]]),
    );
    expect(outcomes).toEqual({
      [a]: [true, "DONE"],
      [b]: [true, "REMOVED"],
      [c]: [true, "CARRIED_OVER"],
      [x]: [false, "CARRIED_OVER"],
    });

    const after = (await ReportService.runReport(actor, project.id, "burndown", { sprintId: s.id })).data as BurndownData;
    expect(after.series).toMatchObject({ committed: 13, added: 8, removed: 5, carriedOver: 13 });
    // The line ends at what went back, not at zero.
    expect(after.series!.points.filter((p) => p.remaining !== null).at(-1)!.remaining).toBe(13);

    const velocity = (await ReportService.runReport(actor, project.id, "velocity")).data as VelocityData;
    expect(velocity.sprints).toHaveLength(1);
    expect(velocity.sprints[0]).toMatchObject({
      name: "S1",
      points: 3,
      issues: 1,
      committedPoints: 13,
      committedIssues: 3,
      carriedOverPoints: 13,
      carriedOverIssues: 2,
      addedPoints: 8,
      removedPoints: 5,
      scopeTracking: "AT_START",
    });

    // History stops moving: reopening a finished issue after the close changes neither.
    await prisma.issue.update({ where: { id: a }, data: { status: "TODO", statusId: await statusFor(project.id, "TODO") } });
    const later = (await ReportService.runReport(actor, project.id, "velocity")).data as VelocityData;
    expect(later.sprints[0]!.points).toBe(3);
  });

  it("Home's burn-up replays the same days as the Reports burndown after a mid-sprint move (RP-10)", async () => {
    const { org, actor, project } = await seed("hb");
    const a = await task(actor, project.id, "A", 3);
    const b = await task(actor, project.id, "B", 5);
    const x = await task(actor, project.id, "X", 8);
    const s = await SprintService.create(actor, project.id, { name: "S1" });
    await SprintService.update(actor, s.id, dates());
    for (const id of [a, b]) await move(actor, id, s.id);
    await SprintService.start(actor, s.id);
    // Recorded at the start two days ago, so yesterday can carry a move; the
    // moves that filled it go before that.
    await prisma.sprint.update({ where: { id: s.id }, data: { scopeSnapshotAt: new Date(Date.now() - 2 * DAY) } });
    await prisma.auditLog.updateMany({ where: { action: "ISSUE_SPRINT_CHANGED" }, data: { createdAt: new Date(Date.now() - 3 * DAY) } });
    const yesterday = new Date(Date.now() - DAY);
    const started = new Date();
    await move(actor, x, s.id);
    await move(actor, b, null);
    await finish(org.id, actor, project.id, a);
    await prisma.auditLog.updateMany({
      where: {
        entityId: { in: [x, b, a] },
        action: { in: ["ISSUE_SPRINT_CHANGED", "ISSUE_STATUS_CHANGED"] },
        createdAt: { gte: started },
      },
      data: { createdAt: yesterday },
    });

    const report = (await ReportService.runReport(actor, project.id, "burndown")).data as BurndownData;
    const replay = (await ReportService.sprintReplay(actor, s.id))!;
    const reportDays = report.series!.points.filter((p) => !p.start);
    expect(replay.points.map((p) => [p.day, p.scope, p.completed])).toEqual(
      reportDays.map((p) => [p.day, p.scope ?? null, p.remaining === null ? null : p.scope! - p.remaining]),
    );
    // 8 committed; then X in, B out and A done: 3 of 11.
    expect(replay.points.filter((p) => p.completed !== null).map((p) => [p.scope, p.completed])).toEqual([
      [8, 0],
      [11, 3],
      [11, 3],
    ]);
    expect(replay).toMatchObject({ committed: 8, scope: 11 });
    // The breakdowns are the last day's members, so they add up to the line.
    expect(replay.issues.map((i) => [i.id, i.size, i.done]).sort()).toEqual([[a, 3, true], [x, 8, false]].sort());

    const home = (await HomeService.burnUp(actor, { id: s.id, name: "S1", projectId: project.id, startDate: new Date(), endDate: new Date() }))!;
    expect(home).toMatchObject({ committed: 8, scope: 11, completed: 3 });
    expect(home.completedByType).toEqual([{ type: "TASK", value: 3 }]);
  });

  it("Home's burn-up keeps v1 for a sprint without a scope record, as the burndown does (RP-10)", async () => {
    const { actor, project } = await seed("hv");
    const s = await prisma.sprint.create({
      data: { projectId: project.id, name: "Old", status: "ACTIVE", startDate: new Date(Date.now() - 2 * DAY), endDate: new Date(Date.now() + 2 * DAY) },
    });
    const a = await task(actor, project.id, "A", 3);
    await prisma.issue.update({ where: { id: a }, data: { sprintId: s.id } });

    const report = (await ReportService.runReport(actor, project.id, "burndown")).data as BurndownData;
    const replay = (await ReportService.sprintReplay(actor, s.id))!;
    expect(report.scopeTracking).toBe("NONE");
    expect(replay).toMatchObject({ committed: 3, scope: 3 });
    expect(replay.points.map((p) => [p.day, p.completed])).toEqual(
      report.series!.points.filter((p) => !p.start).map((p) => [p.day, p.remaining === null ? null : 3 - p.remaining]),
    );
    expect(replay.points.filter((p) => p.scope !== null).every((p) => p.scope === 3)).toBe(true);
  });

  it("converting a subtask to an issue and back writes the membership event, so the burndown counts it that day (RP-12)", async () => {
    const { actor, project } = await seed("cv");
    const a = await task(actor, project.id, "A", 3);
    const s = await SprintService.create(actor, project.id, { name: "S1" });
    await SprintService.update(actor, s.id, dates());
    await move(actor, a, s.id);
    // A subtask is wherever its parent is (26_subtasks BR-4).
    const sub = await IssueService.createSubtask(actor, a, { title: "sub", priority: "MEDIUM" });
    expect((await prisma.issue.findUniqueOrThrow({ where: { id: sub.id } })).sprintId).toBe(s.id);
    await SprintService.start(actor, s.id);
    const events = () =>
      prisma.auditLog.findMany({
        where: { entityId: sub.id, action: "ISSUE_SPRINT_CHANGED" },
        orderBy: { createdAt: "asc" },
        select: { beforeData: true, afterData: true },
      });
    const version = async () => (await prisma.issue.findUniqueOrThrow({ where: { id: sub.id } })).version;

    // Subtask → issue: it stays in the parent's sprint, now as scope.
    await IssueService.update(actor, sub.id, { parentId: null, expectedVersion: await version() });
    expect(await events()).toEqual([{ beforeData: { sprintId: null }, afterData: { sprintId: s.id } }]);
    const inPoints = (await ReportService.runReport(actor, project.id, "burndown")).data as BurndownData;
    // Unsized, so counted in issues: it joined today rather than at the snapshot.
    const inIssues = (await ReportService.runReport(actor, project.id, "burndown", { unit: "issues" })).data as BurndownData;
    expect(inIssues.series).toMatchObject({ committed: 1, added: 1, removed: 0 });
    expect(inIssues.series!.points.filter((p) => p.remaining !== null).at(-1)).toMatchObject({ scope: 2, added: 1 });
    expect(inPoints.series!.committed).toBe(3);

    // Issue → subtask (of A, in the same sprint): it leaves the sprint's scope.
    await IssueService.update(actor, sub.id, { parentId: a, expectedVersion: await version() });
    expect((await events()).at(-1)).toEqual({ beforeData: { sprintId: s.id }, afterData: { sprintId: null } });
    const removed = (await ReportService.runReport(actor, project.id, "burndown", { unit: "issues" })).data as BurndownData;
    expect(removed.series!.points.filter((p) => p.remaining !== null).at(-1)).toMatchObject({ scope: 1 });

    // Moving a subtask to another parent is not a scope change.
    const b = await task(actor, project.id, "B", 2);
    await move(actor, b, s.id);
    await IssueService.update(actor, sub.id, { parentId: b, expectedVersion: await version() });
    expect(await events()).toHaveLength(2);
  });

  it("reads the sprint's moves in id chunks, merged in time order, the same as one read", async () => {
    const { actor, project } = await seed("ch");
    const ids = [];
    for (const title of ["A", "B", "C", "D", "E"]) ids.push(await task(actor, project.id, title, 1));
    const s = await SprintService.create(actor, project.id, { name: "S1" });
    await SprintService.update(actor, s.id, dates());
    await move(actor, ids[0]!, s.id);
    await SprintService.start(actor, s.id);
    const since = (await prisma.sprint.findUniqueOrThrow({ where: { id: s.id } })).scopeSnapshotAt!;
    // Interleaved across chunks of one: E, then A out, then C, then E out —
    // a minute apart, so the order can't hang on two writes' milliseconds.
    const stamped: string[] = [];
    for (const [id, to] of [[ids[4]!, s.id], [ids[0]!, null], [ids[2]!, s.id], [ids[4]!, null]] as const) {
      await move(actor, id, to);
      const row = await prisma.auditLog.findFirstOrThrow({
        where: { entityId: id, action: "ISSUE_SPRINT_CHANGED", id: { notIn: stamped } },
        orderBy: { createdAt: "desc" },
      });
      stamped.push(row.id);
      await prisma.auditLog.update({ where: { id: row.id }, data: { createdAt: new Date(since.getTime() + stamped.length * 60_000) } });
    }

    const whole = await SprintScopeRepository.membershipChanges(project.id, s.id, since);
    const chunked = await SprintScopeRepository.membershipChanges(project.id, s.id, since, 1);
    expect(whole.map((c) => [c.issueId, c.from, c.to])).toEqual([
      [ids[4], null, s.id],
      [ids[0], s.id, null],
      [ids[2], null, s.id],
      [ids[4], s.id, null],
    ]);
    expect(chunked).toEqual(whole);
  });

  it("velocity takes the 8 most recently completed sprints, ordered by completion, not planned end", async () => {
    const { actor, project } = await seed("ord");
    const make = (name: string, endDate: string, completedAt: string | null) =>
      prisma.sprint.create({
        data: {
          projectId: project.id,
          name,
          status: "COMPLETED",
          startDate: new Date("2026-11-01"),
          endDate: new Date(endDate),
          completedAt: completedAt ? new Date(completedAt) : null,
        },
      });
    // Planned to end last, but closed first.
    await make("Late plan, early close", "2026-12-20", "2026-12-05");
    await make("Early plan, late close", "2026-12-10", "2026-12-15");
    // Completed before completion was recorded: after every recorded one, by planned end.
    await make("Legacy", "2026-12-25", null);
    for (let i = 0; i < 7; i++) await make(`Old ${i}`, `2026-10-0${i + 1}`, null);

    const data = (await ReportService.runReport(actor, project.id, "velocity")).data as VelocityData;
    expect(data.sprints).toHaveLength(8);
    expect(data.sprints.slice(-3).map((s) => s.name)).toEqual(["Legacy", "Late plan, early close", "Early plan, late close"]);
  });

  it("falls back to the current contents, saying so, for a sprint that started before scope tracking", async () => {
    const { actor, project } = await seed("v1");
    const s = await prisma.sprint.create({
      data: { projectId: project.id, name: "Old", status: "COMPLETED", startDate: new Date("2026-11-02"), endDate: new Date("2026-11-13") },
    });
    const a = await task(actor, project.id, "A", 3);
    await prisma.issue.update({ where: { id: a }, data: { sprintId: s.id } });

    const data = (await ReportService.runReport(actor, project.id, "burndown")).data as BurndownData;
    expect(data.scopeTracking).toBe("NONE");
    expect(data.series).toMatchObject({ scope: 3, committed: null, carriedOver: null });
    const velocity = (await ReportService.runReport(actor, project.id, "velocity")).data as VelocityData;
    expect(velocity.sprints[0]).toMatchObject({ committedPoints: null, scopeTracking: "NONE" });
  });

  it("the migration's backfill snapshots running sprints late and leaves completed ones alone", async () => {
    const { actor, project } = await seed("bf");
    const running = await prisma.sprint.create({
      data: { projectId: project.id, name: "Running", status: "ACTIVE", startDate: new Date(Date.now() - 3 * DAY), endDate: new Date(Date.now() + 3 * DAY) },
    });
    const done = await prisma.sprint.create({
      data: { projectId: project.id, name: "Done", status: "COMPLETED", startDate: new Date("2026-11-02"), endDate: new Date("2026-11-13") },
    });
    const a = await task(actor, project.id, "A", 3);
    const gone = await task(actor, project.id, "Gone", 5);
    const old = await task(actor, project.id, "Old", 2);
    await prisma.issue.updateMany({ where: { id: { in: [a, gone] } }, data: { sprintId: running.id } });
    await prisma.issue.update({ where: { id: gone }, data: { deletedAt: new Date() } });
    await prisma.issue.update({ where: { id: old }, data: { sprintId: done.id } });
    const sub = await IssueService.create(actor, project.id, { type: "SUBTASK", title: "sub", priority: "MEDIUM", parentId: a });
    await prisma.issue.update({ where: { id: sub.id }, data: { sprintId: running.id } });

    // The statements the migration runs after creating the table.
    const sql = readFileSync(
      join(process.cwd(), "prisma/migrations/20261227140000_sprint_scope_snapshot/migration.sql"),
      "utf8",
    );
    const backfill = sql.slice(sql.indexOf("INSERT INTO")).split(";").map((s) => s.trim()).filter(Boolean);
    expect(backfill).toHaveLength(2);
    for (const statement of backfill) await prisma.$executeRawUnsafe(statement);

    const rows = await prisma.sprintScopeIssue.findMany();
    expect(rows.map((r) => [r.sprintId, r.issueId, r.committed, r.storyPoints])).toEqual([[running.id, a, true, 3]]);
    const after = await prisma.sprint.findMany({ orderBy: { name: "asc" } });
    expect(after.map((s) => [s.name, s.scopeSnapshotAt !== null, s.scopeSnapshotLate])).toEqual([
      ["Done", false, false],
      ["Running", true, true],
    ]);

    const data = (await ReportService.runReport(actor, project.id, "burndown")).data as BurndownData;
    expect(data.selectedSprintId).toBe(running.id);
    expect(data.scopeTracking).toBe("LATE");
    expect(data.scopeRecordedOn).toBe(new Date().toISOString().slice(0, 10));
  });
});
