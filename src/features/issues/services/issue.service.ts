import {
  IssueRepository,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
} from "@/features/issues/repositories/issue.repository";
import {
  ProjectService,
  type ProjectContext,
} from "@/features/projects/services/project.service";
import { AuditLogService } from "@/features/admin/services/audit-log.service";
// One card shape + mapper for every list surface (ADR-0018/0026).
import { toIssueCardDto } from "@/features/issues/services/issue-card.mapper";
import { orgClock, withOrgToday } from "@/shared/lib/org-day.server";
import { rollUp } from "@/features/issues/lib/subtask-rollup";
import {
  MAX_KEYED_GROUPS,
  capKeyedGroups,
  narrowToGroup,
  orderKeyedGroups,
  type KeyedCount,
  type KeyedGrouping,
} from "@/features/issues/lib/issue-grouping";
import type { ResolvedPredicate } from "@/features/custom-fields/lib/field-predicate";
import { WorkLogRepository } from "@/features/time-tracking/repositories/work-log.repository";
import { WorkflowService } from "@/features/workflow/services/workflow.service";
import { rankBetween } from "@/shared/lib/rank";
import { startOfDay } from "@/shared/lib/day";
import { RecentItemService } from "@/features/home/services/recent-item.service";
import { NotificationService } from "@/features/notifications/services/notification.service";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import { issueAudience } from "@/features/issues/services/issue-audience";
import {
  EPIC_CHILDREN_SHOWN,
  EPIC_PAGE_SIZE,
  SUBTASK_PARENT_TYPES,
  type EpicListDto,
  type EpicSummaryDto,
  type IssueChildDto,
  type IssueDetailDto,
  type IssueNeighboursDto,
  type IssueGroupsDto,
  type IssueKeyedGroupsDto,
  type IssueListPageDto,
  type IssueParentDto,
  type IssueStatusCounts,
  type IssueStatusDto,
  type IssueTypeDto,
  type SubtaskDto,
  type SubtaskListDto,
} from "@/features/issues/types/issue.types";
import type {
  CreateIssueInput,
  CreateSubtaskInput,
  ReorderIssueInput,
  UpdateIssueInput,
} from "@/features/issues/validation/issue.schemas";
import type { ProjectRoleDto } from "@/features/projects/types/project.types";
import { elevate, canWriteContent, canManageProject } from "@/features/authorization/permission";
import {
  assertValidEpicParent,
  assertValidSubtaskParent,
} from "@/features/issues/services/hierarchy";
import { CustomFieldService } from "@/features/custom-fields/services/custom-field.service";
import { LabelRepository } from "@/features/labels/repositories/label.repository";
import { ComponentRepository } from "@/features/components/repositories/component.repository";
import { SprintRepository } from "@/features/sprints/repositories/sprint.repository";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type { ProjectIssueSortDto } from "@/features/issues/types/issue-sort.types";
import type { IssueGrouping } from "@/features/issues/lib/issue-list-url";
import { DependencyService } from "@/features/dependencies/services/dependency.service";
import { AutomationService } from "@/features/automations/services/automation.service";
import { RecurrenceService } from "@/features/recurrence/services/recurrence.service";
import { WebhookService } from "@/features/public-api/services/webhook.service";
import { toPublicIssue } from "@/features/public-api/services/public-mapper";
import type { IssueLinksDto } from "@/features/dependencies/types/dependency.types";
import type { AutomationTriggerDto } from "@/features/automations/types/automation.types";

// Business rules from docs/02_Modules/04_issues.md. RBAC + the fixed
// workflow are enforced here, server-side, per the actor's effective project
// role (permission engine, ADR-0024).

type IssueRow = NonNullable<Awaited<ReturnType<typeof IssueRepository.findDetail>>>;

/**
 * What `create` accepts internally.
 *
 * Wider than the route's `CreateIssueInput` in exactly two ways, both of which
 * a client must never supply: `type` may be `SUBTASK`, and the parent/sprint
 * may be set. Those come from `createSubtask`, which has already validated the
 * parent — the public schema still refuses them, so there is no path from a
 * request body to an orphan subtask.
 */
type InternalCreateIssueInput = Omit<CreateIssueInput, "type"> & {
  type: IssueTypeDto;
  parentId?: string | null;
  sprintId?: string | null;
};

const canWrite = canWriteContent;

/**
 * The filter minus its status constraints — what the one count read runs
 * under, so the status chips keep their numbers while the reader narrows to
 * one; `tally` puts the constraints back for the group totals.
 */
function withoutStatus(filter: IssueFilter): IssueFilter {
  const rest = { ...filter };
  delete rest.status;
  delete rest.openOnly;
  return rest;
}

/** Types come from the definitions, never from the request (ADR-0043 §2). */
async function predicatesOf(actor: Actor, filter: IssueFilter) {
  return filter.customFields?.length
    ? CustomFieldService.resolvePredicates(actor, filter.customFields)
    : [];
}

/** `?take=abc` or `?take=0` reads as the default rather than reaching the query. */
function pageSizeOf(take: number | undefined): number {
  if (take === undefined || !Number.isFinite(take) || take < 1) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.floor(take), MAX_PAGE_SIZE);
}

// Shared with the cross-project Issues workspace (ADR-0099); re-exported so
// existing importers keep working.
export { MAX_KEYED_GROUPS };

/**
 * Whether a status category survives the filter's `status`/`openOnly` — the
 * same rule `issueFilterWhere` applies, `status` beating `openOnly`.
 */
function inStatusScope(filter: IssueFilter, status: IssueStatusDto): boolean {
  if (filter.status) return status === filter.status;
  if (filter.openOnly) return status !== "DONE";
  return true;
}

/**
 * Category totals (the status chips) and per-status totals (the groups, the
 * header and "Showing x of N"), from ONE count read under the status-free
 * filter. The chips ignore `status`/`openOnly` so each keeps its number while
 * the reader picks one; the group totals honour them, so a list opened from a
 * card adds up to the card's number (04_issues BR-10).
 */
function tally(
  grouped: { status: IssueStatusDto; statusId: string; _count: { _all: number } }[],
  filter: IssueFilter,
): { counts: IssueStatusCounts; statusCounts: Record<string, number> } {
  const counts: IssueStatusCounts = { ALL: 0, TODO: 0, IN_PROGRESS: 0, IN_REVIEW: 0, DONE: 0 };
  const statusCounts: Record<string, number> = {};
  for (const row of grouped) {
    counts[row.status] += row._count._all;
    counts.ALL += row._count._all;
    if (!inStatusScope(filter, row.status)) continue;
    statusCounts[row.statusId] = (statusCounts[row.statusId] ?? 0) + row._count._all;
  }
  return { counts, statusCounts };
}

/**
 * Assignee or priority totals under the filter: what the Issues page orders
 * its groups by and what the arrows walk (04_issues BR-14, BR-19), from one
 * read so the two can't disagree.
 */
async function keyedCounts(
  projectId: string,
  by: KeyedGrouping,
  filter: IssueFilter & { statusId?: string },
  predicates: ResolvedPredicate[],
): Promise<KeyedCount[]> {
  if (by === "assignee") {
    const rows = await IssueRepository.countByAssignee(projectId, filter, predicates);
    return rows.map((r) => ({ key: r.assigneeId, total: r._count._all }));
  }
  const rows = await IssueRepository.countByPriority(projectId, filter, predicates);
  return rows.map((r) => ({ key: r.priority as string, total: r._count._all }));
}

/**
 * BR-14 for assignee and priority groups (FILT-11): the groups in the page's
 * order — every one, past the drawn cap too, in the same order — and the
 * issue's own group read with that group's filter, stepping into the
 * neighbouring group at either edge. Ordering by load costs the one grouped
 * count the page itself runs; no group is read to find it.
 */
async function keyedNeighbours(
  projectId: string,
  issueId: string,
  key: string | null,
  options: {
    by: KeyedGrouping;
    filter: IssueFilter;
    statusId?: string;
    sort: ProjectIssueSortDto;
    predicates: ResolvedPredicate[];
    total: number;
  },
): Promise<IssueNeighboursDto> {
  const { by, filter, statusId, sort, predicates, total } = options;
  const outside: IssueNeighboursDto = { position: null, total, previousId: null, nextId: null };
  const groups = orderKeyedGroups(by, await keyedCounts(projectId, by, { ...filter, statusId }, predicates));
  const index = groups.findIndex((g) => g.key === key);
  if (index === -1) return outside;
  const groupFilter = (k: string | null) => ({ ...narrowToGroup(by, filter, k), statusId });
  const at = await IssueRepository.neighbours(projectId, groupFilter(key), sort, predicates, issueId);
  if (!at) return outside;
  // Every counted group has rows, so the next group's edge is a real row.
  const edge = (group: KeyedCount | undefined, end: "first" | "last") =>
    group ? IssueRepository.edge(projectId, groupFilter(group.key), sort, predicates, end) : Promise.resolve(null);
  const [previousId, nextId] = await Promise.all([
    at.previousId ? at.previousId : edge(groups[index - 1], "last"),
    at.nextId ? at.nextId : edge(groups[index + 1], "first"),
  ]);
  const earlier = groups.slice(0, index).reduce((sum, g) => sum + g.total, 0);
  return { position: at.before === null ? null : earlier + at.before + 1, total, previousId, nextId };
}

type AuditValue = string | number | boolean | null;

const dateOnly = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);

/**
 * The fields an edit actually changed, before and after (BR-13). The
 * description is long and lives on the issue, so only the fact that it
 * changed is kept. Null when nothing the history tracks changed.
 */
export function changedFields(
  existing: {
    title: string;
    description: string | null;
    type: string;
    parentId: string | null;
    priority: string;
    reporterId: string;
    epicId: string | null;
    storyPoints: number | null;
    dueDate: Date | null;
  },
  write: {
    title?: string;
    description?: string | null;
    type?: string;
    parentId?: string | null;
    priority?: string;
    reporterId?: string;
    epicId?: string | null;
    storyPoints?: number | null;
    dueDate?: Date | null;
  },
): { before: Record<string, AuditValue>; after: Record<string, AuditValue> } | null {
  const before: Record<string, AuditValue> = {};
  const after: Record<string, AuditValue> = {};
  const track = (field: string, from: AuditValue, to: AuditValue | undefined) => {
    if (to === undefined || to === from) return;
    before[field] = from;
    after[field] = to;
  };
  track("title", existing.title, write.title);
  if (write.description !== undefined && (write.description ?? "") !== (existing.description ?? "")) {
    before.description = true;
    after.description = true;
  }
  track("type", existing.type, write.type);
  track("parentId", existing.parentId, write.parentId);
  track("priority", existing.priority, write.priority);
  track("reporterId", existing.reporterId, write.reporterId);
  track("epicId", existing.epicId, write.epicId);
  track("storyPoints", existing.storyPoints, write.storyPoints);
  track("dueDate", dateOnly(existing.dueDate), write.dueDate === undefined ? undefined : dateOnly(write.dueDate));
  return Object.keys(after).length > 0 ? { before, after } : null;
}

async function resolve(
  projectId: string,
  actor: Actor,
): Promise<{ context: ProjectContext; role: ProjectRoleDto | null }> {
  // PERF-5: both reads in one round trip. Settled, not Promise.all, so the
  // errors keep their serial precedence: the project read failing, then
  // "not found", and only then the membership read failing.
  const [contextRead, roleRead] = await Promise.allSettled([
    ProjectService.getContext(projectId),
    ProjectService.getMemberRole(projectId, actor.userId),
  ]);
  if (contextRead.status === "rejected") throw contextRead.reason;
  const context = contextRead.value;
  // Tenant scope (F-1): a project outside the caller's org is treated as
  // absent — never reveal existence or content across organizations. The
  // membership row read alongside is discarded unseen.
  if (!context || context.organizationId !== actor.organizationId) {
    throw new NotFoundError("Project not found.");
  }
  if (roleRead.status === "rejected") throw roleRead.reason;
  // Effective role: org admins act as LEAD (ADR-0024). F-1 is already enforced
  // above, so elevation never crosses tenants.
  const role = elevate(actor, roleRead.value);
  return { context, role };
}


/** Types that may parent a subtask (BR-2). Never an Epic, never a subtask. */
const canParentSubtask = (type: IssueTypeDto): boolean =>
  (SUBTASK_PARENT_TYPES as readonly string[]).includes(type);

/**
 * Σ logged on a parent and its subtasks (BR-11), or null with no subtasks —
 * then the roll-up would only repeat the Time card, so no read is spent on it.
 */
async function treeLoggedMinutes(parentId: string, subtasks: { id: string }[]): Promise<number | null> {
  if (subtasks.length === 0) return null;
  return WorkLogRepository.sumMinutesByIssues([parentId, ...subtasks.map((s) => s.id)]);
}

/**
 * Build the detail DTO, including where this issue may move to.
 *
 * Async because the answer is per-project data now, not a constant: a project
 * defines its own statuses and may restrict the moves between them
 * (30_workflow BR-10). One extra query per detail render, and the alternative —
 * letting the client guess from a hardcoded table — is how a picker starts
 * offering statuses the server will refuse.
 */
async function toDetailDto(
  row: IssueRow,
  actor: Actor,
  role: ProjectRoleDto | null,
  children: { items: IssueChildDto[]; total: number; done: number } = { items: [], total: 0, done: 0 },
  subtasks: SubtaskDto[] = [],
  dependencies: IssueLinksDto = { links: [], openBlockerKeys: [] },
): Promise<IssueDetailDto> {
  const canDelete =
    role === "LEAD" || row.reporterId === actor.userId || row.assigneeId === actor.userId;
  const epic: EpicSummaryDto | null = row.epic
    ? { id: row.epic.id, key: row.epic.key, title: row.epic.title }
    : null;
  const parent: IssueParentDto | null = row.parent
    ? {
        id: row.parent.id,
        key: row.parent.key,
        title: row.parent.title,
        type: row.parent.type,
        status: row.parent.status,
      }
    : null;
  return {
    ...toIssueCardDto(row, (await orgClock(actor.organizationId)).today),
    description: row.description,
    reporter: row.reporter,
    epicId: row.epicId,
    epic,
    children: children.items,
    childCount: children.total,
    childDoneCount: children.done,
    parentId: row.parentId,
    parent,
    subtasks,
    subtaskProgress: rollUp(row.estimateMinutes, subtasks, await treeLoggedMinutes(row.id, subtasks)),
    canHaveSubtasks: canParentSubtask(row.type),
    links: dependencies.links,
    openBlockerKeys: dependencies.openBlockerKeys,
    dueDate: row.dueDate ? row.dueDate.toISOString() : null,
    startDate: row.startDate ? row.startDate.toISOString().slice(0, 10) : null,
    sprint: row.sprint ?? null,
    createdAt: row.createdAt.toISOString(),
    canEdit: canWrite(role),
    canDelete: canWrite(role) && canDelete,
    canChangeReporter: canManageProject(role),
    workflowStatus: row.workflowStatus,
    allowedStatuses: await WorkflowService.reachableStatuses(row.projectId, row.statusId),
  };
}

/**
 * The row as it stands after automations have had their turn.
 *
 * A no-op unless a rule actually wrote — the flag comes from `dispatch`, which
 * knows. Falls back to the row we already have if the re-read comes back empty
 * (a rule that deleted the issue is not a reason to 404 the write that
 * succeeded).
 */
async function refreshed(row: IssueRow, changed: boolean): Promise<IssueRow> {
  if (!changed) return row;
  return (await IssueRepository.findDetail(row.id)) ?? row;
}

// Assignee (if set) must be a member of the same project (BR-3).
async function validateAssignee(
  projectId: string,
  assigneeId: string | null | undefined,
): Promise<void> {
  if (!assigneeId) return;
  const role = await ProjectService.getMemberRole(projectId, assigneeId);
  if (!role) {
    throw new ValidationError("Assignee must be a member of this project.");
  }
}

// 04_issues BR-16. One message for "not a member", "deactivated" and "another
// org", so the answer never confirms a user exists elsewhere.
async function validateReporter(
  projectId: string,
  organizationId: string,
  reporterId: string,
): Promise<void> {
  if (!(await IssueRepository.isActiveProjectMember(projectId, organizationId, reporterId))) {
    throw new ValidationError("Reporter must be an active member of this project.");
  }
}

// 04_issues BR-12: a new issue may start in a sprint, but only a live one of
// its own project that is still open (07_sprint BR-5, BR-6).
async function validateCreateSprint(
  projectId: string,
  sprintId: string | null | undefined,
): Promise<void> {
  if (!sprintId) return;
  const sprint = await SprintRepository.findById(sprintId);
  if (!sprint || sprint.projectId !== projectId) {
    throw new NotFoundError("That sprint no longer exists in this project.");
  }
  if (sprint.status === "COMPLETED") {
    throw new ConflictError("A completed sprint can't take new issues.");
  }
}

// 04_issues BR-12: every label must be live in the org, every component live
// in the project — all checked before the issue is written, so a stale id
// fails the whole create instead of leaving half of it behind.
async function validateCreateLinks(
  organizationId: string,
  projectId: string,
  labelIds: string[],
  componentIds: string[],
): Promise<{ componentLeadId: string | null }> {
  if (labelIds.length > 0) {
    const found = await LabelRepository.listByIds(organizationId, labelIds);
    if (found.length !== labelIds.length) {
      throw new NotFoundError("One or more labels no longer exist.");
    }
  }
  if (componentIds.length === 0) return { componentLeadId: null };
  const found = await ComponentRepository.listByIds(projectId, componentIds);
  if (found.length !== componentIds.length) {
    throw new NotFoundError("One or more components no longer exist in this project.");
  }
  // 18_components BR-3, in the order the person chose them.
  const byId = new Map(found.map((c) => [c.id, c.leadId]));
  const lead = componentIds.map((id) => byId.get(id)).find((leadId) => leadId);
  return { componentLeadId: lead ?? null };
}

// Hierarchy guards (BR-4, ADR-0026) live in one shared helper, reused by the
// backlog/sprint epic-reassignment moves too.
const validateEpic = assertValidEpicParent;

export const IssueService = {
  async list(
    actor: Actor,
    projectId: string,
    options: {
      /** The shared filter (ADR-0008); `projectIds` is ignored — the path is the scope. */
      filter?: IssueFilter;
      /** One of this project's workflow statuses (04_issues BR-10). */
      statusId?: string;
      sort?: ProjectIssueSortDto;
      /** Shorthands kept for the public API, merged into `filter`. */
      status?: IssueStatusDto;
      assigneeId?: string;
      type?: IssueTypeDto;
      cursor?: string;
      take?: number;
    } = {},
  ): Promise<IssueListPageDto> {
    await resolve(projectId, actor); // existence check + (implicit) visibility
    const { statusId, sort, cursor, take } = options;
    const clock = await orgClock(actor.organizationId);
    const filter: IssueFilter = {
      ...options.filter,
      ...(options.status ? { status: options.status } : {}),
      ...(options.assigneeId ? { assigneeId: options.assigneeId } : {}),
      ...(options.type ? { type: options.type } : {}),
      // "Overdue" and "this week" on the organization's clock (ADR-0095).
      today: clock.todayIso,
      timeZone: clock.timeZone,
    };
    const pageSize = pageSizeOf(take);
    const predicates = await predicatesOf(actor, filter);

    // Page and counts are independent — fetch them together.
    const [rows, grouped] = await Promise.all([
      IssueRepository.listByProject(
        projectId,
        { ...filter, statusId },
        { cursor, take: pageSize },
        sort,
        predicates,
      ),
      IssueRepository.countByStatus(projectId, withoutStatus(filter), predicates),
    ]);

    // listByProject fetches pageSize + 1 to detect a further page.
    const hasMore = rows.length > pageSize;
    const items = hasMore ? rows.slice(0, pageSize) : rows;
    const nextCursor = hasMore ? (items.at(-1)?.id ?? null) : null;

    return {
      items: items.map((row) => toIssueCardDto(row, clock.today)),
      nextCursor,
      ...tally(grouped, filter),
    };
  },

  /**
   * The Issues page's first render: one group per workflow status, each with
   * its total and its first page (04_issues BR-10).
   *
   * One count query plus one page per status that has anything in it — a
   * handful of bounded reads, never the whole project. With `statusId` set
   * ("View all", or the Status filter) only that group is read.
   */
  async listGrouped(
    actor: Actor,
    projectId: string,
    options: {
      filter?: IssueFilter;
      statusId?: string;
      sort?: ProjectIssueSortDto;
      take?: number;
    } = {},
  ): Promise<IssueGroupsDto> {
    await resolve(projectId, actor);
    const clock = await orgClock(actor.organizationId);
    const filter: IssueFilter = { ...options.filter, today: clock.todayIso, timeZone: clock.timeZone };
    const pageSize = pageSizeOf(options.take);
    const predicates = await predicatesOf(actor, filter);
    const [statuses, grouped] = await Promise.all([
      WorkflowService.listStatuses(actor, projectId),
      IssueRepository.countByStatus(projectId, withoutStatus(filter), predicates),
    ]);
    const { counts, statusCounts } = tally(grouped, filter);
    // A status filter outside this project's workflow narrows to nothing,
    // exactly as the list itself would.
    const shown = options.statusId
      ? statuses.filter((s) => s.id === options.statusId)
      : statuses;
    const groups = await Promise.all(
      shown.map(async (status) => {
        const total = statusCounts[status.id] ?? 0;
        if (total === 0) {
          return { statusId: status.id, total, items: [], nextCursor: null };
        }
        const rows = await IssueRepository.listByProject(
          projectId,
          { ...filter, statusId: status.id },
          { take: pageSize },
          options.sort,
          predicates,
        );
        const hasMore = rows.length > pageSize;
        const items = hasMore ? rows.slice(0, pageSize) : rows;
        return {
          statusId: status.id,
          total,
          items: items.map((row) => toIssueCardDto(row, clock.today)),
          nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null,
        };
      }),
    );
    return { statuses, groups, counts };
  },

  /**
   * The Issues page grouped by assignee or by priority (04_issues BR-19): one
   * count query, then one bounded page per group, like `listGrouped`.
   *
   * Assignee groups come most-loaded first, Unassigned last: "due today, by
   * whom" is read top-down. Past `MAX_KEYED_GROUPS` the rest are counted, not
   * read, so a 500-person project can't turn one page into 500 queries;
   * `groupOffset` reads the next batch in the same order ("Show more groups",
   * FILT-14), the order the arrows walk (FILT-11).
   */
  async listGroupedBy(
    actor: Actor,
    projectId: string,
    options: {
      by: "assignee" | "priority";
      filter?: IssueFilter;
      statusId?: string;
      sort?: ProjectIssueSortDto;
      take?: number;
      groupOffset?: number;
    },
  ): Promise<IssueKeyedGroupsDto> {
    await resolve(projectId, actor);
    const clock = await orgClock(actor.organizationId);
    // due=TODAY and the completed days on the organization's clock (ADR-0095).
    const filter: IssueFilter = { ...options.filter, today: clock.todayIso, timeZone: clock.timeZone };
    const pageSize = pageSizeOf(options.take);
    const predicates = await predicatesOf(actor, filter);
    const scoped = { ...filter, statusId: options.statusId };
    const [statuses, grouped, keyed] = await Promise.all([
      WorkflowService.listStatuses(actor, projectId),
      IssueRepository.countByStatus(projectId, withoutStatus(filter), predicates),
      keyedCounts(projectId, options.by, scoped, predicates),
    ]);
    const ordered = orderKeyedGroups(options.by, keyed);
    const { read, more } = capKeyedGroups(ordered, options.groupOffset);
    const groups = await Promise.all(
      read.map(async ({ key, total }) => {
        const narrowed = narrowToGroup(options.by, filter, key);
        const rows = await IssueRepository.listByProject(
          projectId,
          { ...narrowed, statusId: options.statusId },
          { take: pageSize },
          options.sort,
          predicates,
        );
        const hasMore = rows.length > pageSize;
        const items = hasMore ? rows.slice(0, pageSize) : rows;
        return {
          key,
          total,
          items: items.map((row) => toIssueCardDto(row, clock.today)),
          nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null,
        };
      }),
    );
    return {
      by: options.by,
      statuses,
      groups,
      counts: tally(grouped, filter).counts,
      more,
      total: ordered.reduce((sum, g) => sum + g.total, 0),
    };
  },

  /**
   * Previous and next in the list the issue was opened from, and its place in
   * it (04_issues BR-14). Grouped, the list is one group's rows after
   * another's, in the order the Issues page draws the groups: workflow order
   * for status, `orderKeyedGroups` for assignee (by load, Unassigned last) and
   * priority (FILT-11). Every read is the list's own where and order, so the
   * arrows can't walk a different list from the one on screen.
   */
  async neighbours(
    actor: Actor,
    projectId: string,
    issueId: string,
    options: { filter: IssueFilter; statusId?: string; sort: ProjectIssueSortDto; group: IssueGrouping },
  ): Promise<IssueNeighboursDto> {
    await resolve(projectId, actor);
    const { sort } = options;
    const filter: IssueFilter = await withOrgToday(actor.organizationId, options.filter);
    const predicates = await predicatesOf(actor, filter);
    const [issue, grouped, statuses] = await Promise.all([
      IssueRepository.findStatusId(issueId),
      IssueRepository.countByStatus(projectId, { ...filter, statusId: options.statusId }, predicates),
      WorkflowService.listStatuses(actor, projectId),
    ]);
    const { statusCounts } = tally(grouped, filter);
    const shown = options.statusId ? statuses.filter((s) => s.id === options.statusId) : statuses;
    const total = shown.reduce((sum, s) => sum + (statusCounts[s.id] ?? 0), 0);
    const outside: IssueNeighboursDto = { position: null, total, previousId: null, nextId: null };
    if (!issue || issue.projectId !== projectId) return outside;

    if (options.group === "assignee" || options.group === "priority") {
      return keyedNeighbours(projectId, issueId, options.group === "assignee" ? issue.assigneeId : issue.priority, {
        by: options.group,
        filter,
        statusId: options.statusId,
        sort,
        predicates,
        total,
      });
    }

    if (options.group === "none") {
      const at = await IssueRepository.neighbours(
        projectId,
        { ...filter, statusId: options.statusId },
        sort,
        predicates,
        issueId,
      );
      if (!at) return outside;
      return {
        position: at.before === null ? null : at.before + 1,
        total,
        previousId: at.previousId,
        nextId: at.nextId,
      };
    }

    const index = shown.findIndex((s) => s.id === issue.statusId);
    if (index === -1) return outside;
    const at = await IssueRepository.neighbours(projectId, { ...filter, statusId: issue.statusId }, sort, predicates, issueId);
    if (!at) return outside;
    const earlier = shown.slice(0, index).reduce((sum, s) => sum + (statusCounts[s.id] ?? 0), 0);
    // At a group's edge, step into the nearest status that has rows.
    const across = (statusList: typeof shown, end: "first" | "last") => {
      const status = statusList.find((s) => (statusCounts[s.id] ?? 0) > 0);
      return status
        ? IssueRepository.edge(projectId, { ...filter, statusId: status.id }, sort, predicates, end)
        : Promise.resolve(null);
    };
    const [previousId, nextId] = await Promise.all([
      at.previousId ? at.previousId : across(shown.slice(0, index).reverse(), "last"),
      at.nextId ? at.nextId : across(shown.slice(index + 1), "first"),
    ]);
    const position = at.before === null ? null : earlier + at.before + 1;
    return { position, total, previousId, nextId };
  },

  /**
   * The visibility check alone. Side reads (code links, activity) need to know
   * the caller may see the issue without counting as opening it, which `get`
   * does (34_code_integration BR-18).
   */
  async assertVisible(actor: Actor, issueId: string): Promise<{ projectId: string; role: ProjectRoleDto | null }> {
    const row = await IssueRepository.findProjectId(issueId);
    if (!row) throw new NotFoundError("Issue not found.");
    const { role } = await resolve(row.projectId, actor);
    return { projectId: row.projectId, role };
  },

  async get(
    actor: Actor,
    issueId: string,
    options: { asPage?: boolean } = {},
  ): Promise<IssueDetailDto> {
    const row = await IssueRepository.findDetail(issueId);
    if (!row) throw new NotFoundError("Issue not found.");
    // resolve() enforces the tenant scope (F-1) and yields the caller's role.
    const { role } = await resolve(row.projectId, actor);
    // Each extra read is conditional on the row's type, so a plain Task costs
    // exactly what it did before subtasks existed: children only for an Epic
    // (ADR-0026), subtasks only for a type that can have them (ADR-0045). Both
    // parents are already on the row (no N+1).
    const [[children, childTotals], subtasks, dependencies] = await Promise.all([
      // The preview plus counts, not every child: an epic can hold hundreds
      // and the page lists five (PERF-17).
      row.type === "EPIC"
        ? Promise.all([
            IssueRepository.listChildren(row.id, EPIC_CHILDREN_SHOWN),
            IssueRepository.countChildren(row.id),
          ])
        : Promise.resolve([[], { total: 0, done: 0 }] as [
            Awaited<ReturnType<typeof IssueRepository.listChildren>>,
            { total: number; done: number },
          ]),
      canParentSubtask(row.type)
        ? IssueRepository.listSubtasks(row.id)
        : Promise.resolve([] as Awaited<ReturnType<typeof IssueRepository.listSubtasks>>),
      // Unconditional, unlike the two above: any issue can be linked to any
      // other, so there is no type that could skip this.
      DependencyService.list(actor, row.id),
    ]);
    // Best-effort engagement signal for Home's "Continue working" (ADR-0012).
    // The issue page also counts as opening the project (recordIssuePage).
    await (options.asPage
      ? RecentItemService.recordIssuePage(actor, row.projectId, issueId)
      : RecentItemService.record(actor, "ISSUE", issueId, "VIEWED"));
    return await toDetailDto(
      row,
      actor,
      role,
      {
        items: children.map((c) => ({
          id: c.id,
          key: c.key,
          title: c.title,
          type: c.type,
          status: c.status,
          workflowStatus: c.workflowStatus,
        })),
        ...childTotals,
      },
      subtasks,
      dependencies,
    );
  },

  /** A parent's subtasks plus the roll-up, for the panel's own refreshes. */
  async listSubtasks(actor: Actor, parentId: string): Promise<SubtaskListDto> {
    const row = await IssueRepository.findDetail(parentId);
    if (!row) throw new NotFoundError("Issue not found.");
    await resolve(row.projectId, actor); // tenant scope (F-1)
    const items = canParentSubtask(row.type)
      ? await IssueRepository.listSubtasks(parentId)
      : [];
    return { items, progress: rollUp(row.estimateMinutes, items, await treeLoggedMinutes(row.id, items)) };
  },

  /**
   * Create a subtask under a parent (BR-12).
   *
   * Delegates to `create` rather than duplicating it: a subtask is an issue, so
   * everything create already does — RBAC, the archived-project check, assignee
   * validation, required custom fields, the key counter, the assignment
   * notification — has to happen here too, and a second write path would be a
   * second place for those to drift.
   */
  async createSubtask(
    actor: Actor,
    parentId: string,
    input: CreateSubtaskInput,
  ): Promise<IssueDetailDto> {
    const parentRow = await IssueRepository.findDetail(parentId);
    if (!parentRow) throw new NotFoundError("Parent issue not found.");
    // Every hierarchy rule — parent type, same project, no nesting, the cap —
    // in the one guard, and it hands back the parent's sprint (BR-4).
    const parent = await assertValidSubtaskParent(parentRow.projectId, parentId);
    return this.create(actor, parentRow.projectId, {
      ...input,
      type: "SUBTASK",
      parentId: parent.id,
      // BR-4: a subtask has no sprint of its own, it is wherever its parent is.
      sprintId: parent.sprintId,
    });
  },

  // A project's epics for the create/edit selector and the board Epic filter
  // (ADR-0026). Read-only; visible to any org member who can see the project.
  // A first page, searched on the server past it (PERF-30, BR-4c).
  async listEpics(
    actor: Actor,
    projectId: string,
    query: { q?: string; take?: number; ids?: string[] } = {},
  ): Promise<EpicListDto> {
    await resolve(projectId, actor); // existence + tenant scope (F-1)
    const take = query.take ?? EPIC_PAGE_SIZE;
    const ids = query.ids ?? [];
    const [rows, chosen] = await Promise.all([
      IssueRepository.listEpics(projectId, { q: query.q || undefined, take: take + 1 }),
      ids.length > 0 ? IssueRepository.epicsByIds(projectId, ids) : Promise.resolve([]),
    ]);
    const epics: EpicSummaryDto[] = rows.slice(0, take);
    const shown = new Set(epics.map((e) => e.id));
    // After the page, so the page itself reads as it always has.
    for (const epic of chosen) if (!shown.has(epic.id)) epics.push(epic);
    return { epics, hasMore: rows.length > take };
  },

  async create(
    actor: Actor,
    projectId: string,
    input: InternalCreateIssueInput,
  ): Promise<IssueDetailDto> {
    const { context, role } = await resolve(projectId, actor);
    if (!canWrite(role)) {
      throw new ForbiddenError("You need to be a project member to create issues.");
    }
    if (context.status === "ARCHIVED") {
      throw new ConflictError("Archived projects are read-only.");
    }
    // Estimate is a LEAD-only planning decision (ADR-0030 BR-5). A non-lead who
    // sends one is rejected, mirroring the dedicated estimate endpoint.
    if (input.estimateMinutes != null && !canManageProject(role)) {
      throw new ForbiddenError("Only a project lead can set the estimate.");
    }
    // BR-6: refused, not silently dropped. A client that sends points on a
    // subtask has a wrong model of the hierarchy and should be told.
    if (input.type === "SUBTASK" && input.storyPoints != null) {
      throw new ValidationError(
        "A subtask can't carry story points — estimate the parent instead.",
      );
    }
    // BR-20, the schedule endpoint's rule (28_timeline BR-4) at creation.
    if (input.startDate && input.dueDate && input.startDate.slice(0, 10) > input.dueDate.slice(0, 10)) {
      throw new ValidationError("The start date can't be after the due date.");
    }
    await validateAssignee(projectId, input.assigneeId);
    await validateEpic(projectId, input.epicId, { type: input.type });
    // A subtask's sprint is its parent's (BR-4), already checked by the caller.
    if (input.type !== "SUBTASK") await validateCreateSprint(projectId, input.sprintId);
    const labelIds = [...new Set(input.labelIds ?? [])];
    const componentIds = [...new Set(input.componentIds ?? [])];
    const { componentLeadId } = await validateCreateLinks(
      context.organizationId,
      projectId,
      labelIds,
      componentIds,
    );
    const assigneeId = input.assigneeId || componentLeadId;

    // Required custom fields are enforced HERE and nowhere else (ADR-0042 §4):
    // blocking edits instead would make every pre-existing issue unsavable the
    // moment somebody adds a required field to an established project.
    const missing = await CustomFieldService.missingRequired(
      projectId,
      input.customFields ?? {},
    );
    if (missing.length > 0) {
      throw new ValidationError(
        `${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} required on new issues in this project.`,
      );
    }

    const row = await IssueRepository.createWithKey({
      projectId,
      type: input.type,
      title: input.title,
      description: input.description ?? null,
      priority: input.priority,
      assigneeId: assigneeId ?? null,
      reporterId: actor.userId,
      epicId: input.epicId ?? null,
      parentId: input.parentId ?? null,
      sprintId: input.sprintId ?? null,
      storyPoints: input.storyPoints ?? null,
      dueDate: input.dueDate ? new Date(input.dueDate) : null,
      startDate: input.startDate ? startOfDay(input.startDate) : null,
      estimateMinutes: input.estimateMinutes ?? null,
      creatorId: actor.userId,
      labelIds,
      componentIds,
    });
    // After the issue exists, because a value row needs an issueId. A bad
    // value throws and leaves the issue created — acceptable, and far better
    // than the alternative of validating twice or wrapping the key generator
    // in someone else's transaction.
    if (input.customFields && Object.keys(input.customFields).length > 0) {
      await CustomFieldService.setForIssue(
        actor,
        { id: row.id, projectId },
        { values: input.customFields },
      );
    }
    // The first line of the issue's history (BR-13). The key is in afterData
    // because the admin audit log shows rows without joining the issue.
    await AuditLogService.record({
      organizationId: context.organizationId,
      actorId: actor.userId,
      action: "ISSUE_CREATED",
      entityType: "Issue",
      entityId: row.id,
      afterData: { key: row.key, type: row.type },
    });
    // The same audit rows as setting them later (17_labels, 18_components), so
    // the log reads the same however the labels got there.
    if (labelIds.length > 0) {
      await AuditLogService.record({
        organizationId: context.organizationId,
        actorId: actor.userId,
        action: "ISSUE_LABELS_SET",
        entityType: "Issue",
        entityId: row.id,
        afterData: { labelIds },
      });
    }
    if (componentIds.length > 0) {
      await AuditLogService.record({
        organizationId: context.organizationId,
        actorId: actor.userId,
        action: "ISSUE_COMPONENTS_SET",
        entityType: "Issue",
        entityId: row.id,
        afterData: { componentIds },
      });
    }
    await RecentItemService.record(actor, "ISSUE", row.id, "EDITED");
    // Notify the assignee if the issue was created already assigned (ADR-0019).
    await NotificationService.issueAssigned(actor, {
      issueId: row.id,
      issueKey: row.key,
      issueTitle: row.title,
      assigneeId: row.assigneeId,
    });
    // Rules react AFTER the write commits, never inside it (ADR-0050 §5): an
    // automation may not roll back the issue somebody just created. Dispatch
    // swallows its own failures for the same reason.
    const automated = await AutomationService.dispatch(actor, {
      trigger: "ISSUE_CREATED",
      projectId,
      organizationId: context.organizationId,
      issueId: row.id,
    });
    // Re-read only when a rule actually wrote, so an unautomated project pays
    // nothing: `row` was fetched before the rules ran and would otherwise show
    // the priority the issue held for the millisecond before it was escalated.
    const finalRow = await refreshed(row, automated);
    const dto = await toDetailDto(finalRow, actor, role);
    // After the write commits, never inside it, and best-effort: a webhook may
    // not slow or fail the action a person took (ADR-0052 §8). Emitted AFTER
    // the automation dispatch so subscribers see the issue as it ended up,
    // not as it was for the millisecond before a rule escalated it.
    await WebhookService.emit(context.organizationId, "issue.created", toPublicIssue(dto));
    return dto;
  },

  async update(
    actor: Actor,
    issueId: string,
    input: UpdateIssueInput,
  ): Promise<IssueDetailDto> {
    const existing = await IssueRepository.findDetail(issueId);
    if (!existing) throw new NotFoundError("Issue not found.");
    const { context, role } = await resolve(existing.projectId, actor);
    if (!canWrite(role)) {
      throw new ForbiddenError("You need to be a project member to edit issues.");
    }
    if (context.status === "ARCHIVED") {
      throw new ConflictError("Archived projects are read-only.");
    }
    if (input.assigneeId !== undefined) {
      await validateAssignee(existing.projectId, input.assigneeId);
    }
    // Re-sending the current reporter is a no-op, not a lead-only act, so a
    // form that posts every field doesn't 403 a member (BR-16).
    const reporterIdWrite =
      input.reporterId !== existing.reporterId ? input.reporterId : undefined;
    if (reporterIdWrite !== undefined) {
      if (!canManageProject(role)) {
        throw new ForbiddenError("Only a project lead can change the reporter.");
      }
      await validateReporter(existing.projectId, context.organizationId, reporterIdWrite);
    }
    // ── Subtask conversions (BR-10, ADR-0045 §10) ─────────────────────────
    //
    // `parentId` and `type` are decided together, here, so the pair can never
    // be written in a state the CHECK constraint would reject. An explicit
    // `parentId` drives the type; a `type` change of its own can only ever
    // promote a subtask out.
    let parentIdWrite: string | null | undefined = undefined;
    let convertedType: IssueTypeDto | undefined = undefined;
    // BR-4: becoming a subtask means adopting the parent's sprint, in the same
    // write. Leaving it behind would put a subtask in a different sprint from
    // its parent, which is exactly the split BR-4 exists to prevent.
    let sprintIdWrite: string | null | undefined = undefined;
    // Subtasks are not sprint scope (ADR-0091 §1), so a conversion moves the
    // issue into or out of its sprint's scope even when `sprintId` stays put.
    // Recorded as the membership event every other move writes, in scope
    // terms, so burndown v2 places it on the day it happened (RP-12).
    let scopeChange: { from: string | null; to: string | null } | null = null;

    if (input.parentId !== undefined) {
      if (input.parentId === null) {
        // Subtask → issue. Becomes a plain TASK unless the caller asked for a
        // specific standalone type in the same request.
        parentIdWrite = null;
        convertedType =
          input.type && input.type !== "SUBTASK" ? input.type : "TASK";
        // It stays in its parent's sprint, now as scope.
        if (existing.type === "SUBTASK" && existing.sprintId) scopeChange = { from: null, to: existing.sprintId };
      } else {
        // Issue → subtask.
        if (existing.type === "EPIC") {
          throw new ValidationError(
            "An Epic can't become a subtask. Convert it to a Story or Task first.",
          );
        }
        const epicChildren = await IssueRepository.listChildren(existing.id);
        if (epicChildren.length > 0) {
          throw new ConflictError(
            "This issue has child issues under it — reassign them before making it a subtask.",
          );
        }
        const parent = await assertValidSubtaskParent(existing.projectId, input.parentId, {
          id: existing.id,
        });
        parentIdWrite = input.parentId;
        convertedType = "SUBTASK";
        if (parent.sprintId !== existing.sprintId) sprintIdWrite = parent.sprintId;
        // It leaves its sprint's scope; the parent's sprint it joins counts
        // only the parent. A subtask moving to another parent was never scope.
        if (existing.type !== "SUBTASK" && existing.sprintId) scopeChange = { from: existing.sprintId, to: null };
      }
    } else if (input.type && input.type !== "SUBTASK" && existing.type === "SUBTASK") {
      // Changing a subtask's type without naming a parent detaches it — the
      // alternative is writing a non-SUBTASK row that still has a parentId,
      // which the CHECK constraint would reject as a 500 rather than a clear
      // error.
      parentIdWrite = null;
      if (existing.sprintId) scopeChange = { from: null, to: existing.sprintId };
    } else if (input.type === "SUBTASK" && existing.type !== "SUBTASK") {
      throw new ValidationError(
        "Choose a parent to convert this into a subtask.",
      );
    }

    // Hierarchy integrity on type/parent changes (BR-4, ADR-0026).
    const effectiveType = convertedType ?? input.type ?? (existing.type as IssueTypeDto);

    // BR-6 on the edit path. Only an EXPLICIT points value is refused; points
    // the issue already had are cleared by the conversion below rather than
    // turned into an error the user cannot act on from the convert dialog.
    if (effectiveType === "SUBTASK" && input.storyPoints != null) {
      throw new ValidationError(
        "A subtask can't carry story points — estimate the parent instead.",
      );
    }
    // Converting an Epic that still has children to another type would leave
    // those children under a non-epic parent — block it (fix children first).
    if (existing.type === "EPIC" && input.type && input.type !== "EPIC") {
      const children = await IssueRepository.listChildren(existing.id);
      if (children.length > 0) {
        throw new ConflictError(
          "This Epic has child issues — reassign or remove them before changing its type.",
        );
      }
    }
    // Decide the parent to persist. An explicit epicId is validated against the
    // effective type; converting an issue INTO an Epic clears any parent it had
    // (an Epic can never be a child).
    let epicIdWrite: string | null | undefined = undefined;
    if (input.epicId !== undefined) {
      await validateEpic(existing.projectId, input.epicId, {
        type: effectiveType,
        id: existing.id,
      });
      epicIdWrite = input.epicId;
    } else if (effectiveType === "EPIC" && existing.epicId) {
      epicIdWrite = null;
    } else if (effectiveType === "SUBTASK" && existing.epicId) {
      // BR-3: a subtask reaches its epic through its parent, so becoming one
      // releases any epic it held directly.
      epicIdWrite = null;
    }

    // Becoming a subtask clears the points it can no longer carry (BR-6). The
    // UI warns before this happens — it is not a silent loss.
    const storyPointsWrite =
      effectiveType === "SUBTASK" && existing.storyPoints !== null
        ? null
        : input.storyPoints;

    // Optimistic concurrency (ADR-0011): scalar FKs (assigneeId/epicId/parentId)
    // are set directly rather than via relation connect/disconnect, because the
    // version-checked write uses updateMany (which sets only scalar columns).
    const write = {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        // `effectiveType`, not `input.type`: a conversion decides the type from
        // the parent, and writing the raw input here would let the pair drift
        // into the state the CHECK constraint rejects.
        ...(effectiveType !== existing.type ? { type: effectiveType } : {}),
        ...(parentIdWrite !== undefined ? { parentId: parentIdWrite } : {}),
        ...(sprintIdWrite !== undefined ? { sprintId: sprintIdWrite } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId } : {}),
        ...(reporterIdWrite !== undefined ? { reporterId: reporterIdWrite } : {}),
        ...(epicIdWrite !== undefined ? { epicId: epicIdWrite } : {}),
        ...(storyPointsWrite !== undefined ? { storyPoints: storyPointsWrite } : {}),
        ...(input.dueDate !== undefined
          ? { dueDate: input.dueDate ? new Date(input.dueDate) : null }
          : {}),
    };
    const row = await IssueRepository.updateWithVersion(issueId, input.expectedVersion, write, actor.userId);
    if (!row) {
      throw new ConflictError(
        "This issue was changed by someone else — refresh to see the latest, then reapply your edit.",
      );
    }
    await RecentItemService.record(actor, "ISSUE", issueId, "EDITED");
    if (scopeChange) {
      await AuditLogService.record({
        organizationId: context.organizationId,
        actorId: actor.userId,
        action: "ISSUE_SPRINT_CHANGED",
        entityType: "Issue",
        entityId: issueId,
        beforeData: { sprintId: scopeChange.from },
        afterData: { sprintId: scopeChange.to },
      });
    }
    // Who reassigned what, when (ADR-0057; HOME-5). Home's activity feed reads
    // this, and nothing else records it — the automation trigger below fires
    // and is gone. Compared against `existing` for the same reason as triggers.
    if (input.assigneeId !== undefined && input.assigneeId !== existing.assigneeId) {
      await AuditLogService.record({
        organizationId: context.organizationId,
        actorId: actor.userId,
        action: "ISSUE_ASSIGNEE_CHANGED",
        entityType: "Issue",
        entityId: issueId,
        beforeData: { assigneeId: existing.assigneeId },
        afterData: { assigneeId: input.assigneeId },
      });
    }
    // The rest of the edit, for the issue's Activity tab (BR-13, ADR-0061).
    // Assignee, sprint, labels and components have events of their own.
    const fields = changedFields(existing, write);
    if (fields) {
      await AuditLogService.record({
        organizationId: context.organizationId,
        actorId: actor.userId,
        action: "ISSUE_FIELDS_CHANGED",
        entityType: "Issue",
        entityId: issueId,
        beforeData: fields.before,
        afterData: fields.after,
      });
    }
    // Notify a newly-assigned user (reassignment to someone else — ADR-0019).
    if (
      input.assigneeId !== undefined &&
      input.assigneeId &&
      input.assigneeId !== existing.assigneeId
    ) {
      await NotificationService.issueAssigned(actor, {
        issueId,
        issueKey: row.key,
        issueTitle: row.title,
        assigneeId: input.assigneeId,
      });
    }
    // Automation triggers, on the fields that ACTUALLY changed (ADR-0050).
    // Comparing against `existing` rather than trusting the input: a PATCH that
    // re-sends the current assignee has changed nothing, and firing "assignee
    // changed" for it would make every save look like a reassignment.
    const triggers: AutomationTriggerDto[] = [];
    if (input.assigneeId !== undefined && input.assigneeId !== existing.assigneeId) {
      triggers.push("ASSIGNEE_CHANGED");
    }
    if (input.priority !== undefined && input.priority !== existing.priority) {
      triggers.push("PRIORITY_CHANGED");
    }
    let automated = false;
    for (const trigger of triggers) {
      automated =
        (await AutomationService.dispatch(actor, {
          trigger,
          projectId: existing.projectId,
          organizationId: context.organizationId,
          issueId,
        })) || automated;
    }
    const dto = await toDetailDto(await refreshed(row, automated), actor, role);
    await WebhookService.emit(context.organizationId, "issue.updated", toPublicIssue(dto));
    return dto;
  },

  /**
   * Move an issue to one of its project's statuses (30_workflow BR-10) and
   * audit it for cycle-time (BR-6).
   *
   * Takes a STATUS ID, not a category. Statuses are per-project data now, and
   * a project can have three of them in the same category — "In QA", "In
   * review", "Waiting on customer" are all IN_REVIEW — so a category could not
   * name where the issue is going.
   */
  async transition(
    actor: Actor,
    issueId: string,
    toStatusId: string,
    expectedVersion: number,
  ): Promise<IssueDetailDto> {
    const existing = await IssueRepository.findDetail(issueId);
    if (!existing) throw new NotFoundError("Issue not found.");
    const { context, role } = await resolve(existing.projectId, actor);
    if (!canWrite(role)) {
      throw new ForbiddenError("You need to be a project member to change status.");
    }
    if (context.status === "ARCHIVED") {
      throw new ConflictError("Archived projects are read-only.");
    }
    const target = await WorkflowService.requireStatus(existing.projectId, toStatusId);
    if (existing.statusId === target.id) {
      return await toDetailDto(existing, actor, role);
    }
    // The project's own rules, when it has opted into them. Unrestricted by
    // default — ClickUp and Asana let you move anything anywhere, and so does
    // Jira's default workflow (30_workflow BR-10).
    await WorkflowService.assertTransitionAllowed(
      existing.projectId,
      existing.statusId,
      target.id,
    );
    await this.assertSubtasksAllowDone(
      existing.id,
      existing.type as IssueTypeDto,
      target.category,
    );

    // Optimistic concurrency (ADR-0011): reject if the issue changed since read.
    const row = await IssueRepository.setStatusWithVersion(
      issueId,
      expectedVersion,
      { id: target.id, category: target.category },
      existing.status,
      actor.userId,
    );
    if (!row) {
      throw new ConflictError(
        "This issue was changed by someone else — refresh and try the status change again.",
      );
    }
    await RecentItemService.record(actor, "ISSUE", issueId, "TRANSITIONED");
    await AuditLogService.record({
      organizationId: context.organizationId,
      actorId: actor.userId,
      action: "ISSUE_STATUS_CHANGED",
      entityType: "Issue",
      entityId: issueId,
      // The NAME, not the category — an audit line reading "IN_REVIEW ->
      // IN_REVIEW" is useless on a project with three review statuses.
      beforeData: { status: existing.workflowStatus.name, category: existing.status },
      afterData: { status: target.name, category: target.category },
    });
    // Everyone watching the issue (ADR-0063): participants unless they
    // unwatched, plus anyone who pressed Watch.
    await NotificationService.issueStatusChanged(actor, {
      issueId,
      issueKey: existing.key,
      // The name a human recognises, not the category behind it.
      status: target.name,
      recipientIds: await issueAudience(issueId, existing),
    });
    // …and anyone this issue was blocking (ADR-0046 §6). Best-effort inside
    // the service it belongs to, so a notification failure can never fail the
    // transition that triggered it.
    // The CATEGORY decides, not the name: a project may call its finished
    // column "Shipped" or "Closed", and anything waiting on this issue is
    // unblocked either way (30_workflow BR-3).
    if (target.category === "DONE") {
      await DependencyService.notifyUnblocked(actor, { id: issueId, key: existing.key });
      // An "N days after the last one is done" recurrence schedules its next
      // firing from here (32_recurring BR-3). Best-effort inside the service —
      // a scheduling failure must never fail the status change.
      await RecurrenceService.onIssueCompleted({
        id: issueId,
        recurrenceId: existing.recurrenceId,
      });
    }
    const automated = await AutomationService.dispatch(actor, {
      trigger: "STATUS_CHANGED",
      projectId: existing.projectId,
      organizationId: context.organizationId,
      issueId,
    });
    const dto = await toDetailDto(await refreshed(row, automated), actor, role);
    // A status change is an update, not an event of its own: `issue.updated`
    // carries the new status, and a separate `issue.status_changed` would make
    // every subscriber handle two events to learn one thing.
    await WebhookService.emit(context.organizationId, "issue.updated", toPublicIssue(dto));
    return dto;
  },

  // Board/Backlog reorder (05_board.md BR-3/BR-4, 06_backlog.md, ADR-0009,
  // ADR-0013). One `rank` per issue; the `scope` selects which view's neighbours
  // to validate against, so the same endpoint serves both without a rank column
  // per view. A single-row write, guarded by optimistic concurrency.
  async reorder(
    actor: Actor,
    issueId: string,
    input: ReorderIssueInput,
  ): Promise<IssueDetailDto> {
    const existing = await IssueRepository.findDetail(issueId);
    if (!existing) throw new NotFoundError("Issue not found.");
    const { context, role } = await resolve(existing.projectId, actor);
    if (!canWrite(role)) {
      throw new ForbiddenError("You need to be a project member to reorder issues.");
    }
    if (context.status === "ARCHIVED") {
      throw new ConflictError("Archived projects are read-only.");
    }
    // A card cannot be positioned relative to itself.
    if (input.beforeId === issueId || input.afterId === issueId) {
      throw new ValidationError("A card cannot be positioned relative to itself.");
    }

    return input.scope === "backlog"
      ? this.reorderInBacklog(actor, existing, role, input)
      : this.reorderOnBoard(actor, context, existing, role, input);
  },

  // Board reorder: neighbours must share the DESTINATION column; an optional
  // `status` combines a column move with the reorder (BR-3/BR-4, ADR-0009).
  async reorderOnBoard(
    actor: Actor,
    context: ProjectContext,
    existing: IssueRow,
    role: ProjectRoleDto | null,
    input: ReorderIssueInput,
  ): Promise<IssueDetailDto> {
    // A board column is a STATUS now, not a category (30_workflow BR-5): a
    // project can have three columns that are all IN_PROGRESS.
    const destStatusId = input.statusId ?? existing.statusId;
    const statusChanged = destStatusId !== existing.statusId;
    const destStatus = statusChanged
      ? await WorkflowService.requireStatus(existing.projectId, destStatusId)
      : { id: existing.statusId, category: existing.status, name: "" };

    if (statusChanged) {
      // A column drag runs the SAME guard as the status endpoint. Guarding only
      // one of them leaves the board as the way round the rule, which is worse
      // than not having the rule.
      await WorkflowService.assertTransitionAllowed(
        existing.projectId,
        existing.statusId,
        destStatus.id,
      );
      await this.assertSubtasksAllowDone(
        existing.id,
        existing.type as IssueTypeDto,
        destStatus.category,
      );
    }

    // Neighbours must be non-deleted issues in the SAME project and the
    // DESTINATION column — validated here, never trusted from the client (BR-4).
    const [before, after] = await Promise.all([
      input.beforeId
        ? IssueRepository.findRankInColumn(input.beforeId, existing.projectId, destStatus.id)
        : Promise.resolve(null),
      input.afterId
        ? IssueRepository.findRankInColumn(input.afterId, existing.projectId, destStatus.id)
        : Promise.resolve(null),
    ]);
    if (input.beforeId && !before) {
      throw new ConflictError("The card you dropped after is no longer in that column — refresh and retry.");
    }
    if (input.afterId && !after) {
      throw new ConflictError("The card you dropped before is no longer in that column — refresh and retry.");
    }

    const rank = this.rankOrConflict(before?.rank ?? null, after?.rank ?? null, actor.userId);

    // Optimistic concurrency (ADR-0011): applies only if the card is still at
    // the version the client dragged from; otherwise it's a lost update.
    const row = await IssueRepository.reorderWithVersion(
      existing.id,
      input.expectedVersion,
      {
        rank,
        status: statusChanged
          ? { id: destStatus.id, category: destStatus.category, from: existing.status }
          : undefined,
      },
      actor.userId,
    );
    if (!row) {
      throw new ConflictError(
        "This card was changed by someone else — refresh the board and try the move again.",
      );
    }
    if (statusChanged) {
      await AuditLogService.record({
        organizationId: context.organizationId,
        actorId: actor.userId,
        action: "ISSUE_STATUS_CHANGED",
        entityType: "Issue",
        entityId: existing.id,
        beforeData: { status: existing.workflowStatus.name, category: existing.status },
        afterData: { status: destStatus.name, category: destStatus.category },
      });
      // A drag into Done unblocks people exactly as the status menu does
      // (ADR-0046 §6). Wiring only the menu would make the notification depend
      // on which control someone happened to use.
      if (destStatus.category === "DONE") {
        await DependencyService.notifyUnblocked(actor, {
          id: existing.id,
          key: existing.key,
        });
        // Same as the status menu. Wiring only one of them would make a
        // recurrence depend on which control somebody happened to use.
        await RecurrenceService.onIssueCompleted({
          id: existing.id,
          recurrenceId: existing.recurrenceId,
        });
      }
      // A column drag fires the same trigger the status menu does. Wiring only
      // one of them would make a rule depend on which control somebody used.
      const automated = await AutomationService.dispatch(actor, {
        trigger: "STATUS_CHANGED",
        projectId: existing.projectId,
        organizationId: context.organizationId,
        issueId: existing.id,
      });
      const dto = await toDetailDto(await refreshed(row, automated), actor, role);
      await WebhookService.emit(context.organizationId, "issue.updated", toPublicIssue(dto));
      return dto;
    }
    return await toDetailDto(row, actor, role);
  },

  // Backlog reorder (ADR-0013): a single flat list of unscheduled issues across
  // all statuses. Neighbours are validated against the backlog, not a column;
  // status is never changed here (a backlog drag only reprioritises).
  async reorderInBacklog(
    actor: Actor,
    existing: IssueRow,
    role: ProjectRoleDto | null,
    input: ReorderIssueInput,
  ): Promise<IssueDetailDto> {
    if (input.statusId && input.statusId !== existing.statusId) {
      throw new ValidationError("Backlog reordering cannot change an issue's status.");
    }
    // The issue itself must be in the backlog to be reordered within it.
    if (existing.sprintId !== null) {
      throw new ConflictError("This issue is in a sprint, not the backlog — refresh and retry.");
    }
    // A subtask is never in the backlog (BR-5), so it can never be reordered
    // within one. The UI cannot offer this; the check is here because the API
    // is reachable without it.
    if (existing.type === "SUBTASK") {
      throw new ValidationError(
        "A subtask is ordered under its parent, not in the backlog.",
      );
    }

    // Neighbours must be non-deleted, unscheduled issues in the SAME project.
    const [before, after] = await Promise.all([
      input.beforeId
        ? IssueRepository.findRankInBacklog(input.beforeId, existing.projectId)
        : Promise.resolve(null),
      input.afterId
        ? IssueRepository.findRankInBacklog(input.afterId, existing.projectId)
        : Promise.resolve(null),
    ]);
    if (input.beforeId && !before) {
      throw new ConflictError("The item you dropped after is no longer in the backlog — refresh and retry.");
    }
    if (input.afterId && !after) {
      throw new ConflictError("The item you dropped before is no longer in the backlog — refresh and retry.");
    }

    const rank = this.rankOrConflict(before?.rank ?? null, after?.rank ?? null, actor.userId);

    // Group-by-epic drag (ADR-0026): a backlog drop into a different epic group
    // reassigns the parent in the SAME atomic, version-checked write as the
    // reorder — no second round-trip, no duplicate move logic.
    if (input.epicId !== undefined) {
      await assertValidEpicParent(existing.projectId, input.epicId, {
        type: existing.type as IssueTypeDto,
        id: existing.id,
      });
    }

    const row = await IssueRepository.reorderWithVersion(
      existing.id,
      input.expectedVersion,
      { rank, ...(input.epicId !== undefined ? { epicId: input.epicId } : {}) },
      actor.userId,
    );
    if (!row) {
      throw new ConflictError(
        "This item was changed by someone else — refresh the backlog and try the move again.",
      );
    }
    return await toDetailDto(row, actor, role);
  },

  /**
   * BR-7 — a parent cannot move into DONE while a subtask is open.
   *
   * Jira warns and lets you through. EAGLES refuses, because cycle time and
   * velocity are both replayed from status transitions (ADR-0031): a story
   * marked Done over three open subtasks records a completion that did not
   * happen, and every number downstream is then wrong in a way nobody can see.
   *
   * Scoped narrowly on purpose — it fires only on the move INTO Done, so adding
   * a subtask to an already-done parent stays legal (that is new discovery, not
   * a false completion).
   */
  async assertSubtasksAllowDone(
    issueId: string,
    type: IssueTypeDto,
    to: IssueStatusDto,
  ): Promise<void> {
    if (to !== "DONE" || !canParentSubtask(type)) return;
    const open = await IssueRepository.countOpenSubtasks(issueId);
    if (open > 0) {
      throw new ConflictError(
        `${open} ${open === 1 ? "subtask is" : "subtasks are"} still open — finish or remove ${open === 1 ? "it" : "them"} before marking this done.`,
      );
    }
  },

  // Rank between two neighbours, or a ConflictError if they're out of order
  // (a stale client view / lost race) — shared by both reorder scopes.
  rankOrConflict(before: string | null, after: string | null, actorId: string): string {
    try {
      return rankBetween(before, after, actorId);
    } catch {
      throw new ConflictError("The list changed — refresh and try the move again.");
    }
  },

  // BR-2: LEAD, or the issue's reporter/assignee, may delete.
  async delete(actor: Actor, issueId: string): Promise<void> {
    const existing = await IssueRepository.findDetail(issueId);
    if (!existing) throw new NotFoundError("Issue not found.");
    const { context, role } = await resolve(existing.projectId, actor);
    const allowed =
      role === "LEAD" ||
      existing.reporterId === actor.userId ||
      existing.assigneeId === actor.userId;
    if (!canWrite(role) || !allowed) {
      throw new ForbiddenError("Only a lead or the issue's reporter/assignee can delete it.");
    }
    if (context.status === "ARCHIVED") {
      throw new ConflictError("Archived projects are read-only.");
    }
    // Two different relationships, two different rules — each stated where it
    // applies rather than one rule awkwardly covering both.
    //
    // An Epic's children DETACH (epicId → null, ADR-0026 §2): they are real work
    // items that outlive the grouping. A parent's subtasks CASCADE (ADR-0045
    // §9): "write the tests", detached from "add login", is noise nobody will
    // ever triage. Both are soft — the app never hard-deletes.
    if (existing.type === "EPIC") {
      await IssueRepository.detachChildren(existing.id, actor.userId);
    }
    if (canParentSubtask(existing.type as IssueTypeDto)) {
      await IssueRepository.softDeleteSubtasks(existing.id, actor.userId);
    }
    await IssueRepository.softDelete(issueId, actor.userId);
    await WebhookService.emit(context.organizationId, "issue.deleted", {
      id: existing.id,
      key: existing.key,
      projectId: existing.projectId,
    });
  },
};
