import { beforeEach, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/shared/lib/errors";

vi.mock("@/features/user-management/repositories/user-management.repository", () => ({
  UserManagementRepository: {
    list: vi.fn(),
    findByEmail: vi.fn(),
    findInOrg: vi.fn(),
    invite: vi.fn(),
    update: vi.fn(),
    countOtherActiveAdmins: vi.fn(),
    count: vi.fn(),
    grant: vi.fn(),
    revoke: vi.fn(),
  },
}));
vi.mock("@/features/admin/services/audit-log.service", () => ({
  AuditLogService: { record: vi.fn() },
}));
vi.mock("@/shared/lib/env", () => ({ getAllowedEmailDomains: vi.fn(() => []) }));

import { UserManagementRepository } from "@/features/user-management/repositories/user-management.repository";
import { AuditLogService } from "@/features/admin/services/audit-log.service";
import { getAllowedEmailDomains } from "@/shared/lib/env";
import { UserManagementService } from "./user-management.service";

const repo = vi.mocked(UserManagementRepository);
const audit = vi.mocked(AuditLogService);
const domains = vi.mocked(getAllowedEmailDomains);
const admin: Actor = { userId: "admin-1", orgRole: "ADMIN", organizationId: "org-1" };
const member: Actor = { userId: "m-1", orgRole: "MEMBER", organizationId: "org-1" };

function userRow(over: Partial<Record<string, unknown>> = {}) {
  return {
    id: "u-1",
    name: "Dev",
    email: "dev@x.com",
    avatarUrl: null,
    orgRole: "MEMBER",
    isActive: true,
    lastLoginAt: null,
    passwordHash: null,
    createdAt: new Date("2026-07-01"),
    capabilityGrants: [],
    ...over,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  domains.mockReturnValue([]);
});

it("all mutations require MANAGE_USERS (non-admin denied)", async () => {
  await expect(UserManagementService.list(member, { page: 1, pageSize: 25 })).rejects.toBeInstanceOf(ForbiddenError);
  await expect(
    UserManagementService.invite(member, { email: "a@x.com", name: "A", orgRole: "MEMBER" }),
  ).rejects.toBeInstanceOf(ForbiddenError);
  await expect(
    UserManagementService.update(member, "u-1", { isActive: false }),
  ).rejects.toBeInstanceOf(ForbiddenError);
});

it("invite rejects an out-of-domain email when an allow-list is set (BR-3)", async () => {
  domains.mockReturnValue(["consint.ai"]);
  await expect(
    UserManagementService.invite(admin, { email: "x@other.com", name: "X", orgRole: "MEMBER" }),
  ).rejects.toBeInstanceOf(ValidationError);
  expect(repo.invite).not.toHaveBeenCalled();
});

it("invite rejects a duplicate email (BR-2)", async () => {
  repo.findByEmail.mockResolvedValue(userRow() as never);
  await expect(
    UserManagementService.invite(admin, { email: "dev@x.com", name: "Dev", orgRole: "MEMBER" }),
  ).rejects.toBeInstanceOf(ConflictError);
});

it("invite creates the user and audits USER_INVITED", async () => {
  repo.findByEmail.mockResolvedValue(null);
  repo.invite.mockResolvedValue(userRow({ id: "new-1", email: "new@x.com", name: "New" }) as never);
  const dto = await UserManagementService.invite(admin, {
    email: "new@x.com",
    name: "New",
    orgRole: "MEMBER",
  });
  expect(dto.email).toBe("new@x.com");
  expect(audit.record).toHaveBeenCalledWith(
    expect.objectContaining({ action: "USER_INVITED", entityId: "new-1" }),
  );
});

it("update treats a user in another org as absent (F-1)", async () => {
  repo.findInOrg.mockResolvedValue(null);
  await expect(
    UserManagementService.update(admin, "u-9", { orgRole: "ADMIN" }),
  ).rejects.toBeInstanceOf(NotFoundError);
});

it("refuses to demote the last active admin (BR-5)", async () => {
  repo.findInOrg.mockResolvedValue(userRow({ id: "u-1", orgRole: "ADMIN", isActive: true }) as never);
  repo.countOtherActiveAdmins.mockResolvedValue(0);
  await expect(
    UserManagementService.update(admin, "u-1", { orgRole: "MEMBER" }),
  ).rejects.toBeInstanceOf(ConflictError);
  expect(repo.update).not.toHaveBeenCalled();
});

it("refuses to deactivate the last active admin (BR-5)", async () => {
  repo.findInOrg.mockResolvedValue(userRow({ id: "u-1", orgRole: "ADMIN", isActive: true }) as never);
  repo.countOtherActiveAdmins.mockResolvedValue(0);
  await expect(
    UserManagementService.update(admin, "u-1", { isActive: false }),
  ).rejects.toBeInstanceOf(ConflictError);
});

it("allows demoting an admin when another active admin remains, and audits the role change", async () => {
  repo.findInOrg.mockResolvedValue(userRow({ id: "u-1", orgRole: "ADMIN", isActive: true }) as never);
  repo.countOtherActiveAdmins.mockResolvedValue(1);
  repo.update.mockResolvedValue({ user: userRow({ id: "u-1", orgRole: "MEMBER", isActive: true }), revoked: [] } as never);
  const dto = await UserManagementService.update(admin, "u-1", { orgRole: "MEMBER" });
  expect(dto.orgRole).toBe("MEMBER");
  expect(audit.record).toHaveBeenCalledWith(
    expect.objectContaining({ action: "USER_ROLE_CHANGED", beforeData: { orgRole: "ADMIN" } }),
  );
});

it("deactivating a MEMBER is unaffected by the admin guard and audits status", async () => {
  repo.findInOrg.mockResolvedValue(userRow({ id: "u-2", orgRole: "MEMBER", isActive: true }) as never);
  repo.update.mockResolvedValue({ user: userRow({ id: "u-2", orgRole: "MEMBER", isActive: false }), revoked: [] } as never);
  await UserManagementService.update(admin, "u-2", { isActive: false });
  expect(repo.countOtherActiveAdmins).not.toHaveBeenCalled();
  expect(audit.record).toHaveBeenCalledWith(
    expect.objectContaining({ action: "USER_STATUS_CHANGED", afterData: { isActive: false } }),
  );
});

it("list scopes to the org and maps pagination", async () => {
  repo.list.mockResolvedValue({ rows: [userRow()], total: 1 } as never);
  const page = await UserManagementService.list(admin, { page: 1, pageSize: 25 });
  expect(repo.list).toHaveBeenCalledWith(expect.objectContaining({ organizationId: "org-1", skip: 0, take: 25 }));
  expect(page.data[0]?.email).toBe("dev@x.com");
  expect(page.pagination.total).toBe(1);
});

it("refuses any change to your own role or status, even with other admins (BR-9, ADR-0080)", async () => {
  repo.findInOrg.mockResolvedValue(userRow({ id: "admin-1", orgRole: "ADMIN", isActive: true }) as never);
  repo.countOtherActiveAdmins.mockResolvedValue(3);
  for (const input of [{ orgRole: "MEMBER" as const }, { isActive: false }]) {
    await expect(UserManagementService.update(admin, "admin-1", input)).rejects.toThrow(
      "You can't change your own role or deactivate yourself.",
    );
  }
  expect(repo.update).not.toHaveBeenCalled();
  expect(audit.record).not.toHaveBeenCalled();
});

it("lets a no-op update of your own row through (nothing changes)", async () => {
  repo.findInOrg.mockResolvedValue(userRow({ id: "admin-1", orgRole: "ADMIN", isActive: true }) as never);
  repo.update.mockResolvedValue({ user: userRow({ id: "admin-1", orgRole: "ADMIN", isActive: true }), revoked: [] } as never);
  const dto = await UserManagementService.update(admin, "admin-1", { orgRole: "ADMIN", isActive: true });
  expect(dto.orgRole).toBe("ADMIN");
  expect(audit.record).not.toHaveBeenCalled();
});

it("totals count the org once per tile filter, and need MANAGE_USERS (ADR-0080)", async () => {
  repo.count.mockImplementation(
    (f) =>
      Promise.resolve(
        f.status === "active" ? 497 : f.status === "inactive" ? 15 : f.role === "ADMIN" ? 3 : 512,
      ) as never,
  );
  await expect(UserManagementService.totals(admin)).resolves.toEqual({
    all: 512,
    active: 497,
    deactivated: 15,
    admins: 3,
  });
  expect(repo.count).toHaveBeenCalledWith({ organizationId: "org-1" });
  expect(repo.count).toHaveBeenCalledWith({ organizationId: "org-1", role: "ADMIN" });
  await expect(UserManagementService.totals(member)).rejects.toBeInstanceOf(ForbiddenError);
});

// ── Capability grants (ADR-0083, 14_user_management BR-10–BR-13) ──────────

it("grants VIEW_TIME_REPORTS to an active member once, and audits it", async () => {
  repo.findInOrg.mockResolvedValue(userRow() as never);
  repo.grant.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await UserManagementService.grantCapability(admin, "u-1", "VIEW_TIME_REPORTS");
  await UserManagementService.grantCapability(admin, "u-1", "VIEW_TIME_REPORTS");
  const granted = audit.record.mock.calls.filter(([e]) => e.action === "CAPABILITY_GRANTED");
  expect(granted).toHaveLength(1);
  expect(granted[0]![0]).toMatchObject({ entityId: "u-1", afterData: { capability: "VIEW_TIME_REPORTS" } });
});

it("refuses a capability off the allow-list with 422, before touching the person", async () => {
  await expect(UserManagementService.grantCapability(admin, "u-1", "MANAGE_USERS")).rejects.toBeInstanceOf(
    ValidationError,
  );
  expect(repo.findInOrg).not.toHaveBeenCalled();
});

it("refuses to grant to an admin (yourself included) or a deactivated person with 409", async () => {
  repo.findInOrg.mockResolvedValueOnce(userRow({ id: "admin-1", orgRole: "ADMIN" }) as never);
  await expect(UserManagementService.grantCapability(admin, "admin-1", "VIEW_TIME_REPORTS")).rejects.toThrow(
    "Admins already see everyone's time.",
  );
  repo.findInOrg.mockResolvedValueOnce(userRow({ isActive: false, name: "Vikram Rao" }) as never);
  await expect(UserManagementService.grantCapability(admin, "u-1", "VIEW_TIME_REPORTS")).rejects.toThrow(
    "Reactivate Vikram Rao first.",
  );
  expect(repo.grant).not.toHaveBeenCalled();
});

it("only MANAGE_USERS grants or revokes", async () => {
  await expect(UserManagementService.grantCapability(member, "u-1", "VIEW_TIME_REPORTS")).rejects.toBeInstanceOf(
    ForbiddenError,
  );
  await expect(UserManagementService.revokeCapability(member, "u-1", "VIEW_TIME_REPORTS")).rejects.toBeInstanceOf(
    ForbiddenError,
  );
});

it("revokes from a deactivated person, idempotently", async () => {
  repo.findInOrg.mockResolvedValue(userRow({ isActive: false }) as never);
  repo.revoke.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await UserManagementService.revokeCapability(admin, "u-1", "VIEW_TIME_REPORTS");
  await UserManagementService.revokeCapability(admin, "u-1", "VIEW_TIME_REPORTS");
  expect(audit.record.mock.calls.filter(([e]) => e.action === "CAPABILITY_REVOKED")).toHaveLength(1);
});

it("promotion to ADMIN revokes grants in the same write and audits each (BR-13)", async () => {
  repo.findInOrg.mockResolvedValue(userRow() as never);
  repo.update.mockResolvedValue({
    user: userRow({ orgRole: "ADMIN" }),
    revoked: ["VIEW_TIME_REPORTS"],
  } as never);
  await UserManagementService.update(admin, "u-1", { orgRole: "ADMIN" });
  expect(repo.update).toHaveBeenCalledWith("u-1", expect.objectContaining({ revokeGrants: true }));
  const revoked = audit.record.mock.calls.filter(([e]) => e.action === "CAPABILITY_REVOKED");
  expect(revoked[0]![0]).toMatchObject({ afterData: { capability: "VIEW_TIME_REPORTS", reason: "promoted to admin" } });
});

it("a demotion or a status change revokes nothing", async () => {
  repo.findInOrg.mockResolvedValue(userRow({ orgRole: "ADMIN" }) as never);
  repo.countOtherActiveAdmins.mockResolvedValue(2);
  repo.update.mockResolvedValue({ user: userRow(), revoked: [] } as never);
  await UserManagementService.update(admin, "u-1", { orgRole: "MEMBER" });
  expect(repo.update).toHaveBeenCalledWith("u-1", expect.objectContaining({ revokeGrants: false }));
});
