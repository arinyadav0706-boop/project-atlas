import { TimesheetAdminService } from "@/features/timesheets/services/timesheet-admin.service";
import { resolveEmailMatches } from "@/features/authentication/lib/email";
import {
  ProjectRepository,
  RequestAlreadyDecided,
} from "@/features/projects/repositories/project.repository";
import { AuditLogService } from "@/features/admin/services/audit-log.service";
import { OrganizationService } from "@/features/admin/services/organization.service";
import {
  canCreateProjects,
  CREATE_REFUSED_MESSAGE,
} from "@/features/projects/lib/project-creation";
import { AuditAction } from "@/features/admin/audit/audit-actions";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import {
  PROJECT_HEADER_FACES,
  type ProjectDto,
  type ProjectHeaderMembersDto,
  type ProjectMemberDto,
  type ProjectRoleDto,
} from "@/features/projects/types/project.types";
import type {
  AddProjectMemberInput,
  CreateProjectInput,
  UpdateProjectInput,
  UpdateProjectMemberInput,
} from "@/features/projects/validation/project.schemas";
// Pure permission engine (ADR-0024) — imported here, not PermissionService,
// to avoid a cycle (PermissionService depends on ProjectService).
import { elevate, canManageProject } from "@/features/authorization/permission";

// Business rules from docs/02_Modules/03_projects.md. RBAC is enforced here,
// server-side, on the caller's EFFECTIVE project role via elevate() — an org
// ADMIN is an effective LEAD on every project in its org (ADR-0024, 15_roles.md).

type ProjectRecord = NonNullable<
  Awaited<ReturnType<typeof ProjectRepository.findById>>
>;

function toDto(project: ProjectRecord, myRole: ProjectRoleDto | null): ProjectDto {
  return {
    id: project.id,
    key: project.key,
    name: project.name,
    description: project.description,
    status: project.status,
    createdAt: project.createdAt.toISOString(),
    clientId: project.clientId,
    defaultBillable: project.defaultBillable,
    myRole,
  };
}

// Tenant scope (F-1): a project outside the caller's org is treated as absent
// — never reveal existence or content across organizations.
async function requireProject(projectId: string, actor: Actor) {
  const project = await ProjectRepository.findById(projectId);
  if (!project || project.organizationId !== actor.organizationId) {
    throw new NotFoundError("Project not found.");
  }
  return project;
}

async function requireLead(projectId: string, actor: Actor) {
  // Effective role: org admins are LEAD on every project in their org
  // (ADR-0024). Callers org-scope the project first, so this never crosses F-1.
  const membership = await ProjectRepository.findMember(projectId, actor.userId);
  if (!canManageProject(elevate(actor, membership?.role ?? null))) {
    throw new ForbiddenError("Only a project LEAD can perform this action.");
  }
}

// BR-1, BR-2, BR-10: key unique per org for good. The one create path: a direct
// create and an approved request (BR-19) both come through here, so they share
// the key rules, the messages and the workflow-seeding transaction.
async function createProject(
  actor: Actor,
  input: CreateProjectInput,
  fromRequest?: { requestId: string; requesterId: string },
): Promise<ProjectRecord> {
  const organizationId = actor.organizationId;
  const existing = await ProjectRepository.findByKey(organizationId, input.key);
  if (existing) {
    throw new ConflictError(
      existing.deletedAt
        ? `${input.key} belonged to a project that was deleted. Choose another key.`
        : `${input.key} is already used by another project.`,
    );
  }
  try {
    return await ProjectRepository.createWithLead({
      organizationId,
      key: input.key,
      name: input.name,
      description: input.description || null,
      creatorId: actor.userId,
      leadId: fromRequest?.requesterId,
      requestId: fromRequest?.requestId,
    });
  } catch (error) {
    if (error instanceof RequestAlreadyDecided) {
      throw new ConflictError("Someone already answered this request.");
    }
    // Two people chose the same key at the same moment.
    if ((error as { code?: string }).code === "P2002") {
      throw new ConflictError(`${input.key} is already used by another project.`);
    }
    throw error;
  }
}

export interface ProjectContext {
  id: string;
  organizationId: string;
  key: string;
  name: string;
  status: "ACTIVE" | "ARCHIVED";
  /// Restricted status transitions (30_workflow BR-10). Carried here because
  /// every status write already resolves the context, so the guard costs no
  /// extra query.
  enforceTransitions: boolean;
}

export const ProjectService = {
  // --- Cross-feature seam (other features depend on these, never on
  // ProjectRepository directly — Feature Architecture §4). ---

  // Non-deleted project context for a sibling feature (e.g. Issues) to
  // check existence, archived state, and org scope. Returns null if absent.
  async getContext(projectId: string): Promise<ProjectContext | null> {
    const project = await ProjectRepository.findById(projectId);
    if (!project) return null;
    return {
      id: project.id,
      organizationId: project.organizationId,
      key: project.key,
      name: project.name,
      status: project.status,
      enforceTransitions: project.enforceTransitions,
    };
  },

  // The user's role in a project, or null if not a member. Used by sibling
  // features for RBAC and for validating assignee membership.
  async getMemberRole(
    projectId: string,
    userId: string,
  ): Promise<ProjectRoleDto | null> {
    const membership = await ProjectRepository.findMember(projectId, userId);
    return membership?.role ?? null;
  },

  // Whether the actor is LEAD of any live project in their org — the curator
  // signal for org-wide label management (ADR-0018 BR-2).
  async isLeadAnywhere(actor: Actor): Promise<boolean> {
    // Org admins are effective LEAD on every project (ADR-0024).
    if (actor.orgRole === "ADMIN") return true;
    const count = await ProjectRepository.countLeadMemberships(
      actor.userId,
      actor.organizationId,
    );
    return count > 0;
  },

  // BR-7: all authenticated employees can view all non-deleted projects;
  // membership governs edit rights, not visibility.
  async list(actor: Actor): Promise<ProjectDto[]> {
    const organizationId = actor.organizationId;
    const projects = await ProjectRepository.listActiveWithMembership(
      organizationId,
      actor.userId,
    );
    // myRole reflects the effective role so admins see LEAD controls (ADR-0024).
    return projects.map((project) =>
      toDto(project, elevate(actor, project.members[0]?.role ?? null)),
    );
  },

  // The projects a filter can name (FILT-24): an archived project's issues are
  // in no issue list (22_saved_views BR-2, BR-2b), so a picker offering it
  // would match nothing and its "All (N)" would count more than the list reads.
  async listActive(actor: Actor): Promise<ProjectDto[]> {
    return (await this.list(actor)).filter((project) => project.status === "ACTIVE");
  },

  // BR-1: creator becomes LEAD. BR-14 (ADR-0090): the org's policy decides
  // who may create at all.
  async create(actor: Actor, input: CreateProjectInput): Promise<ProjectDto> {
    const policy = await OrganizationService.projectCreationPolicy(actor.organizationId);
    if (!canCreateProjects(actor, policy)) throw new ForbiddenError(CREATE_REFUSED_MESSAGE);
    return toDto(await createProject(actor, input), "LEAD");
  },

  // BR-19: an approved request. The caller (ProjectRequestService) has checked
  // the reviewer and the request; the requester becomes LEAD and the request is
  // marked APPROVED in the same transaction. The reviewer's view of the new
  // project is their effective role, which is LEAD only for an admin.
  async createForRequest(
    actor: Actor,
    input: CreateProjectInput,
    request: { requestId: string; requesterId: string },
  ): Promise<ProjectDto> {
    const project = await createProject(actor, input, request);
    return toDto(project, elevate(actor, null));
  },

  async get(actor: Actor, projectId: string): Promise<ProjectDto> {
    const project = await requireProject(projectId, actor);
    const membership = await ProjectRepository.findMember(projectId, actor.userId);
    return toDto(project, elevate(actor, membership?.role ?? null));
  },

  // LEAD-only. Status changes (archive/unarchive) are settings, allowed
  // even while ARCHIVED — BR-4's read-only rule applies to project
  // content (issues, sprints, membership), not to LEAD settings.
  async update(
    actor: Actor,
    projectId: string,
    input: UpdateProjectInput,
  ): Promise<ProjectDto> {
    const before = await requireProject(projectId, actor);
    await requireLead(projectId, actor);
    // An archived client the project already has may stay (39 BR-13); only a
    // newly chosen one must be active.
    if (input.clientId && input.clientId !== before.clientId) {
      await TimesheetAdminService.assertActiveClient(actor.organizationId, input.clientId);
    }
    const updated = await ProjectRepository.update(projectId, input, actor.userId);
    // A project's client and billable default decide how time is billed
    // (39 BR-15), so changing them is part of the audit trail.
    if (
      (input.clientId !== undefined && input.clientId !== before.clientId) ||
      (input.defaultBillable !== undefined && input.defaultBillable !== before.defaultBillable)
    ) {
      await AuditLogService.record({
        organizationId: before.organizationId,
        actorId: actor.userId,
        action: "PROJECT_UPDATED",
        entityType: "Project",
        entityId: projectId,
        beforeData: { clientId: before.clientId, defaultBillable: before.defaultBillable },
        afterData: { clientId: updated.clientId, defaultBillable: updated.defaultBillable },
      });
    }
    return toDto(updated, "LEAD");
  },

  // BR-5: soft delete, audit-logged (Security Architecture §5).
  async delete(actor: Actor, projectId: string): Promise<void> {
    const project = await requireProject(projectId, actor);
    await requireLead(projectId, actor);
    await ProjectRepository.softDelete(projectId, actor.userId);
    await AuditLogService.record({
      organizationId: project.organizationId,
      actorId: actor.userId,
      action: "PROJECT_DELETED",
      entityType: "Project",
      entityId: projectId,
      beforeData: { key: project.key, name: project.name },
    });
  },

  async listMembers(actor: Actor, projectId: string): Promise<ProjectMemberDto[]> {
    await requireProject(projectId, actor);
    const members = await ProjectRepository.listMembers(projectId);
    return members.map((member) => ({
      id: member.id,
      userId: member.userId,
      name: member.user.name,
      email: member.user.email,
      avatarUrl: member.user.avatarUrl,
      role: member.role,
    }));
  },

  /**
   * The header on every project page: a few faces, "+N" and "Lead: name". Read
   * as that, not as the whole member list, which grows with the team (PERF-17).
   */
  async headerMembers(actor: Actor, projectId: string): Promise<ProjectHeaderMembersDto> {
    await requireProject(projectId, actor);
    const [first, total, lead] = await Promise.all([
      ProjectRepository.listMembers(projectId, PROJECT_HEADER_FACES),
      ProjectRepository.countMembers(projectId),
      ProjectRepository.findFirstLead(projectId),
    ]);
    return {
      shown: first.map((m) => ({ userId: m.userId, name: m.user.name, avatarUrl: m.user.avatarUrl })),
      total,
      leadName: lead?.user.name ?? null,
    };
  },

  /** The settings nav's member count, without reading the members (PERF-17). */
  async countMembers(actor: Actor, projectId: string): Promise<number> {
    await requireProject(projectId, actor);
    return ProjectRepository.countMembers(projectId);
  },

  // LEAD-only; BR-4 blocks membership changes on ARCHIVED projects;
  // BR-6: only existing, active org users (added by email — see
  // 03_projects.md §API note).
  async addMember(
    actor: Actor,
    projectId: string,
    input: AddProjectMemberInput,
  ): Promise<ProjectMemberDto> {
    const project = await requireProject(projectId, actor);
    await requireLead(projectId, actor);
    if (project.status === "ARCHIVED") {
      throw new ConflictError("Archived projects are read-only.");
    }
    const match = resolveEmailMatches(
      await ProjectRepository.findUsersByEmail(actor.organizationId, input.email),
    );
    if (match.kind === "ambiguous") {
      throw new ConflictError(
        "Two accounts share that email apart from letter case. Ask an admin to deactivate one first.",
      );
    }
    const user = match.kind === "one" && match.user.isActive ? match.user : null;
    if (!user) {
      throw new ValidationError("No active user exists with that email.");
    }
    const existing = await ProjectRepository.findMemberIncludingRemoved(
      projectId,
      user.id,
    );
    const alreadyMember = "That user is already a member of this project.";
    if (existing && !existing.deletedAt) {
      throw new ConflictError(alreadyMember);
    }
    const member = existing
      ? await ProjectRepository.restoreMember(existing.id, input.role, actor.userId)
      : await ProjectRepository.addMember(
          projectId,
          user.id,
          input.role,
          actor.userId,
        );
    if (!member) throw new ConflictError(alreadyMember);
    await AuditLogService.record({
      organizationId: project.organizationId,
      actorId: actor.userId,
      action: AuditAction.PROJECT_MEMBER_ADDED,
      entityType: "ProjectMember",
      entityId: member.id,
      afterData: { projectId, userId: user.id, role: input.role },
    });
    const [dto] = (await this.listMembers(actor, projectId)).filter(
      (entry) => entry.id === member.id,
    );
    if (!dto) throw new NotFoundError("Member not found after creation.");
    return dto;
  },

  // BR-3: a project must always keep at least one LEAD.
  async changeMemberRole(
    actor: Actor,
    projectId: string,
    memberId: string,
    input: UpdateProjectMemberInput,
  ): Promise<void> {
    const project = await requireProject(projectId, actor);
    await requireLead(projectId, actor);
    if (project.status === "ARCHIVED") {
      throw new ConflictError("Archived projects are read-only.");
    }
    const member = await ProjectRepository.findMemberById(memberId);
    if (!member || member.projectId !== projectId) {
      throw new NotFoundError("Member not found.");
    }
    if (member.role === "LEAD" && input.role !== "LEAD") {
      const leads = await ProjectRepository.countLeads(projectId);
      if (leads <= 1) {
        throw new ConflictError(
          "A project must have at least one LEAD — promote someone else first.",
        );
      }
    }
    await ProjectRepository.updateMemberRole(memberId, input.role, actor.userId);
    await AuditLogService.record({
      organizationId: project.organizationId,
      actorId: actor.userId,
      action: "ROLE_CHANGED",
      entityType: "ProjectMember",
      entityId: memberId,
      beforeData: { role: member.role },
      afterData: { role: input.role },
    });
  },

  async removeMember(
    actor: Actor,
    projectId: string,
    memberId: string,
  ): Promise<void> {
    const project = await requireProject(projectId, actor);
    await requireLead(projectId, actor);
    if (project.status === "ARCHIVED") {
      throw new ConflictError("Archived projects are read-only.");
    }
    const member = await ProjectRepository.findMemberById(memberId);
    if (!member || member.projectId !== projectId) {
      throw new NotFoundError("Member not found.");
    }
    if (member.role === "LEAD") {
      const leads = await ProjectRepository.countLeads(projectId);
      if (leads <= 1) {
        throw new ConflictError(
          "A project must have at least one LEAD — promote someone else first.",
        );
      }
    }
    await ProjectRepository.removeMember(memberId, actor.userId);
    await AuditLogService.record({
      organizationId: project.organizationId,
      actorId: actor.userId,
      action: AuditAction.PROJECT_MEMBER_REMOVED,
      entityType: "ProjectMember",
      entityId: memberId,
      beforeData: { projectId, userId: member.userId, role: member.role },
    });
  },
};
