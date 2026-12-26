import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { ReportService } from "@/features/reports/services/report.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import type {
  BurndownData,
  CycleTimeData,
  StatusBreakdownData,
  VelocityData,
} from "@/features/reports/types/report.types";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Integration — real Postgres. Proves the reports read paths over existing data
// (11_reports.md, ADR-0020): velocity from completed sprints, status breakdown
// from issues, cycle time from audit_logs (JSON status path), plus F-1 scope.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}

async function seed(tag: string) {
  const org = await prisma.organization.create({
    data: { name: `Org ${tag}`, domain: `${tag}.example.com` },
  });
  const user = await prisma.user.create({
    data: { organizationId: org.id, email: `${tag}@x.com`, name: `U ${tag}` },
  });
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: tag.toUpperCase().slice(0, 8), name: `P ${tag}`, createdBy: user.id },
  });
  const actor: Actor = { userId: user.id, orgRole: "MEMBER", organizationId: org.id };
  return { org, project, user, actor };
}

async function makeIssue(
  projectId: string,
  data: {
    key: string;
    status: "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE";
    points?: number;
    sprintId?: string;
    /** Done issues carry one (ADR-0088); defaults to now. */
    resolvedAt?: Date;
  },
) {
  return prisma.issue.create({
    data: {
      projectId,
      key: data.key,
      type: "TASK",
      title: data.key,
      status: data.status,
      statusId: await statusFor(projectId, data.status),
      priority: "MEDIUM",
      reporterId: (await prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { createdBy: true } })).createdBy!,
      rank: `r-${data.key}`,
      storyPoints: data.points ?? null,
      sprintId: data.sprintId ?? null,
      resolvedAt: data.status === "DONE" ? (data.resolvedAt ?? new Date()) : null,
    },
    select: { id: true },
  });
}

beforeEach(reset);
afterAll(() => prisma.$disconnect());

describe("Reports integration", () => {
  it("velocity sums completed story points per completed sprint", async () => {
    const { project, actor } = await seed("v1");
    const sprint = await prisma.sprint.create({
      data: { projectId: project.id, name: "Sprint 1", status: "COMPLETED", endDate: new Date(), createdBy: actor.userId },
      select: { id: true },
    });
    await makeIssue(project.id, { key: "V1-1", status: "DONE", points: 3, sprintId: sprint.id });
    await makeIssue(project.id, { key: "V1-2", status: "DONE", points: 5, sprintId: sprint.id });
    // An unfinished issue in the sprint doesn't count toward completed points.
    await makeIssue(project.id, { key: "V1-3", status: "TODO", points: 8, sprintId: sprint.id });

    const result = await ReportService.runReport(actor, project.id, "velocity");
    const data = result.data as VelocityData;
    expect(data.sprints).toHaveLength(1);
    expect(data.sprints[0]).toMatchObject({ name: "Sprint 1", points: 8, issues: 2 });
  });

  it("status breakdown counts non-deleted issues per status (all four present)", async () => {
    const { project, actor } = await seed("s1");
    await makeIssue(project.id, { key: "S1-1", status: "TODO" });
    await makeIssue(project.id, { key: "S1-2", status: "TODO" });
    await makeIssue(project.id, { key: "S1-3", status: "IN_PROGRESS" });
    await makeIssue(project.id, { key: "S1-4", status: "DONE" });

    const result = await ReportService.runReport(actor, project.id, "status-breakdown");
    const data = result.data as StatusBreakdownData;
    expect(data.total).toBe(4);
    expect(data.segments).toHaveLength(4); // TODO/IN_PROGRESS/IN_REVIEW/DONE always present
    const counts = Object.fromEntries(data.segments.map((s) => [s.status, s.count]));
    expect(counts.TODO).toBe(2);
    expect(counts.IN_PROGRESS).toBe(1);
    expect(counts.IN_REVIEW).toBe(0);
    expect(counts.DONE).toBe(1);
  });

  it("cycle time averages In-Progress→Done from audit logs", async () => {
    const { org, project, actor } = await seed("c1");
    const now = Date.now();
    const issue = await makeIssue(project.id, { key: "C1-1", status: "DONE", resolvedAt: new Date(now - 3 * 86_400_000) });
    await prisma.auditLog.createMany({
      data: [
        {
          organizationId: org.id,
          actorId: actor.userId,
          action: "ISSUE_STATUS_CHANGED",
          entityType: "Issue",
          entityId: issue.id,
          afterData: { status: "IN_PROGRESS" },
          createdAt: new Date(now - 5 * 86_400_000),
        },
        {
          organizationId: org.id,
          actorId: actor.userId,
          action: "ISSUE_STATUS_CHANGED",
          entityType: "Issue",
          entityId: issue.id,
          afterData: { status: "DONE" },
          createdAt: new Date(now - 3 * 86_400_000),
        },
      ],
    });

    const result = await ReportService.runReport(actor, project.id, "cycle-time");
    const data = result.data as CycleTimeData;
    expect(data.sampleSize).toBe(1);
    expect(data.averageDays).toBe(2); // 5d ago → 3d ago = 2 days
  });

  // The history these reports replay, written by the code that really writes it.
  // Hand-made fixtures used the pre-2026-08-22 shape and stayed green while
  // both reports ignored every status change the app recorded (UI-28).
  describe("status history as the app writes it", () => {
    const DAY = 86_400_000;

    async function walk(actor: Actor, projectId: string, issueId: string, path: ("IN_PROGRESS" | "IN_REVIEW" | "DONE")[]) {
      let { version } = await prisma.issue.findUniqueOrThrow({ where: { id: issueId }, select: { version: true } });
      for (const category of path) {
        ({ version } = await IssueService.transition(actor, issueId, await statusFor(projectId, category), version));
      }
    }

    // Transitions stamp "now"; spread them out so there is a duration to measure.
    async function backdate(issueId: string, daysAgo: number[]) {
      const rows = await prisma.auditLog.findMany({
        where: { entityId: issueId, action: "ISSUE_STATUS_CHANGED" },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      expect(rows).toHaveLength(daysAgo.length);
      for (const [i, row] of rows.entries()) {
        await prisma.auditLog.update({
          where: { id: row.id },
          data: { createdAt: new Date(Date.now() - daysAgo[i]! * DAY) },
        });
      }
      // The resolution date moves with the history it came from (ADR-0088).
      await prisma.issue.updateMany({
        where: { id: issueId, status: "DONE" },
        data: { resolvedAt: new Date(Date.now() - daysAgo.at(-1)! * DAY) },
      });
    }

    async function member(tag: string) {
      const s = await seed(tag);
      await prisma.projectMember.create({
        data: { projectId: s.project.id, userId: s.user.id, role: "LEAD" },
      });
      return s;
    }

    it("cycle time counts an issue finished through a renamed Done status", async () => {
      const { project, actor } = await member("h1");
      await prisma.workflowStatus.update({
        where: { id: await statusFor(project.id, "DONE") },
        data: { name: "Shipped" },
      });
      const issue = await makeIssue(project.id, { key: "H1-1", status: "TODO" });
      await walk(actor, project.id, issue.id, ["IN_PROGRESS", "DONE"]);
      await backdate(issue.id, [5, 2]);

      const { data } = await ReportService.runReport(actor, project.id, "cycle-time");
      expect(data).toMatchObject({ sampleSize: 1, averageDays: 3 });
    });

    it("cycle time averages old-format and new-format history together", async () => {
      const { org, project, actor } = await member("h2");
      const recent = await makeIssue(project.id, { key: "H2-1", status: "TODO" });
      await walk(actor, project.id, recent.id, ["IN_PROGRESS", "DONE"]);
      await backdate(recent.id, [5, 1]); // 4 days
      const legacy = await makeIssue(project.id, { key: "H2-2", status: "DONE", resolvedAt: new Date(Date.now() - 6 * DAY) });
      await prisma.auditLog.createMany({
        data: [
          { from: "TODO", to: "IN_PROGRESS", daysAgo: 8 },
          { from: "IN_PROGRESS", to: "DONE", daysAgo: 6 }, // 2 days
        ].map((r) => ({
          organizationId: org.id,
          action: "ISSUE_STATUS_CHANGED",
          entityType: "Issue",
          entityId: legacy.id,
          beforeData: { status: r.from },
          afterData: { status: r.to },
          createdAt: new Date(Date.now() - r.daysAgo * DAY),
        })),
      });

      const { data } = await ReportService.runReport(actor, project.id, "cycle-time");
      expect(data).toMatchObject({ sampleSize: 2, averageDays: 3 });
    });

    it("a status merely NAMED \"DONE\" does not finish an issue", async () => {
      const { project, actor } = await member("h3");
      await prisma.workflowStatus.update({
        where: { id: await statusFor(project.id, "DONE") },
        data: { name: "Released" },
      });
      await prisma.workflowStatus.update({
        where: { id: await statusFor(project.id, "IN_REVIEW") },
        data: { name: "DONE" },
      });
      const issue = await makeIssue(project.id, { key: "H3-1", status: "TODO" });
      await walk(actor, project.id, issue.id, ["IN_PROGRESS", "IN_REVIEW"]);
      await backdate(issue.id, [5, 2]);

      const { data } = await ReportService.runReport(actor, project.id, "cycle-time");
      expect(data).toMatchObject({ sampleSize: 0, averageDays: null });
    });

    it("burndown goes down on the day work was finished", async () => {
      const { project, actor } = await member("h4");
      const sprint = await prisma.sprint.create({
        data: {
          projectId: project.id,
          name: "Sprint 1",
          status: "ACTIVE",
          startDate: new Date(Date.now() - 4 * DAY),
          endDate: new Date(Date.now() + 4 * DAY),
          createdBy: actor.userId,
        },
        select: { id: true },
      });
      const a = await makeIssue(project.id, { key: "H4-1", status: "TODO", points: 5, sprintId: sprint.id });
      await makeIssue(project.id, { key: "H4-2", status: "TODO", points: 3, sprintId: sprint.id });
      await walk(actor, project.id, a.id, ["IN_PROGRESS", "DONE"]);
      await backdate(a.id, [3, 2]);

      const { data } = await ReportService.runReport(actor, project.id, "burndown", { sprintId: sprint.id });
      const burndown = data as BurndownData;
      // ADR-0066: the series runs to the planned end; days after today are null.
      // ADR-0091: it opens with the start point.
      expect(burndown.series?.points.map((p) => p.remaining)).toEqual([8, 8, 8, 3, 3, 3, null, null, null, null]);
      expect(burndown).toMatchObject({ untrackedDone: 0, flatReason: null });
    });

    it("burndown puts finished work back when it is reopened", async () => {
      const { project, actor } = await member("h5");
      const sprint = await prisma.sprint.create({
        data: {
          projectId: project.id,
          name: "Sprint 1",
          status: "ACTIVE",
          startDate: new Date(Date.now() - 4 * DAY),
          endDate: new Date(Date.now() + 4 * DAY),
          createdBy: actor.userId,
        },
        select: { id: true },
      });
      const a = await makeIssue(project.id, { key: "H5-1", status: "TODO", points: 5, sprintId: sprint.id });
      await walk(actor, project.id, a.id, ["IN_PROGRESS", "DONE", "IN_PROGRESS"]);
      await backdate(a.id, [4, 3, 1]);

      const { data } = await ReportService.runReport(actor, project.id, "burndown", { sprintId: sprint.id });
      expect((data as BurndownData).series?.points.map((p) => p.remaining)).toEqual([5, 5, 0, 0, 5, 5, null, null, null, null]);
    });
  });

  it("cycle time reports null with an empty sample", async () => {
    const { project, actor } = await seed("c2");
    const result = await ReportService.runReport(actor, project.id, "cycle-time");
    const data = result.data as CycleTimeData;
    expect(data.averageDays).toBeNull();
    expect(data.sampleSize).toBe(0);
  });

  it("treats a project in another org as absent (F-1) and unknown reports as not found", async () => {
    const a = await seed("f1");
    const b = await seed("f2");
    await expect(ReportService.runReport(b.actor, a.project.id, "velocity")).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(ReportService.runReport(a.actor, a.project.id, "nope")).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});
