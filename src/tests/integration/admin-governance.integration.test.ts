import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/db";
import { AuditLogService } from "@/features/admin/services/audit-log.service";
import { BackfillService } from "@/features/code-integration/services/backfill.service";
import { CodeIntegrationService } from "@/features/code-integration/services/code-integration.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { UserManagementService } from "@/features/user-management/services/user-management.service";
import { ForbiddenError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";

// Integration — real Postgres. Stitch 25's data (ADR-0081): the audit log
// names its people, rules and connections and the items they touched, a day
// `to` includes that whole day in the viewer's zone, the backfill window is
// editable, and the backfill status has each repository's newest run.

async function reset() {
  await prisma.$executeRawUnsafe('TRUNCATE "organizations" RESTART IDENTITY CASCADE');
}
beforeEach(reset);
afterAll(() => prisma.$disconnect());

async function seed(tag: string) {
  const org = await prisma.organization.create({ data: { name: `Org ${tag}`, domain: `${tag}.example.com` } });
  const mk = (name: string, orgRole: "ADMIN" | "MEMBER") =>
    prisma.user.create({ data: { organizationId: org.id, email: `${name}-${tag}@x.com`, name, orgRole } });
  const arin = await mk("Arin Yadav", "ADMIN");
  const priya = await mk("Priya Sharma", "MEMBER");
  const rahul = await mk("Rahul Mehta", "MEMBER");
  const admin: Actor = { userId: arin.id, orgRole: "ADMIN", organizationId: org.id };
  const member: Actor = { userId: priya.id, orgRole: "MEMBER", organizationId: org.id };
  return { org, arin, priya, rahul, admin, member };
}

describe("the audit log names what it shows (ADR-0081 §2)", () => {
  it("resolves a person, a rule, a connection and the item, and writes the sentence", async () => {
    const s = await seed("names");
    const project = await ProjectService.create(s.admin, { key: "PL", name: "Platform" });
    const issue = await IssueService.create(s.admin, project.id, { type: "BUG", title: "Login", priority: "MEDIUM" });
    const rule = await prisma.automationRule.create({
      data: {
        organizationId: s.org.id,
        projectId: project.id,
        name: "Route new bugs to triage",
        trigger: "ISSUE_CREATED",
        conditions: [],
        actions: [],
      },
    });
    const connection = await CodeIntegrationService.create(s.admin, {
      name: "GitLab (self-managed)",
      provider: "GITLAB",
      baseUrl: "https://gitlab.example.com",
    });

    // A rule assigned it (ADR-0050 §4), a merge moved it (34/BR-7), Arin
    // promoted Rahul.
    await AuditLogService.record({
      organizationId: s.org.id,
      actorId: rule.id,
      action: "ISSUE_ASSIGNEE_CHANGED",
      entityType: "Issue",
      entityId: issue.id,
      beforeData: { assigneeId: null },
      afterData: { assigneeId: s.priya.id },
    });
    await AuditLogService.record({
      organizationId: s.org.id,
      actorId: connection.id,
      action: "ISSUE_STATUS_CHANGED",
      entityType: "Issue",
      entityId: issue.id,
      beforeData: { status: "In Review", category: "IN_REVIEW" },
      afterData: { status: "Done", category: "DONE" },
    });
    await UserManagementService.update(s.admin, s.rahul.id, { orgRole: "ADMIN" });

    const { data } = await AuditLogService.list(s.admin, { page: 1, pageSize: 25 });
    const byAction = Object.fromEntries(data.map((d) => [d.action, d]));

    expect(byAction.ISSUE_ASSIGNEE_CHANGED!.actor).toEqual({
      kind: "AUTOMATION",
      id: rule.id,
      name: "Route new bugs to triage",
      avatarUrl: null,
    });
    expect(byAction.ISSUE_ASSIGNEE_CHANGED!.summary.parts.map((p) => p.text).join(" ")).toBe(
      `assigned ${issue.key} to Priya Sharma`,
    );
    expect(byAction.ISSUE_ASSIGNEE_CHANGED!.entity).toEqual({
      type: "Issue",
      label: "Issue",
      name: issue.key,
      href: `/projects/${project.id}/issues/${issue.id}`,
    });

    expect(byAction.ISSUE_STATUS_CHANGED!.actor).toMatchObject({ kind: "CONNECTION", name: "GitLab (self-managed)" });
    expect(byAction.ISSUE_STATUS_CHANGED!.summary).toMatchObject({ from: "In Review", to: "Done" });

    const promoted = byAction.USER_ROLE_CHANGED!;
    expect(promoted.actor).toMatchObject({ kind: "USER", name: "Arin Yadav" });
    expect(promoted.summary).toMatchObject({ from: "Member", to: "Admin", toTone: "violet" });
    expect(promoted.summary.parts[0]!.text).toBe("changed Rahul Mehta's role");
    expect(promoted.entity).toEqual({
      type: "User",
      label: "User",
      name: "Rahul Mehta",
      href: "/admin/users?q=Rahul+Mehta",
    });
  });

  it("links only what still exists: a deleted issue keeps its name but loses its link (BR-2a)", async () => {
    const s = await seed("live");
    const project = await ProjectService.create(s.admin, { key: "LV", name: "Live" });
    const kept = await IssueService.create(s.admin, project.id, { type: "TASK", title: "Kept", priority: "MEDIUM" });
    const gone = await IssueService.create(s.admin, project.id, { type: "TASK", title: "Gone", priority: "MEDIUM" });
    await prisma.issue.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });
    for (const issue of [kept, gone]) {
      await AuditLogService.record({
        organizationId: s.org.id,
        actorId: s.arin.id,
        action: "ISSUE_UPDATED",
        entityType: "Issue",
        entityId: issue.id,
        afterData: { title: "x" },
      });
    }
    // A comment row links to the issue it names.
    await AuditLogService.record({
      organizationId: s.org.id,
      actorId: s.arin.id,
      action: "COMMENT_CREATED",
      entityType: "Comment",
      entityId: "c-1",
      afterData: { issueId: kept.id },
    });

    const { data } = await AuditLogService.list(s.admin, { page: 1, pageSize: 25 });
    const of = (entityId: string) => data.find((d) => d.entityId === entityId)!.entity;
    expect(of(kept.id)).toMatchObject({ name: kept.key, href: `/projects/${project.id}/issues/${kept.id}` });
    expect(of(gone.id)).toMatchObject({ name: gone.key, href: null });
    expect(of("c-1").href).toBe(`/projects/${project.id}/issues/${kept.id}`);

    // Everything in a deleted project loses its link too.
    await prisma.project.update({ where: { id: project.id }, data: { deletedAt: new Date() } });
    const after = await AuditLogService.list(s.admin, { page: 1, pageSize: 25 });
    expect(after.data.every((d) => d.entity.href === null || !d.entity.href.startsWith("/projects/"))).toBe(true);
  });

  it("filters to one actor (S-10)", async () => {
    const s = await seed("who");
    for (const [actorId, entityId] of [
      [s.arin.id, s.rahul.id],
      [s.priya.id, s.rahul.id],
      [s.arin.id, s.priya.id],
    ] as const) {
      await AuditLogService.record({
        organizationId: s.org.id,
        actorId,
        action: "USER_STATUS_CHANGED",
        entityType: "User",
        entityId,
        afterData: { isActive: true },
      });
    }
    const all = await AuditLogService.list(s.admin, { page: 1, pageSize: 25 });
    expect(all.pagination.total).toBe(3);
    const arins = await AuditLogService.list(s.admin, { page: 1, pageSize: 25, actorId: s.arin.id });
    expect(arins.pagination.total).toBe(2);
    expect(arins.data.every((d) => d.actor.id === s.arin.id)).toBe(true);
    // Another organization's id matches nothing here (F-1).
    const other = await seed("who2");
    const none = await AuditLogService.list(s.admin, { page: 1, pageSize: 25, actorId: other.arin.id });
    expect(none.pagination.total).toBe(0);
  });

  it("never names another organization's people", async () => {
    const a = await seed("ta");
    const b = await seed("tb");
    // A row in A that (wrongly) points at B's user must not leak B's name.
    await AuditLogService.record({
      organizationId: a.org.id,
      actorId: b.priya.id,
      action: "USER_STATUS_CHANGED",
      entityType: "User",
      entityId: b.rahul.id,
      afterData: { isActive: false },
    });
    const { data } = await AuditLogService.list(a.admin, { page: 1, pageSize: 25 });
    expect(data[0]!.actor.name).toBe("a removed user");
    expect(data[0]!.summary.parts[0]!.text).toBe("deactivated a removed user");
    expect(data[0]!.entity.href).toBeNull();
  });
});

describe("the From–To filter includes its last day (ADR-0081 §4)", () => {
  it("reads days in the viewer's zone", async () => {
    const s = await seed("days");
    const at = async (iso: string) => {
      const row = await AuditLogService.record({
        organizationId: s.org.id,
        actorId: s.arin.id,
        action: "TEAM_CREATED",
        entityType: "Team",
        entityId: iso,
      });
      await prisma.auditLog.update({ where: { id: row.id }, data: { createdAt: new Date(iso) } });
    };
    // In Kolkata (UTC+5:30): 16th 23:59, 17th 00:00, 17th 23:30, 18th 00:30.
    await at("2026-11-16T18:29:00Z");
    await at("2026-11-16T18:30:00Z");
    await at("2026-11-17T18:00:00Z");
    await at("2026-11-17T19:00:00Z");

    const day = await AuditLogService.list(s.admin, {
      page: 1,
      pageSize: 25,
      from: "2026-11-17",
      to: "2026-11-17",
      tz: "Asia/Kolkata",
    });
    expect(day.data.map((d) => d.entityId).sort()).toEqual(["2026-11-16T18:30:00Z", "2026-11-17T18:00:00Z"]);

    // A date-time `to` is still inclusive, as before.
    const exact = await AuditLogService.list(s.admin, { page: 1, pageSize: 25, to: "2026-11-16T18:30:00Z" });
    expect(exact.pagination.total).toBe(2);
  });
});

describe("Code: the window and each repository's last run (ADR-0081 §5–6)", () => {
  it("saves the backfill window, for an admin only", async () => {
    const s = await seed("window");
    const connection = await CodeIntegrationService.create(s.admin, {
      name: "GitLab",
      provider: "GITLAB",
      baseUrl: "https://gitlab.example.com",
    });
    expect(connection.backfillDays).toBe(90);
    const saved = await CodeIntegrationService.update(s.admin, connection.id, { backfillDays: 30 });
    expect(saved.backfillDays).toBe(30);
    await expect(
      CodeIntegrationService.update(s.member, connection.id, { backfillDays: 10 }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("returns the newest run of every repository, however many runs there are", async () => {
    const s = await seed("runs");
    const connection = await CodeIntegrationService.create(s.admin, {
      name: "GitLab",
      provider: "GITLAB",
      baseUrl: "https://gitlab.example.com",
    });
    const repo = (path: string) =>
      prisma.codeRepository.create({ data: { connectionId: connection.id, externalId: path, path, enabled: true } });
    const busy = await repo("platform/api-gateway");
    const quiet = await repo("billing/billing-api");
    const never = await repo("docs/handbook");

    const since = new Date("2026-08-01T00:00:00Z");
    // 25 runs on one repository used to push the other's only run out of the
    // newest 20 overall.
    await prisma.codeBackfillRun.create({
      data: {
        repositoryId: quiet.id,
        status: "SUCCEEDED",
        phase: "DONE",
        since,
        scanned: 828,
        linked: 255,
        createdAt: new Date("2026-11-01T00:00:00Z"),
        finishedAt: new Date("2026-11-01T01:00:00Z"),
      },
    });
    for (let i = 0; i < 25; i++) {
      await prisma.codeBackfillRun.create({
        data: {
          repositoryId: busy.id,
          status: i === 24 ? "PAUSED" : "SUCCEEDED",
          phase: i === 24 ? "COMMITS" : "DONE",
          since,
          linked: i,
          createdAt: new Date(Date.UTC(2026, 10, 2, i)),
        },
      });
    }

    const { runs } = await BackfillService.status(s.admin, connection.id);
    expect(runs).toHaveLength(2);
    const byRepo = Object.fromEntries(runs.map((r) => [r.repositoryId, r]));
    expect(byRepo[busy.id]).toMatchObject({ status: "PAUSED", linked: 24 });
    expect(byRepo[quiet.id]).toMatchObject({ status: "SUCCEEDED", scanned: 828, linked: 255 });
    expect(byRepo[never.id]).toBeUndefined();
  });
});
