import { AuditAction } from "@/features/admin/audit/audit-actions";
import { AuditLogService } from "@/features/admin/services/audit-log.service";
import { OrganizationService } from "@/features/admin/services/organization.service";
import { NotificationService } from "@/features/notifications/services/notification.service";
import {
  canCreateProjects,
  canRequestProjects,
  canReviewProjectRequests,
  MAX_PENDING_REQUESTS,
} from "@/features/projects/lib/project-creation";
import { ProjectRepository } from "@/features/projects/repositories/project.repository";
import {
  ProjectRequestRepository,
  type ProjectRequestRecord,
} from "@/features/projects/repositories/project-request.repository";
import { ProjectService } from "@/features/projects/services/project.service";
import type { ProjectDto } from "@/features/projects/types/project.types";
import type {
  ProjectCreationContextDto,
  ProjectRequestDto,
  ProjectRequestPageDto,
  ProjectRequestStatusDto,
} from "@/features/projects/types/project-request.types";
import type {
  ApproveProjectRequestInput,
  CreateProjectRequestInput,
  DeclineProjectRequestInput,
  ProjectRequestListQuery,
} from "@/features/projects/validation/project-request.schemas";
import { ConflictError, ForbiddenError, NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";

// Project requests (ADR-0090, 03_projects BR-15–BR-22). RBAC here, server-side:
// a requester touches only their own; reviewers are CREATE_PROJECTS holders.

const STATUS_WORD: Record<Exclude<ProjectRequestStatusDto, "PENDING">, string> = {
  APPROVED: "approved",
  DECLINED: "declined",
  CANCELLED: "cancelled",
};

function toDto(row: ProjectRequestRecord): ProjectRequestDto {
  return {
    id: row.id,
    name: row.name,
    key: row.key,
    reason: row.reason,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    requester: {
      id: row.requester.id,
      name: row.requester.name,
      email: row.requester.email,
      avatarUrl: row.requester.avatarUrl,
    },
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    declineReason: row.declineReason,
    project:
      row.project && !row.project.deletedAt
        ? { id: row.project.id, key: row.project.key, name: row.project.name }
        : null,
  };
}

function requireReviewer(actor: Actor): void {
  if (!canReviewProjectRequests(actor)) {
    throw new ForbiddenError("Only admins and people allowed to create projects can review requests.");
  }
}

// F-1: another organization's request is absent, never "forbidden".
async function requireRequest(actor: Actor, requestId: string): Promise<ProjectRequestRecord> {
  const row = await ProjectRequestRepository.findInOrg(actor.organizationId, requestId);
  if (!row) throw new NotFoundError("Project request not found.");
  return row;
}

function requirePending(row: ProjectRequestRecord): void {
  if (row.status !== "PENDING") {
    throw new ConflictError(`This request was already ${STATUS_WORD[row.status]}.`);
  }
}

async function nameOf(userId: string): Promise<string> {
  return (await ProjectRequestRepository.userName(userId)) ?? "Someone";
}

const EMPTY_COUNTS: Record<ProjectRequestStatusDto, number> = {
  PENDING: 0,
  APPROVED: 0,
  DECLINED: 0,
  CANCELLED: 0,
};

export const ProjectRequestService = {
  /** Create or Request, and the waiting strip (BR-15, BR-22). */
  async context(actor: Actor): Promise<ProjectCreationContextDto> {
    const policy = await OrganizationService.projectCreationPolicy(actor.organizationId);
    const canReview = canReviewProjectRequests(actor);
    const [pendingToReview, mine] = await Promise.all([
      canReview ? ProjectRequestRepository.countPending(actor.organizationId) : Promise.resolve(0),
      ProjectRequestRepository.listPendingBy(actor.organizationId, actor.userId, MAX_PENDING_REQUESTS),
    ]);
    return {
      policy,
      canCreate: canCreateProjects(actor, policy),
      canReview,
      pendingToReview,
      mine: mine.map(toDto),
    };
  },

  async list(actor: Actor, query: ProjectRequestListQuery): Promise<ProjectRequestPageDto> {
    if (query.view === "review") requireReviewer(actor);
    const { rows, total, counts } = await ProjectRequestRepository.page({
      organizationId: actor.organizationId,
      requesterId: query.view === "mine" ? actor.userId : undefined,
      status: query.status,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });
    const byStatus = { ...EMPTY_COUNTS };
    for (const c of counts) byStatus[c.status] = c.count;
    return {
      data: rows.map(toDto),
      pagination: { page: query.page, pageSize: query.pageSize, total },
      counts: byStatus,
    };
  },

  // BR-15, BR-16.
  async create(actor: Actor, input: CreateProjectRequestInput): Promise<ProjectRequestDto> {
    const policy = await OrganizationService.projectCreationPolicy(actor.organizationId);
    if (!canRequestProjects(actor, policy)) {
      throw new ConflictError(
        policy === "EVERYONE"
          ? "Anyone here can create a project. Create it yourself."
          : "You can create projects yourself.",
      );
    }
    const key = input.key ? input.key : null;
    if (key) {
      // Same words as Create project (BR-10), so the person knows to pick another.
      const taken = await ProjectRepository.findByKey(actor.organizationId, key);
      if (taken) {
        throw new ConflictError(
          taken.deletedAt
            ? `${key} belonged to a project that was deleted. Choose another key.`
            : `${key} is already used by another project.`,
        );
      }
    }
    const row = await ProjectRequestRepository.createWithinCap(
      {
        organizationId: actor.organizationId,
        requesterId: actor.userId,
        name: input.name,
        key,
        reason: input.reason,
      },
      MAX_PENDING_REQUESTS,
    );
    if (!row) {
      throw new ConflictError(
        `You already have ${MAX_PENDING_REQUESTS} requests waiting. Cancel one or wait for an answer.`,
      );
    }
    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.PROJECT_REQUESTED,
      entityType: "ProjectRequest",
      entityId: row.id,
      afterData: { name: row.name, key: row.key, requesterId: actor.userId },
    });
    await NotificationService.projectRequested(actor, {
      requestId: row.id,
      reviewerIds: await ProjectRequestRepository.reviewerIds(actor.organizationId),
      requesterName: row.requester.name,
      projectName: row.name,
    });
    return toDto(row);
  },

  // BR-19: the reviewer's (possibly corrected) create form, through the one
  // create path, with the requester as LEAD.
  async approve(
    actor: Actor,
    requestId: string,
    input: ApproveProjectRequestInput,
  ): Promise<ProjectDto> {
    requireReviewer(actor);
    const row = await requireRequest(actor, requestId);
    requirePending(row);
    if (!row.requester.isActive) {
      throw new ConflictError(`${row.requester.name} is deactivated, so they can't lead it. Decline instead.`);
    }
    let project: ProjectDto;
    try {
      project = await ProjectService.createForRequest(actor, input, {
        requestId: row.id,
        requesterId: row.requesterId,
      });
    } catch (error) {
      // Two reviewers approving with the same key: the loser's conflict is
      // about the request, not the key.
      if (error instanceof ConflictError) {
        const now = await ProjectRequestRepository.findInOrg(actor.organizationId, row.id);
        if (now && now.status !== "PENDING") requirePending(now);
      }
      throw error;
    }
    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.PROJECT_REQUEST_APPROVED,
      entityType: "ProjectRequest",
      entityId: row.id,
      beforeData: { status: "PENDING", name: row.name, key: row.key },
      afterData: {
        status: "APPROVED",
        name: project.name,
        key: project.key,
        projectId: project.id,
        requesterId: row.requesterId,
      },
    });
    await NotificationService.projectRequestApproved(actor, {
      requestId: row.id,
      requesterId: row.requesterId,
      reviewerName: await nameOf(actor.userId),
      projectId: project.id,
      projectKey: project.key,
      projectName: project.name,
    });
    return project;
  },

  async decline(
    actor: Actor,
    requestId: string,
    input: DeclineProjectRequestInput,
  ): Promise<ProjectRequestDto> {
    requireReviewer(actor);
    const row = await requireRequest(actor, requestId);
    requirePending(row);
    const reason = input.reason ? input.reason : null;
    const changed = await ProjectRequestRepository.decide({
      organizationId: actor.organizationId,
      id: row.id,
      status: "DECLINED",
      actorId: actor.userId,
      declineReason: reason,
    });
    if (!changed) throw new ConflictError("Someone already answered this request.");
    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.PROJECT_REQUEST_DECLINED,
      entityType: "ProjectRequest",
      entityId: row.id,
      beforeData: { status: "PENDING" },
      afterData: { status: "DECLINED", name: row.name, key: row.key, reason, requesterId: row.requesterId },
    });
    await NotificationService.projectRequestDeclined(actor, {
      requestId: row.id,
      requesterId: row.requesterId,
      reviewerName: await nameOf(actor.userId),
      projectName: row.name,
      reason,
    });
    return toDto((await ProjectRequestRepository.findInOrg(actor.organizationId, row.id)) ?? row);
  },

  // BR-18: the requester only. A reviewer who didn't ask declines instead.
  async cancel(actor: Actor, requestId: string): Promise<ProjectRequestDto> {
    const row = await requireRequest(actor, requestId);
    if (row.requesterId !== actor.userId) {
      // Someone who can't see other people's requests learns nothing.
      if (!canReviewProjectRequests(actor)) throw new NotFoundError("Project request not found.");
      throw new ForbiddenError("Only the person who asked can cancel a request. Decline it instead.");
    }
    requirePending(row);
    const changed = await ProjectRequestRepository.decide({
      organizationId: actor.organizationId,
      id: row.id,
      status: "CANCELLED",
      actorId: actor.userId,
    });
    if (!changed) throw new ConflictError("Someone already answered this request.");
    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.PROJECT_REQUEST_CANCELLED,
      entityType: "ProjectRequest",
      entityId: row.id,
      beforeData: { status: "PENDING" },
      afterData: { status: "CANCELLED", name: row.name, key: row.key, requesterId: row.requesterId },
    });
    return toDto((await ProjectRequestRepository.findInOrg(actor.organizationId, row.id)) ?? row);
  },
};
