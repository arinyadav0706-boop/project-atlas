import { SprintRepository } from "@/features/sprints/repositories/sprint.repository";
import { IssueRepository } from "@/features/issues/repositories/issue.repository";
import {
  ProjectService,
  type ProjectContext,
} from "@/features/projects/services/project.service";
import { rankBetween } from "@/shared/lib/rank";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import type { ProjectRoleDto } from "@/features/projects/types/project.types";
import { elevate, canWriteContent, canManageProject } from "@/features/authorization/permission";
import { assertValidEpicParent } from "@/features/issues/services/hierarchy";
import { AuditLogService } from "@/features/admin/services/audit-log.service";
import { dayFromIso } from "@/shared/lib/org-day";
import { orgClock, withOrgToday } from "@/shared/lib/org-day.server";
import { toIssueCardDto } from "@/features/issues/services/issue-card.mapper";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";
import type {
  CreateSprintInput,
  MoveIssueToSprintInput,
  UpdateSprintInput,
} from "@/features/sprints/validation/sprint.schemas";
import { BacklogRepository } from "@/features/backlog/repositories/backlog.repository";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import {
  SPRINT_SECTION_PAGE,
  type SprintDto,
  type SprintIssuePageDto,
  type SprintPanelDto,
  type SprintProgressDto,
  type SprintWithProgressDto,
} from "@/features/sprints/types/sprint.types";

// Business rules from docs/02_Modules/07_sprint.md. RBAC (BR-4) and the sprint
// lifecycle are enforced here, server-side. Prisma lives only in repositories.

type SprintRow = Awaited<ReturnType<typeof SprintRepository.findById>>;

const canWrite = canWriteContent;

// Only a LEAD manages the sprint lifecycle (create/edit/start/complete, BR-4);
// org admins are effective LEAD (ADR-0024).
const canManage = canManageProject;

async function resolve(
  projectId: string,
  actor: Actor,
): Promise<{ context: ProjectContext; role: ProjectRoleDto | null }> {
  const context = await ProjectService.getContext(projectId);
  // Tenant scope (F-1): a project outside the caller's org is treated as absent.
  if (!context || context.organizationId !== actor.organizationId) {
    throw new NotFoundError("Project not found.");
  }
  const role = elevate(actor, await ProjectService.getMemberRole(projectId, actor.userId));
  return { context, role };
}

function toDto(row: NonNullable<SprintRow>): SprintDto {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    goal: row.goal,
    status: row.status,
    startDate: row.startDate ? row.startDate.toISOString() : null,
    endDate: row.endDate ? row.endDate.toISOString() : null,
  };
}

async function withProgress(
  row: NonNullable<SprintRow>,
  role: ProjectRoleDto | null,
): Promise<SprintWithProgressDto> {
  const [grouped, unassignedOpen] = await Promise.all([
    SprintRepository.progressByStatus(row.id),
    SprintRepository.unassignedOpen(row.id),
  ]);
  const progress: SprintProgressDto = {
    totalIssues: 0,
    doneIssues: 0,
    totalStoryPoints: 0,
    doneStoryPoints: 0,
    byCategory: { TODO: 0, IN_PROGRESS: 0, IN_REVIEW: 0, DONE: 0 },
    unassignedOpen,
  };
  for (const g of grouped) {
    const count = g._count._all;
    const points = g._sum.storyPoints ?? 0;
    progress.totalIssues += count;
    progress.totalStoryPoints += points;
    progress.byCategory[g.status] += count;
    if (g.status === "DONE") {
      progress.doneIssues += count;
      progress.doneStoryPoints += points;
    }
  }
  return { ...toDto(row), progress, canManage: canManage(role) };
}

const MAX_SPRINT_PAGE = 100;

async function readPage(
  projectId: string,
  sprintId: string,
  filter: IssueFilter,
  page: { cursor?: string; take: number },
): Promise<SprintIssuePageDto> {
  const [rows, total] = await Promise.all([
    SprintRepository.listIssuesPage(projectId, sprintId, filter, page),
    SprintRepository.countIssues(projectId, sprintId, filter),
  ]);
  const hasMore = rows.length > page.take;
  const items = hasMore ? rows.slice(0, page.take) : rows;
  const today = dayFromIso(filter.today);
  return {
    items: items.map((row) => toIssueCardDto(row, today)),
    nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null,
    total,
  };
}

// Load a sprint, enforce tenant scope via its project, and yield the caller's
// role — the common prelude for every sprint mutation.
async function loadSprint(
  sprintId: string,
  actor: Actor,
): Promise<{
  sprint: NonNullable<SprintRow>;
  context: ProjectContext;
  role: ProjectRoleDto | null;
}> {
  const sprint = await SprintRepository.findById(sprintId);
  if (!sprint) throw new NotFoundError("Sprint not found.");
  const { context, role } = await resolve(sprint.projectId, actor);
  return { sprint, context, role };
}

// The same history row a single move leaves (ADR-0037 §2), for the two actions
// that move a whole sprint's issues at once.
function recordSprintChanges(
  actor: Actor,
  organizationId: string,
  issueIds: string[],
  from: string,
  to: string | null,
) {
  return AuditLogService.recordMany(
    issueIds.map((entityId) => ({
      organizationId,
      actorId: actor.userId,
      action: "ISSUE_SPRINT_CHANGED",
      entityType: "Issue",
      entityId,
      beforeData: { sprintId: from },
      afterData: { sprintId: to },
    })),
  );
}

export const SprintService = {
  async list(actor: Actor, projectId: string): Promise<SprintWithProgressDto[]> {
    const { role } = await resolve(projectId, actor);
    const sprints = await SprintRepository.listByProject(projectId);
    return Promise.all(sprints.map((s) => withProgress(s, role)));
  },

  // The Backlog page's current sprint (ACTIVE, else next PLANNED) with progress.
  async getCurrent(
    actor: Actor,
    projectId: string,
  ): Promise<SprintWithProgressDto | null> {
    const { role } = await resolve(projectId, actor);
    const current = await SprintRepository.findCurrent(projectId);
    return current ? withProgress(current, role) : null;
  },

  // The Backlog page's Sprint section (ADR-0014): the current sprint (if any),
  // its rank-ordered issues, and whether the viewer may drag (MEMBER/LEAD).
  // The planning view (ADR-0015) under the page's filter (BR-13): each open
  // sprint with its first page, the history, and the unfiltered backlog size.
  // Bounded: at most SPRINT_SECTION_PAGE issues per sprint.
  async getPanel(
    actor: Actor,
    projectId: string,
    filter: IssueFilter = {},
    take: number = SPRINT_SECTION_PAGE,
  ): Promise<SprintPanelDto> {
    const { role } = await resolve(projectId, actor);
    // "Overdue" and "this week" on the organization's clock (ADR-0095).
    const dated = await withOrgToday(actor.organizationId, filter);
    const [planningRows, completedRows, backlogIssues] = await Promise.all([
      SprintRepository.listPlanning(projectId),
      SprintRepository.listCompleted(projectId),
      BacklogRepository.countUnscheduled(projectId),
    ]);
    const [sprints, completedSprints] = await Promise.all([
      Promise.all(
        planningRows.map(async (s) => ({
          sprint: await withProgress(s, role),
          ...(await readPage(projectId, s.id, dated, { take })),
        })),
      ),
      Promise.all(completedRows.map((s) => withProgress(s, role))),
    ]);
    return {
      sprints,
      completedSprints,
      canWrite: canWrite(role),
      canManage: canManage(role),
      backlogIssues,
    };
  },

  // One page of a sprint's issues (BR-13): the section's Show more and pages,
  // and the complete dialog's open-issue list (`openOnly`, BR-15). Readable by
  // anyone who can see the project (projects are org-visible, BR-4).
  async listIssues(
    actor: Actor,
    sprintId: string,
    filter: IssueFilter = {},
    page: { cursor?: string; take?: number } = {},
  ): Promise<SprintIssuePageDto> {
    const { sprint } = await loadSprint(sprintId, actor);
    const take = Math.min(Math.max(page.take ?? SPRINT_SECTION_PAGE, 1), MAX_SPRINT_PAGE);
    return readPage(sprint.projectId, sprint.id, await withOrgToday(actor.organizationId, filter), {
      cursor: page.cursor,
      take,
    });
  },

  // BR-4 + safeguard: only a LEAD may delete a sprint, and an ACTIVE sprint
  // cannot be deleted (complete it first). Soft delete (no hard deletes).
  async delete(actor: Actor, sprintId: string): Promise<void> {
    const { sprint, context, role } = await loadSprint(sprintId, actor);
    if (!canManage(role)) {
      throw new ForbiddenError("Only a project lead can delete a sprint.");
    }
    if (context.status === "ARCHIVED") {
      throw new ConflictError("Archived projects are read-only.");
    }
    if (sprint.status === "ACTIVE") {
      throw new ConflictError("Complete the active sprint before deleting it.");
    }
    // Return any issues still parked in this sprint to the backlog, so deleting
    // a planned sprint never strands them (keeps their rank).
    const released = await SprintRepository.releaseIssues(sprintId, actor.userId);
    await recordSprintChanges(actor, context.organizationId, released, sprintId, null);
    await SprintRepository.softDelete(sprintId, actor.userId);
  },

  async create(
    actor: Actor,
    projectId: string,
    input: CreateSprintInput,
  ): Promise<SprintWithProgressDto> {
    const { context, role } = await resolve(projectId, actor);
    if (!canManage(role)) {
      throw new ForbiddenError("Only a project lead can create sprints.");
    }
    if (context.status === "ARCHIVED") {
      throw new ConflictError("Archived projects are read-only.");
    }
    const row = await SprintRepository.create({
      projectId,
      name: input.name,
      goal: input.goal ?? null,
      actorId: actor.userId,
    });
    return withProgress(row, role);
  },

  async update(
    actor: Actor,
    sprintId: string,
    input: UpdateSprintInput,
  ): Promise<SprintWithProgressDto> {
    const { sprint, context, role } = await loadSprint(sprintId, actor);
    if (!canManage(role)) {
      throw new ForbiddenError("Only a project lead can edit sprints.");
    }
    if (context.status === "ARCHIVED") {
      throw new ConflictError("Archived projects are read-only.");
    }
    if (sprint.status === "COMPLETED") {
      throw new ConflictError("A completed sprint is read-only.");
    }

    // Cross-field check (BR-2): compare the effective start/end after the edit,
    // whether each is being changed or kept.
    const nextStart =
      input.startDate !== undefined
        ? input.startDate
          ? new Date(input.startDate)
          : null
        : sprint.startDate;
    const nextEnd =
      input.endDate !== undefined
        ? input.endDate
          ? new Date(input.endDate)
          : null
        : sprint.endDate;
    if (nextStart && nextEnd && nextEnd <= nextStart) {
      throw new ValidationError("End date must be after the start date.");
    }

    const row = await SprintRepository.update(
      sprintId,
      {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.goal !== undefined ? { goal: input.goal } : {}),
        ...(input.startDate !== undefined
          ? { startDate: input.startDate ? new Date(input.startDate) : null }
          : {}),
        ...(input.endDate !== undefined
          ? { endDate: input.endDate ? new Date(input.endDate) : null }
          : {}),
      },
      actor.userId,
    );
    return withProgress(row, role);
  },

  // BR-1 (one ACTIVE per project, transactional) + BR-2 (dates required).
  async start(actor: Actor, sprintId: string): Promise<SprintWithProgressDto> {
    const { sprint, context, role } = await loadSprint(sprintId, actor);
    if (!canManage(role)) {
      throw new ForbiddenError("Only a project lead can start a sprint.");
    }
    if (context.status === "ARCHIVED") {
      throw new ConflictError("Archived projects are read-only.");
    }
    if (sprint.status !== "PLANNED") {
      throw new ConflictError("Only a planned sprint can be started.");
    }
    if (!sprint.startDate || !sprint.endDate) {
      throw new ValidationError("Set a start and end date before starting the sprint.");
    }
    if (sprint.endDate <= sprint.startDate) {
      throw new ValidationError("End date must be after the start date.");
    }

    const result = await SprintRepository.start(sprintId, sprint.projectId, actor.userId);
    if (!result.ok) {
      throw new ConflictError(
        "Another sprint is already active for this project — complete it first.",
      );
    }
    return withProgress(result.sprint, role);
  },

  // BR-3: complete an ACTIVE sprint; incomplete issues return to the backlog, or
  // to a chosen follow-up PLANNED sprint (moveIncompleteToSprintId).
  async complete(
    actor: Actor,
    sprintId: string,
    moveIncompleteToSprintId?: string | null,
  ): Promise<SprintWithProgressDto> {
    const { sprint, context, role } = await loadSprint(sprintId, actor);
    if (!canManage(role)) {
      throw new ForbiddenError("Only a project lead can complete a sprint.");
    }
    if (context.status === "ARCHIVED") {
      throw new ConflictError("Archived projects are read-only.");
    }
    if (sprint.status !== "ACTIVE") {
      throw new ConflictError("Only an active sprint can be completed.");
    }

    let target: string | null = null;
    if (moveIncompleteToSprintId) {
      if (moveIncompleteToSprintId === sprintId) {
        throw new ValidationError("Choose a different sprint for the incomplete issues.");
      }
      const dest = await SprintRepository.findById(moveIncompleteToSprintId);
      if (!dest || dest.projectId !== sprint.projectId) {
        throw new NotFoundError("Target sprint not found.");
      }
      if (dest.status !== "PLANNED") {
        throw new ConflictError("Incomplete issues can only move to a planned sprint.");
      }
      target = dest.id;
    }

    const { sprint: row, movedIssueIds } = await SprintRepository.complete(
      sprintId,
      sprint.projectId,
      actor.userId,
      target,
    );
    await recordSprintChanges(actor, context.organizationId, movedIssueIds, sprintId, target);
    return withProgress(row, role);
  },

  // FUT-8: reorder the planned-sprint queue. LEAD only; every id must be a
  // non-completed sprint in this project. Reindexes positions transactionally.
  async reorderQueue(actor: Actor, projectId: string, sprintIds: string[]): Promise<void> {
    const { context, role } = await resolve(projectId, actor);
    if (!canManage(role)) {
      throw new ForbiddenError("Only a project lead can reorder sprints.");
    }
    if (context.status === "ARCHIVED") {
      throw new ConflictError("Archived projects are read-only.");
    }
    const planning = await SprintRepository.listPlanning(projectId);
    const valid = new Set(planning.map((s) => s.id));
    if (sprintIds.length !== valid.size || !sprintIds.every((id) => valid.has(id))) {
      throw new ValidationError("The sprint list is stale — refresh and try again.");
    }
    await SprintRepository.reorderQueue(sprintIds, actor.userId);
  },

  // BR-6 (ADR-0014): move an issue to a sprint or back to the backlog, positioned
  // between its dropped neighbours — one atomic sprintId + rank write, OCC-guarded.
  async moveIssue(
    actor: Actor,
    issueId: string,
    input: MoveIssueToSprintInput,
  ): Promise<IssueListItemDto> {
    const existing = await IssueRepository.findDetail(issueId);
    if (!existing) throw new NotFoundError("Issue not found.");
    const { context, role } = await resolve(existing.projectId, actor);
    if (!canWrite(role)) {
      throw new ForbiddenError("You need to be a project member to move issues.");
    }
    if (context.status === "ARCHIVED") {
      throw new ConflictError("Archived projects are read-only.");
    }
    if (input.beforeId === issueId || input.afterId === issueId) {
      throw new ValidationError("An issue cannot be positioned relative to itself.");
    }
    // BR-4 (26_subtasks): a subtask has no sprint of its own. It arrives in one
    // by following its parent and leaves the same way — moving it alone is the
    // one thing that would split a tree across two sprints.
    if (existing.type === "SUBTASK") {
      throw new ValidationError(
        "A subtask follows its parent — move the parent issue instead.",
      );
    }

    // BR-5: an issue cannot leave a COMPLETED sprint...
    if (existing.sprintId) {
      const sourceStatus = await SprintRepository.statusOf(existing.sprintId);
      if (sourceStatus === "COMPLETED") {
        throw new ConflictError("A completed sprint is frozen — its issues cannot be moved.");
      }
    }

    // ...nor enter one; the target must also be a same-project, non-completed sprint.
    if (input.sprintId) {
      const target = await SprintRepository.findById(input.sprintId);
      if (!target || target.projectId !== existing.projectId) {
        throw new NotFoundError("Sprint not found.");
      }
      if (target.status === "COMPLETED") {
        throw new ConflictError("A completed sprint is frozen — issues cannot be added to it.");
      }
    }

    // Neighbours must be non-deleted issues in the SAME project and the
    // DESTINATION list (the target sprint, or the backlog when sprintId is null).
    const lookup = (id: string) =>
      input.sprintId
        ? IssueRepository.findRankInSprint(id, existing.projectId, input.sprintId)
        : IssueRepository.findRankInBacklog(id, existing.projectId);
    const [before, after] = await Promise.all([
      input.beforeId ? lookup(input.beforeId) : Promise.resolve(null),
      input.afterId ? lookup(input.afterId) : Promise.resolve(null),
    ]);
    if (input.beforeId && !before) {
      throw new ConflictError("The item you dropped after is no longer there — refresh and retry.");
    }
    if (input.afterId && !after) {
      throw new ConflictError("The item you dropped before is no longer there — refresh and retry.");
    }

    let rank: string;
    try {
      rank = rankBetween(before?.rank ?? null, after?.rank ?? null, actor.userId);
    } catch {
      throw new ConflictError("The list changed — refresh and try the move again.");
    }

    // Group-by-epic drop out of a sprint into a backlog epic group (ADR-0026):
    // reassign the parent only when landing in the backlog; a move INTO a sprint
    // never changes the epic. Validated with the shared hierarchy guard.
    const epicIdWrite = input.sprintId === null ? input.epicId : undefined;
    if (epicIdWrite !== undefined) {
      await assertValidEpicParent(existing.projectId, epicIdWrite, {
        type: existing.type,
        id: existing.id,
      });
    }

    const row = await IssueRepository.moveToSprintWithVersion(
      issueId,
      input.expectedVersion,
      { sprintId: input.sprintId, rank, epicId: epicIdWrite },
      actor.userId,
    );
    if (!row) {
      throw new ConflictError(
        "This issue was changed by someone else — refresh and try the move again.",
      );
    }

    // BR-4 (26_subtasks): a subtask has no sprint of its own, it is wherever its
    // parent is. Carrying them here — after the parent's own OCC-guarded write
    // has succeeded — is what stops a tree ending up split across two sprints.
    // Only when the sprint actually changed; a reorder inside one sprint is not
    // a membership change and must not write to every subtask.
    if (existing.sprintId !== input.sprintId) {
      await IssueRepository.setSubtasksSprint(issueId, input.sprintId, actor.userId);
    }

    // Sprint membership history (ADR-0037 §2). Until now nothing recorded when
    // an issue entered or left a sprint, which is why burndown v1 has to burn
    // down the sprint's *current* contents. This is the mid-sprint scope change
    // that distorts a burndown, so it is the path worth auditing; every day
    // without it is a day of history lost for good. Only written when the
    // sprint actually changed — a pure reorder inside one sprint is not a
    // scope change and must not look like one.
    if (existing.sprintId !== input.sprintId) {
      await AuditLogService.record({
        organizationId: context.organizationId,
        actorId: actor.userId,
        action: "ISSUE_SPRINT_CHANGED",
        entityType: "Issue",
        entityId: issueId,
        beforeData: { sprintId: existing.sprintId },
        afterData: { sprintId: input.sprintId },
      });
    }

    // The drag only needs the repositioned card back (esp. the fresh `version`
    // for the next drag) — the same list-level shape the reorder endpoint uses.
    return toIssueCardDto(row, (await orgClock(actor.organizationId)).today);
  },
};
