import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/shared/types/actor";

// Service-layer unit tests per docs/02_Modules/03_projects.md acceptance
// criteria — repository and audit log are mocked (Coding Standards §8).
vi.mock("@/features/projects/repositories/project.repository", () => ({
  ProjectRepository: {
    findUsersByEmail: vi.fn(),
    listActiveWithMembership: vi.fn(),
    findById: vi.fn(),
    findByKey: vi.fn(),
    createWithLead: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    listMembers: vi.fn(),
    findMember: vi.fn(),
    findMemberById: vi.fn(),
    findMemberIncludingRemoved: vi.fn(),
    addMember: vi.fn(),
    restoreMember: vi.fn(),
    updateMemberRole: vi.fn(),
    removeMember: vi.fn(),
    countLeads: vi.fn(),
  },
  RequestAlreadyDecided: class RequestAlreadyDecided extends Error {},
}));

vi.mock("@/features/admin/services/organization.service", () => ({
  OrganizationService: { projectCreationPolicy: vi.fn() },
}));

vi.mock("@/features/admin/services/audit-log.service", () => ({
  AuditLogService: { record: vi.fn() },
}));

import { ProjectRepository } from "@/features/projects/repositories/project.repository";
import { AuditLogService } from "@/features/admin/services/audit-log.service";
import { OrganizationService } from "@/features/admin/services/organization.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { ConflictError, ForbiddenError, ValidationError } from "@/shared/lib/errors";

const repo = vi.mocked(ProjectRepository);
const audit = vi.mocked(AuditLogService);
const org = vi.mocked(OrganizationService);

const actor: Actor = { userId: "user-1", orgRole: "MEMBER", organizationId: "org-1" };
const orgAdminActor: Actor = { userId: "admin-1", orgRole: "ADMIN", organizationId: "org-1" };

const baseProject = {
  id: "proj-1",
  organizationId: "org-1",
  key: "ENG",
  name: "Engineering",
  description: null,
  status: "ACTIVE" as const,
  issueKeyCounter: 0,
    enforceTransitions: false,
  clientId: null,
  currency: null,
  defaultBillable: null,
  createdAt: new Date("2026-07-13T00:00:00Z"),
  updatedAt: new Date("2026-07-13T00:00:00Z"),
  createdBy: "user-1",
  updatedBy: null,
  deletedAt: null,
};

const leadMembership = {
  id: "member-1",
  projectId: "proj-1",
  userId: "user-1",
  role: "LEAD" as const,
  createdAt: new Date(),
  updatedAt: new Date(),
  createdBy: "user-1",
  updatedBy: null,
  deletedAt: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  org.projectCreationPolicy.mockResolvedValue("EVERYONE");
});

describe("ProjectService.listActive", () => {
  it("leaves archived projects out of what a filter can name (FILT-24)", async () => {
    repo.listActiveWithMembership.mockResolvedValue([
      { ...baseProject, members: [] },
      { ...baseProject, id: "proj-2", key: "OLD", status: "ARCHIVED" as const, members: [] },
    ]);
    const result = await ProjectService.listActive(actor);
    expect(result.map((p) => p.id)).toEqual(["proj-1"]);
  });
});

describe("ProjectService.create", () => {
  it("creates the project with the creator as LEAD (BR-1)", async () => {
    repo.findByKey.mockResolvedValue(null);
    repo.createWithLead.mockResolvedValue(baseProject);

    const result = await ProjectService.create(actor, {
      key: "ENG",
      name: "Engineering",
    });

    expect(repo.createWithLead).toHaveBeenCalledWith(
      expect.objectContaining({ creatorId: "user-1", key: "ENG" }),
    );
    expect(result.myRole).toBe("LEAD");
  });

  it("rejects a duplicate key with a conflict (BR-2)", async () => {
    repo.findByKey.mockResolvedValue(baseProject);

    await expect(
      ProjectService.create(actor, { key: "ENG", name: "Another" }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("refuses a member without CREATE_PROJECTS when creation is restricted (BR-14)", async () => {
    org.projectCreationPolicy.mockResolvedValue("RESTRICTED");

    await expect(ProjectService.create(actor, { key: "ENG", name: "Eng" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(org.projectCreationPolicy).toHaveBeenCalledWith("org-1");
    expect(repo.createWithLead).not.toHaveBeenCalled();
  });

  it("lets an admin and a granted member create when restricted (BR-14)", async () => {
    org.projectCreationPolicy.mockResolvedValue("RESTRICTED");
    repo.findByKey.mockResolvedValue(null);
    repo.createWithLead.mockResolvedValue(baseProject);

    await ProjectService.create(orgAdminActor, { key: "ENG", name: "Eng" });
    await ProjectService.create({ ...actor, grants: ["CREATE_PROJECTS"] }, { key: "ENG", name: "Eng" });
    expect(repo.createWithLead).toHaveBeenCalledTimes(2);
  });

  it("an approved request makes the requester LEAD, in the same transaction (BR-19)", async () => {
    repo.findByKey.mockResolvedValue(null);
    repo.createWithLead.mockResolvedValue(baseProject);

    await ProjectService.createForRequest(orgAdminActor, { key: "ENG", name: "Eng" }, {
      requestId: "req-1",
      requesterId: "user-9",
    });
    expect(repo.createWithLead).toHaveBeenCalledWith(
      expect.objectContaining({ creatorId: "admin-1", leadId: "user-9", requestId: "req-1" }),
    );
  });
});

describe("RBAC — org ADMIN is an effective project LEAD (ADR-0024)", () => {
  it("allows a project update from an org ADMIN who is not a project member", async () => {
    repo.findById.mockResolvedValue(baseProject);
    repo.findMember.mockResolvedValue(null); // no membership row…
    repo.update.mockResolvedValue({ ...baseProject, name: "Renamed" });

    // …but elevated to LEAD, so the update succeeds (ADR-0024).
    const result = await ProjectService.update(orgAdminActor, "proj-1", { name: "Renamed" });
    expect(result.name).toBe("Renamed");
  });

  it("rejects an update from a plain MEMBER of the project", async () => {
    repo.findById.mockResolvedValue(baseProject);
    repo.findMember.mockResolvedValue({ ...leadMembership, role: "MEMBER" });

    await expect(
      ProjectService.update(actor, "proj-1", { name: "Renamed" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("last-LEAD protection (BR-3)", () => {
  it("rejects demoting the only LEAD", async () => {
    repo.findById.mockResolvedValue(baseProject);
    repo.findMember.mockResolvedValue(leadMembership);
    repo.findMemberById.mockResolvedValue(leadMembership);
    repo.countLeads.mockResolvedValue(1);

    await expect(
      ProjectService.changeMemberRole(actor, "proj-1", "member-1", {
        role: "MEMBER",
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("rejects removing the only LEAD", async () => {
    repo.findById.mockResolvedValue(baseProject);
    repo.findMember.mockResolvedValue(leadMembership);
    repo.findMemberById.mockResolvedValue(leadMembership);
    repo.countLeads.mockResolvedValue(1);

    await expect(
      ProjectService.removeMember(actor, "proj-1", "member-1"),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("audit-logs who was removed, and with which role", async () => {
    repo.findById.mockResolvedValue(baseProject);
    repo.findMember.mockResolvedValue(leadMembership);
    repo.findMemberById.mockResolvedValue({
      ...leadMembership,
      id: "member-2",
      userId: "user-2",
      role: "VIEWER",
    });

    await ProjectService.removeMember(actor, "proj-1", "member-2");
    expect(audit.record).toHaveBeenCalledWith({
      organizationId: "org-1",
      actorId: "user-1",
      action: "PROJECT_MEMBER_REMOVED",
      entityType: "ProjectMember",
      entityId: "member-2",
      beforeData: { projectId: "proj-1", userId: "user-2", role: "VIEWER" },
    });
  });

  it("allows demoting a LEAD when another LEAD remains, and audit-logs it", async () => {
    repo.findById.mockResolvedValue(baseProject);
    repo.findMember.mockResolvedValue(leadMembership);
    repo.findMemberById.mockResolvedValue(leadMembership);
    repo.countLeads.mockResolvedValue(2);
    repo.updateMemberRole.mockResolvedValue({ ...leadMembership, role: "MEMBER" });

    await ProjectService.changeMemberRole(actor, "proj-1", "member-1", {
      role: "MEMBER",
    });

    expect(repo.updateMemberRole).toHaveBeenCalledWith("member-1", "MEMBER", "user-1");
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "ROLE_CHANGED" }),
    );
  });
});

describe("archived projects are read-only for membership (BR-4)", () => {
  it("rejects adding a member to an ARCHIVED project", async () => {
    repo.findById.mockResolvedValue({ ...baseProject, status: "ARCHIVED" });
    repo.findMember.mockResolvedValue(leadMembership);

    await expect(
      ProjectService.addMember(actor, "proj-1", {
        email: "new@consint.ai",
        role: "MEMBER",
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });
});

describe("adding members by email (BR-6, spec change 2026-07-13)", () => {
  it("rejects an email that matches no active user", async () => {
    repo.findById.mockResolvedValue(baseProject);
    repo.findMember.mockResolvedValue(leadMembership);
    repo.findUsersByEmail.mockResolvedValue([]);

    await expect(
      ProjectService.addMember(actor, "proj-1", {
        email: "ghost@consint.ai",
        role: "MEMBER",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("refuses an email two active accounts share apart from case (BR-1a)", async () => {
    repo.findById.mockResolvedValue(baseProject);
    repo.findMember.mockResolvedValue(leadMembership);
    repo.findUsersByEmail.mockResolvedValue([
      { id: "user-2", isActive: true },
      { id: "user-3", isActive: true },
    ]);

    await expect(
      ProjectService.addMember(actor, "proj-1", { email: "bob@consint.ai", role: "MEMBER" }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(repo.findUsersByEmail).toHaveBeenCalledWith(actor.organizationId, "bob@consint.ai");
  });

  it("rejects a deactivated account", async () => {
    repo.findById.mockResolvedValue(baseProject);
    repo.findMember.mockResolvedValue(leadMembership);
    repo.findUsersByEmail.mockResolvedValue([{ id: "user-2", isActive: false }]);

    await expect(
      ProjectService.addMember(actor, "proj-1", { email: "old@consint.ai", role: "MEMBER" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("restores a previously removed member instead of inserting a duplicate", async () => {
    repo.findById.mockResolvedValue(baseProject);
    repo.findMember.mockResolvedValue(leadMembership);
    repo.findUsersByEmail.mockResolvedValue([{ id: "user-2", isActive: true }]);
    const removedRow = {
      ...leadMembership,
      id: "member-2",
      userId: "user-2",
      role: "MEMBER" as const,
      deletedAt: new Date(),
    };
    repo.findMemberIncludingRemoved.mockResolvedValue(removedRow);
    repo.restoreMember.mockResolvedValue({ ...removedRow, deletedAt: null });
    repo.listMembers.mockResolvedValue([
      {
        ...removedRow,
        deletedAt: null,
        user: {
          id: "user-2",
          name: "Rejoined User",
          email: "rejoined@consint.ai",
          avatarUrl: null,
        },
      },
    ]);

    const member = await ProjectService.addMember(actor, "proj-1", {
      email: "rejoined@consint.ai",
      role: "MEMBER",
    });

    expect(repo.restoreMember).toHaveBeenCalledWith("member-2", "MEMBER", "user-1");
    expect(repo.addMember).not.toHaveBeenCalled();
    expect(member.name).toBe("Rejoined User");
    expect(audit.record).toHaveBeenCalledWith({
      organizationId: "org-1",
      actorId: "user-1",
      action: "PROJECT_MEMBER_ADDED",
      entityType: "ProjectMember",
      entityId: "member-2",
      afterData: { projectId: "proj-1", userId: "user-2", role: "MEMBER" },
    });
  });
});

describe("ProjectService.delete", () => {
  it("soft-deletes and writes an audit entry (BR-5, Security §5)", async () => {
    repo.findById.mockResolvedValue(baseProject);
    repo.findMember.mockResolvedValue(leadMembership);
    repo.softDelete.mockResolvedValue({ ...baseProject, deletedAt: new Date() });

    await ProjectService.delete(actor, "proj-1");

    expect(repo.softDelete).toHaveBeenCalledWith("proj-1", "user-1");
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "PROJECT_DELETED", entityId: "proj-1" }),
    );
  });
});
