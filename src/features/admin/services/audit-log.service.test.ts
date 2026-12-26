import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";
import { ForbiddenError } from "@/shared/lib/errors";

vi.mock("@/features/admin/repositories/audit-log.repository", () => ({
  AuditLogRepository: { create: vi.fn(), createMany: vi.fn(), list: vi.fn(), names: vi.fn() },
}));

import { AuditLogRepository } from "@/features/admin/repositories/audit-log.repository";
import { AuditLogService } from "./audit-log.service";

const repo = vi.mocked(AuditLogRepository);
const admin: Actor = { userId: "a", orgRole: "ADMIN", organizationId: "org-1" };
const member: Actor = { userId: "m", orgRole: "MEMBER", organizationId: "org-1" };

beforeEach(() => vi.resetAllMocks());

const noNames = {
  users: [],
  rules: [],
  connections: [],
  issues: [],
  projects: [],
  members: [],
  teams: [],
  sprints: [],
  labels: [],
  components: [],
  fields: [],
  organizationName: null,
};

describe("names on the page (ADR-0081 §2)", () => {
  const at = new Date("2026-11-17T10:24:00Z");
  const base = { beforeData: null, afterData: null, createdAt: at, issueId: null, organizationId: "org-1" };

  it("resolves a person, a rule, a connection and the system, in one batched read", async () => {
    repo.list.mockResolvedValue({
      rows: [
        { ...base, id: "1", actorId: "u-priya", action: "ISSUE_CREATED", entityType: "Issue", entityId: "i-1" },
        { ...base, id: "2", actorId: "rule-1", action: "ISSUE_ASSIGNEE_CHANGED", entityType: "Issue", entityId: "i-1", afterData: { assigneeId: "u-priya" } },
        { ...base, id: "3", actorId: "conn-1", action: "ISSUE_STATUS_CHANGED", entityType: "Issue", entityId: "i-1" },
        { ...base, id: "4", actorId: null, action: "SIGNIN_RATE_LIMITED", entityType: "User", entityId: "x@y.com" },
        { ...base, id: "5", actorId: "u-gone", action: "TEAM_CREATED", entityType: "Team", entityId: "t-1" },
      ],
      total: 5,
    } as never);
    repo.names.mockResolvedValue({
      ...noNames,
      users: [{ id: "u-priya", name: "Priya Sharma", avatarUrl: "/p.png", deletedAt: null }],
      rules: [{ id: "rule-1", name: "Route new bugs to triage" }],
      connections: [{ id: "conn-1", name: "GitLab (self-managed)" }],
      issues: [{ id: "i-1", key: "PL-163", projectId: "p-1", deletedAt: null, project: { deletedAt: null } }],
    } as never);

    const { data } = await AuditLogService.list(admin, { page: 1, pageSize: 25 });

    expect(repo.names).toHaveBeenCalledTimes(1);
    const ids = repo.names.mock.calls[0]![1];
    expect(new Set(ids.actors)).toEqual(new Set(["u-priya", "rule-1", "conn-1", "u-gone"]));
    expect(ids.issues).toEqual(["i-1"]);
    expect(ids.teams).toEqual(["t-1"]);
    // A sign-in refusal's entityId is an email, never looked up as an id.
    expect(ids.users).not.toContain("x@y.com");

    expect(data.map((d) => d.actor)).toEqual([
      { kind: "USER", id: "u-priya", name: "Priya Sharma", avatarUrl: "/p.png" },
      { kind: "AUTOMATION", id: "rule-1", name: "Route new bugs to triage", avatarUrl: null },
      { kind: "CONNECTION", id: "conn-1", name: "GitLab (self-managed)", avatarUrl: null },
      { kind: "SYSTEM", id: null, name: "System", avatarUrl: null },
      { kind: "USER", id: "u-gone", name: "a removed user", avatarUrl: null },
    ]);
    expect(data[1]!.summary.parts.map((p) => p.text).join(" ")).toBe("assigned PL-163 to Priya Sharma");
    expect(data[0]!.entity).toEqual({ type: "Issue", label: "Issue", name: "PL-163", href: "/projects/p-1/issues/i-1" });
  });

  it("passes a day `to` on as the start of the next day in the viewer's zone", async () => {
    repo.list.mockResolvedValue({ rows: [], total: 0 } as never);
    repo.names.mockResolvedValue(noNames as never);
    await AuditLogService.list(admin, { page: 1, pageSize: 25, from: "2026-11-17", to: "2026-11-17", tz: "Asia/Kolkata" });
    expect(repo.list).toHaveBeenCalledWith(
      expect.objectContaining({
        from: new Date("2026-11-16T18:30:00Z"),
        before: new Date("2026-11-17T18:30:00Z"),
      }),
    );
  });
});

it("list requires VIEW_AUDIT_LOG", async () => {
  await expect(
    AuditLogService.list(member, { page: 1, pageSize: 25 }),
  ).rejects.toBeInstanceOf(ForbiddenError);
});

it("list scopes to the org, maps rows, and returns pagination", async () => {
  repo.list.mockResolvedValue({
    rows: [
      {
        id: "al-1",
        actorId: "a",
        action: "ORG_SETTINGS_CHANGED",
        entityType: "Organization",
        entityId: "org-1",
        beforeData: { name: "x" },
        afterData: { name: "y" },
        createdAt: new Date("2026-07-23T00:00:00Z"),
      },
    ],
    total: 42,
  } as never);

  repo.names.mockResolvedValue(noNames as never);
  const result = await AuditLogService.list(admin, { page: 2, pageSize: 25 });
  expect(repo.list).toHaveBeenCalledWith(
    expect.objectContaining({ organizationId: "org-1", skip: 25, take: 25 }),
  );
  expect(result.pagination).toEqual({ page: 2, pageSize: 25, total: 42 });
  expect(result.data[0]).toMatchObject({ action: "ORG_SETTINGS_CHANGED", afterData: { name: "y" } });
});

describe("issueId on write (ADR-0061)", () => {
  const base = { organizationId: "org-1", actorId: "u", action: "X" };

  it("takes an Issue row's own id", async () => {
    await AuditLogService.record({ ...base, entityType: "Issue", entityId: "i-1" });
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ issueId: "i-1" }));
  });

  it("takes the issue a comment, file or work log names", async () => {
    await AuditLogService.recordMany([
      { ...base, entityType: "Comment", entityId: "c-1", afterData: { issueId: "i-2" } },
      { ...base, entityType: "WorkLog", entityId: "w-1", afterData: { issueId: null, timesheetId: "t" } },
      { ...base, entityType: "Project", entityId: "p-1" },
    ]);
    const rows = repo.createMany.mock.calls[0]![0];
    expect(rows.map((r) => r.issueId)).toEqual(["i-2", null, null]);
  });

  it("keeps an explicit issueId", async () => {
    await AuditLogService.record({ ...base, entityType: "Sprint", entityId: "s", issueId: "i-3" });
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ issueId: "i-3" }));
  });
});
