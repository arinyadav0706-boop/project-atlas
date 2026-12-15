import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { IssueService } from "@/features/issues/services/issue.service";
import { ReportService } from "@/features/reports/services/report.service";
import type {
  BurndownData,
  StatusBreakdownData,
  WorkFlowData,
} from "@/features/reports/types/report.types";
import type { Actor } from "@/shared/types/actor";
import { createProjectWithStatuses, statusFor } from "./helpers/workflow";

// Integration — real Postgres. Work flow's grouped query (11_reports BR-6,
// 12_Metrics §9, ADR-0066): both history shapes, reopened issues, a status
// merely NAMED "DONE", no history, deleted issues, sprint scope — and the
// burndown's next-planned-sprint state (BR-4, Stitch 16b).

type Category = "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE";

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}

async function seed(tag: string) {
  const org = await prisma.organization.create({ data: { name: tag, domain: `${tag}.example.com` } });
  const user = await prisma.user.create({ data: { organizationId: org.id, email: `${tag}@x.com`, name: tag } });
  const project = await createProjectWithStatuses({
    data: { organizationId: org.id, key: tag.toUpperCase().slice(0, 6), name: tag, createdBy: user.id },
  });
  await prisma.projectMember.create({ data: { projectId: project.id, userId: user.id, role: "LEAD", createdBy: user.id } });
  const actor: Actor = { userId: user.id, orgRole: "MEMBER", organizationId: org.id };
  return { org, user, project, actor };
}

type Seed = Awaited<ReturnType<typeof seed>>;

async function issue(s: Seed, title: string, now: Category, type: "TASK" | "BUG" | "STORY" = "TASK") {
  const made = await IssueService.create(s.actor, s.project.id, { type, title, priority: "MEDIUM" });
  // Creating writes no status history; clear anything a hook might add so each
  // test states its own history exactly.
  await prisma.auditLog.deleteMany({ where: { entityId: made.id, action: "ISSUE_STATUS_CHANGED" } });
  await prisma.issue.update({
    where: { id: made.id },
    data: { status: now, statusId: await statusFor(s.project.id, now) },
  });
  return made;
}

async function move(s: Seed, issueId: string, before: object, after: object, minute: number) {
  await prisma.auditLog.create({
    data: {
      organizationId: s.org.id,
      actorId: s.user.id,
      action: "ISSUE_STATUS_CHANGED",
      entityType: "Issue",
      entityId: issueId,
      issueId,
      beforeData: before,
      afterData: after,
      createdAt: new Date(Date.UTC(2026, 10, 1, 9, minute)),
    },
  });
}

async function workFlow(s: Seed, sprintId?: string) {
  const result = await ReportService.runReport(s.actor, s.project.id, "work-flow", sprintId ? { sprintId } : {});
  return result.data as WorkFlowData;
}

const pathOfIssue = (data: WorkFlowData, stage: Category) =>
  data.flows.filter((f) => f.stage === stage).map((f) => `${f.type}:${f.path}:${f.count}`);

beforeEach(reset);
afterAll(() => prisma.$disconnect());

describe("Work flow (11_reports BR-6)", () => {
  it("classifies paths from both history shapes, by category", async () => {
    const s = await seed("wf1");
    // Not started: moved between two To do statuses (new shape).
    const a = await issue(s, "a", "TODO");
    await move(s, a.id, { status: "Backlog", category: "TODO" }, { status: "Ready", category: "TODO" }, 1);
    // Sent back: review → in progress (old shape).
    const b = await issue(s, "b", "IN_PROGRESS");
    await move(s, b.id, { status: "TODO" }, { status: "IN_PROGRESS" }, 1);
    await move(s, b.id, { status: "IN_PROGRESS" }, { status: "IN_REVIEW" }, 2);
    await move(s, b.id, { status: "IN_REVIEW" }, { status: "IN_PROGRESS" }, 3);
    // Sent back: reopened from Done into To do.
    const c = await issue(s, "c", "TODO", "BUG");
    await move(s, c.id, { status: "TODO" }, { status: "DONE" }, 1);
    await move(s, c.id, { status: "DONE" }, { status: "TODO" }, 2);
    // Untracked: in progress with no history at all.
    await issue(s, "d", "IN_PROGRESS");
    // Straight: a review column NAMED "DONE" is still In review.
    const e = await issue(s, "e", "IN_REVIEW");
    await move(s, e.id, { status: "Doing", category: "IN_PROGRESS" }, { status: "DONE", category: "IN_REVIEW" }, 1);
    // Straight: the whole way through.
    const f = await issue(s, "f", "DONE", "STORY");
    await move(s, f.id, { status: "TODO" }, { status: "IN_PROGRESS" }, 1);
    await move(s, f.id, { status: "IN_PROGRESS" }, { status: "IN_REVIEW" }, 2);
    await move(s, f.id, { status: "IN_REVIEW" }, { status: "DONE" }, 3);
    // Deleted issues are not live.
    const gone = await issue(s, "gone", "TODO");
    await prisma.issue.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });

    const data = await workFlow(s);
    expect(data.total).toBe(6);
    expect(data.untracked).toBe(1);
    expect(pathOfIssue(data, "TODO").sort()).toEqual(["BUG:SENT_BACK:1", "TASK:NOT_STARTED:1"]);
    expect(pathOfIssue(data, "IN_PROGRESS").sort()).toEqual(["TASK:SENT_BACK:1", "TASK:STRAIGHT:1"]);
    expect(pathOfIssue(data, "IN_REVIEW")).toEqual(["TASK:STRAIGHT:1"]);
    expect(pathOfIssue(data, "DONE")).toEqual(["STORY:STRAIGHT:1"]);

    // The stage column equals the status breakdown, exactly.
    const status = (await ReportService.runReport(s.actor, s.project.id, "status-breakdown"))
      .data as StatusBreakdownData;
    for (const segment of status.segments) {
      const stage = data.flows
        .filter((x) => x.stage === segment.status)
        .reduce((n, x) => n + x.count, 0);
      expect(stage).toBe(segment.count);
    }
  });

  it("scopes to one sprint and offers the active sprint", async () => {
    const s = await seed("wf2");
    const sprint = await prisma.sprint.create({
      data: { projectId: s.project.id, name: "Sprint 24", status: "ACTIVE", startDate: new Date("2026-11-10"), endDate: new Date("2026-11-21") },
    });
    const inSprint = await issue(s, "in", "IN_PROGRESS");
    await prisma.issue.update({ where: { id: inSprint.id }, data: { sprintId: sprint.id } });
    await issue(s, "out", "TODO");

    const all = await workFlow(s);
    expect(all.total).toBe(2);
    expect(all.sprint).toBeNull();
    expect(all.activeSprint).toEqual({ id: sprint.id, name: "Sprint 24" });

    const scoped = await workFlow(s, sprint.id);
    expect(scoped.total).toBe(1);
    expect(scoped.sprint).toEqual({ id: sprint.id, name: "Sprint 24" });
  });

  it("returns zero for an empty project, and never reads another org's sprint", async () => {
    const s = await seed("wf3");
    const other = await seed("wf4");
    const foreign = await prisma.sprint.create({ data: { projectId: other.project.id, name: "Theirs" } });
    const data = await workFlow(s, foreign.id);
    expect(data).toMatchObject({ total: 0, untracked: 0, flows: [], sprint: null, activeSprint: null });
  });
});

describe("Burndown before any sprint has run (BR-4, Stitch 16b)", () => {
  it("selects the head of the planned queue with its dates", async () => {
    const s = await seed("bd1");
    await prisma.sprint.create({
      data: { projectId: s.project.id, name: "Sprint 2", position: 1, startDate: new Date("2026-12-21"), endDate: new Date("2027-01-01") },
    });
    const first = await prisma.sprint.create({
      data: { projectId: s.project.id, name: "Sprint 1", position: 0, startDate: new Date("2026-12-07"), endDate: new Date("2026-12-18") },
    });
    const one = await issue(s, "x", "TODO");
    await prisma.issue.update({ where: { id: one.id }, data: { sprintId: first.id } });

    const data = (await ReportService.runReport(s.actor, s.project.id, "burndown")).data as BurndownData;
    expect(data).toMatchObject({
      selectedSprintId: first.id,
      sprintName: "Sprint 1",
      sprintStatus: "PLANNED",
      startDate: "2026-12-07",
      endDate: "2026-12-18",
      series: null,
      reasonCode: "NOT_STARTED",
      issueCount: 1,
    });
  });
});
