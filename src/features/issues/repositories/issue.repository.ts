import { prisma } from "@/shared/lib/db";
import { WorkflowRepository } from "@/features/workflow/repositories/workflow.repository";
// The Issues list renders the same card as the Board and Backlog, so it reads
// the same shape — chips included (ADR-0018).
import { issueCardSelect } from "@/features/issues/repositories/issue-card.repository";
import { rankAppend } from "@/shared/lib/rank";
import { Prisma } from "@prisma/client";
import type { StatusCategory, IssueType } from "@prisma/client";
import {
  issueFilterWhere,
  issueOrderBy,
  reverseOrderBy,
} from "@/features/issues/repositories/issue-filter.repository";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import {
  DEFAULT_PROJECT_ISSUE_SORT,
  type ProjectIssueSortDto,
} from "@/features/issues/types/issue-sort.types";
import type { ResolvedPredicate } from "@/features/custom-fields/lib/field-predicate";
import { insensitiveContains, insensitiveEquals } from "@/shared/lib/insensitive-equals";
import { statusWrite } from "@/features/issues/lib/resolution";

// Prisma is imported ONLY in *.repository.ts files. Key generation reads
// and increments the owning Project row in the same transaction, so keys
// are unique and never reused (docs/02_Modules/04_issues.md BR-1).

const assigneeSelect = {
  select: { id: true, name: true, avatarUrl: true },
} as const;


// Keyset pagination: never return an unbounded result set. `id` is the final
// tiebreaker so the ordering is total and the cursor is deterministic.
export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;

/**
 * The project list's `where`: the shared filter builder (ADR-0008) scoped to
 * one project, plus an optional single workflow status — how one status group
 * on the Issues page asks for its own next page (04_issues BR-10).
 */
function projectListWhere(
  projectId: string,
  filter: ProjectIssueFilter,
  customFields: ResolvedPredicate[],
): Prisma.IssueWhereInput {
  const { statusId, ...rest } = filter;
  return {
    ...issueFilterWhere({ projectIds: [projectId] }, rest, customFields),
    ...(statusId ? { statusId } : {}),
  };
}

/** The shared filter plus the one thing only a single project can ask. */
export type ProjectIssueFilter = IssueFilter & { statusId?: string };

/** How far back the previous/next position is counted (04_issues BR-14). */
export const MAX_POSITION_SCAN = 10_000;

export const IssueRepository = {
  listByProject(
    projectId: string,
    filter: ProjectIssueFilter,
    page: { cursor?: string; take?: number } = {},
    sort: ProjectIssueSortDto = DEFAULT_PROJECT_ISSUE_SORT,
    customFields: ResolvedPredicate[] = [],
  ) {
    const take = Math.min(page.take ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    return prisma.issue.findMany({
      where: projectListWhere(projectId, filter, customFields),
      select: issueCardSelect,
      orderBy: issueOrderBy(sort),
      // Fetch one extra row to detect whether a further page exists.
      take: take + 1,
      ...(page.cursor ? { cursor: { id: page.cursor }, skip: 1 } : {}),
    });
  },

  /**
   * Totals per workflow status (and so per category) under the filter.
   *
   * The caller strips the status constraints first: these are the numbers on
   * the group headers and the status chips, and they must not change as the
   * reader narrows to one status or pages through it.
   */
  /**
   * Where one issue sits in a list: how many rows come before it and the ids
   * either side (04_issues BR-14). The list's own where and order, so the
   * arrows walk exactly what the page shows. Null when the issue isn't in it.
   */
  async neighbours(
    projectId: string,
    filter: ProjectIssueFilter,
    sort: ProjectIssueSortDto,
    customFields: ResolvedPredicate[],
    issueId: string,
  ): Promise<{ before: number | null; previousId: string | null; nextId: string | null } | null> {
    const where = projectListWhere(projectId, filter, customFields);
    const inList = await prisma.issue.count({ where: { AND: [where, { id: issueId }] } });
    if (inList === 0) return null;
    const orderBy = issueOrderBy(sort);
    const reversed = reverseOrderBy(orderBy);
    const after = { cursor: { id: issueId }, skip: 1 } as const;
    // Prisma refuses a cursor on a count when the order has nullable columns
    // (the due-date sorts), so the rows before are read as ids, bounded: a
    // position past the cap is reported as unknown rather than read in full.
    const [earlier, next] = await Promise.all([
      prisma.issue.findMany({
        where,
        orderBy: reversed,
        ...after,
        take: MAX_POSITION_SCAN + 1,
        select: { id: true },
      }),
      prisma.issue.findFirst({ where, orderBy, ...after, select: { id: true } }),
    ]);
    return {
      before: earlier.length > MAX_POSITION_SCAN ? null : earlier.length,
      previousId: earlier[0]?.id ?? null,
      nextId: next?.id ?? null,
    };
  },

  /** The first or last row of a list, for stepping into the next status group. */
  async edge(
    projectId: string,
    filter: ProjectIssueFilter,
    sort: ProjectIssueSortDto,
    customFields: ResolvedPredicate[],
    end: "first" | "last",
  ): Promise<string | null> {
    const orderBy = issueOrderBy(sort);
    const row = await prisma.issue.findFirst({
      where: projectListWhere(projectId, filter, customFields),
      orderBy: end === "first" ? orderBy : reverseOrderBy(orderBy),
      select: { id: true },
    });
    return row?.id ?? null;
  },

  /** Where an issue sits in each grouping: its status, assignee and priority groups. */
  findStatusId(id: string) {
    return prisma.issue.findFirst({
      where: { id, deletedAt: null },
      select: { projectId: true, statusId: true, assigneeId: true, priority: true },
    });
  },

  countByStatus(
    projectId: string,
    filter: ProjectIssueFilter = {},
    customFields: ResolvedPredicate[] = [],
  ) {
    return prisma.issue.groupBy({
      by: ["status", "statusId"],
      where: projectListWhere(projectId, filter, customFields),
      _count: { _all: true },
    });
  },

  /** Totals per assignee under the filter (04_issues BR-19); `null` is Unassigned. */
  countByAssignee(
    projectId: string,
    filter: ProjectIssueFilter = {},
    customFields: ResolvedPredicate[] = [],
  ) {
    return prisma.issue.groupBy({
      by: ["assigneeId"],
      where: projectListWhere(projectId, filter, customFields),
      _count: { _all: true },
    });
  },

  /** Totals per priority under the filter (04_issues BR-19). */
  countByPriority(
    projectId: string,
    filter: ProjectIssueFilter = {},
    customFields: ResolvedPredicate[] = [],
  ) {
    return prisma.issue.groupBy({
      by: ["priority"],
      where: projectListWhere(projectId, filter, customFields),
      _count: { _all: true },
    });
  },

  findDetail(id: string) {
    return prisma.issue.findFirst({
      where: { id, deletedAt: null },
      include: {
        workflowStatus: {
          select: { id: true, name: true, category: true, color: true, position: true, isDefault: true },
        },
        assignee: assigneeSelect,
        reporter: assigneeSelect,
        // Parent epic summary in the same round-trip (no N+1) — ADR-0026.
        epic: { select: { id: true, key: true, title: true } },
        // Parent breadcrumb for a subtask, same round-trip — ADR-0045.
        parent: { select: { id: true, key: true, title: true, type: true, status: true } },
        // The issue page's Sprint field (BR-15).
        sprint: { select: { id: true, name: true, status: true } },
      },
    });
  },

  /**
   * An issue's id from the key a human has in front of them (`VWP-1301`).
   *
   * For the public API, where the key is what appears in a Slack message, a
   * commit and a support ticket — an integration that can only address issues
   * by cuid forces every caller to look one up first.
   *
   * Org-scoped rather than global: keys are unique per project, and two
   * organizations may both have a project keyed `OPS` (F-1).
   */
  findIdByKey(organizationId: string, key: string) {
    return prisma.issue.findFirst({
      where: {
        key: insensitiveEquals(key),
        deletedAt: null,
        project: { organizationId },
      },
      select: { id: true },
    });
  },

  // A project's epics for selectors + the board Epic filter (ADR-0026). Lean
  // summary, newest first so recent epics surface at the top of the picker.
  // A page, searched by title or key (PERF-30); the caller asks for one more
  // than it shows to learn whether there are more.
  listEpics(projectId: string, page: { q?: string; take: number }) {
    return prisma.issue.findMany({
      where: {
        projectId,
        type: "EPIC",
        deletedAt: null,
        ...(page.q
          ? { OR: [{ title: insensitiveContains(page.q) }, { key: insensitiveContains(page.q) }] }
          : {}),
      },
      select: { id: true, key: true, title: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: page.take,
    });
  },

  // These ids, as far as they are live epics of this project: a chosen epic,
  // named even when it is past the picker's first page (PERF-30).
  epicsByIds(projectId: string, ids: string[]) {
    return prisma.issue.findMany({
      where: { id: { in: ids }, projectId, type: "EPIC", deletedAt: null },
      select: { id: true, key: true, title: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
  },

  // An epic's child issues for the detail hierarchy section (ADR-0026), ordered
  // by rank so it reads like the board/backlog. `take` bounds the page's preview
  // (PERF-17); the callers that only ask "any children?" pass none.
  listChildren(epicId: string, take?: number) {
    return prisma.issue.findMany({
      where: { epicId, deletedAt: null },
      take,
      select: {
        id: true,
        key: true,
        title: true,
        type: true,
        status: true,
        workflowStatus: { select: { name: true, color: true } },
      },
      orderBy: [{ rank: "asc" }, { id: "asc" }],
    });
  },

  /** An epic's live children, all and done: the preview's "3/7" and bar (PERF-17). */
  async countChildren(epicId: string): Promise<{ total: number; done: number }> {
    const groups = await prisma.issue.groupBy({
      by: ["status"],
      where: { epicId, deletedAt: null },
      _count: { _all: true },
    });
    return {
      total: groups.reduce((sum, g) => sum + g._count._all, 0),
      done: groups.find((g) => g.status === "DONE")?._count._all ?? 0,
    };
  },

  // Detach an epic's children on delete (ADR-0026 §2): epicId → null, never a
  // cascade, never an orphan. Bumps version like any mutation (ADR-0011).
  detachChildren(epicId: string, actorId: string) {
    return prisma.issue.updateMany({
      where: { epicId, deletedAt: null },
      data: { epicId: null, version: { increment: 1 }, updatedBy: actorId },
    });
  },

  // Lean lookup for sibling features (e.g. Comments) that need the owning
  // project for tenant scope / RBAC without the full detail include.
  findProjectId(id: string) {
    return prisma.issue.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, projectId: true },
    });
  },

  // projectId + current estimate, for the time-tracking summary (ADR-0030).
  findProjectAndEstimate(id: string) {
    return prisma.issue.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, projectId: true, estimateMinutes: true },
    });
  },

  // Set/clear the estimate (time-tracking, BR-5). Deliberately NOT OCC-bound to
  // the issue-edit version — estimate is orthogonal to the edit path.
  setEstimate(id: string, estimateMinutes: number | null, actorId: string) {
    return prisma.issue.update({
      where: { id },
      data: { estimateMinutes, updatedBy: actorId },
      select: { id: true, estimateMinutes: true },
    });
  },

  // Batch id -> projectId, for building links to many issues at once (e.g. the
  // notification list resolves each ISSUE notification's detail-page URL).
  findProjectIdsByIds(ids: string[]) {
    return prisma.issue.findMany({
      where: { id: { in: ids } },
      select: { id: true, projectId: true },
    });
  },

  // Lean context for fanning out a notification about an issue (ADR-0019) —
  // the display key/title and the recipients (assignee + reporter).
  findNotificationContext(id: string) {
    return prisma.issue.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, key: true, title: true, assigneeId: true, reporterId: true },
    });
  },

  // Component default-assignee routing (18_components.md BR-3): assign the issue
  // only if it currently has no assignee — atomic (the `assigneeId: null` guard
  // is in the WHERE), so it never overwrites an existing assignee. Bumps version
  // like any mutation (ADR-0011). Returns the number of rows changed (0 or 1).
  assignIfUnassigned(issueId: string, userId: string, actorId: string) {
    return prisma.issue.updateMany({
      where: { id: issueId, assigneeId: null, deletedAt: null },
      data: { assigneeId: userId, version: { increment: 1 }, updatedBy: actorId },
    });
  },

  findEpic(projectId: string, epicId: string) {
    return prisma.issue.findFirst({
      where: { id: epicId, projectId, type: "EPIC", deletedAt: null },
      select: { id: true },
    });
  },

  // ── Subtasks (ADR-0045) ───────────────────────────────────────────────────

  /**
   * A row that is allowed to parent a subtask: alive, in this project, and of a
   * type that may be a parent (BR-2). Returns null for anything else — an Epic,
   * another subtask, a different project's issue, a deleted one.
   *
   * The type set is the WHERE clause rather than a check on the result, so the
   * one rule lives in the one query the guard calls.
   */
  findSubtaskParentCandidate(projectId: string, parentId: string) {
    return prisma.issue.findFirst({
      where: {
        id: parentId,
        projectId,
        deletedAt: null,
        type: { in: ["STORY", "TASK", "BUG"] },
      },
      select: { id: true, projectId: true, sprintId: true, status: true },
    });
  },

  /** Live subtasks of a parent, optionally ignoring one (the row being moved). */
  countSubtasks(parentId: string, exceptId?: string) {
    return prisma.issue.count({
      where: {
        parentId,
        deletedAt: null,
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
    });
  },

  /**
   * A parent's subtasks for its detail panel.
   *
   * Bounded by BR-9 (50 per parent), so this is deliberately unpaginated — a
   * cursor over at most 50 rows would be ceremony. Ordered by rank so the panel
   * reads in the same order as the board.
   */
  listSubtasks(parentId: string) {
    return prisma.issue.findMany({
      where: { parentId, deletedAt: null },
      select: {
        id: true,
        key: true,
        title: true,
        status: true,
        workflowStatus: {
          select: { id: true, name: true, category: true, color: true, position: true, isDefault: true },
        },
        priority: true,
        estimateMinutes: true,
        version: true,
        assignee: assigneeSelect,
      },
      orderBy: [{ rank: "asc" }, { id: "asc" }],
    });
  },

  /**
   * How many subtasks are still open (BR-7's guard).
   *
   * A count, not a fetch: the transition path needs a number to refuse with,
   * and pulling the rows to length them would be the same query with more work.
   */
  countOpenSubtasks(parentId: string) {
    return prisma.issue.count({
      where: { parentId, deletedAt: null, status: { not: "DONE" } },
    });
  },

  /**
   * Soft-delete a parent's subtasks (BR-8).
   *
   * A cascade, unlike an Epic's children which detach (ADR-0026 §2) — "write
   * the tests", detached from "add login", is noise nobody will triage. Bumps
   * version like any mutation (ADR-0011).
   */
  softDeleteSubtasks(parentId: string, actorId: string) {
    return prisma.issue.updateMany({
      where: { parentId, deletedAt: null },
      data: { deletedAt: new Date(), version: { increment: 1 }, updatedBy: actorId },
    });
  },

  /**
   * Carry a parent's sprint to its subtasks (BR-4).
   *
   * Not version-checked, and deliberately so: this is not an edit anyone made
   * to the subtask, it is the consequence of an edit to its parent that has
   * already passed its own OCC check. Failing the cascade because a subtask
   * was touched a second ago would leave the tree split across two sprints,
   * which is the state BR-4 exists to prevent.
   */
  setSubtasksSprint(parentId: string, sprintId: string | null, actorId: string) {
    return prisma.issue.updateMany({
      where: { parentId, deletedAt: null },
      data: { sprintId, version: { increment: 1 }, updatedBy: actorId },
    });
  },

  async createWithKey(input: {
    projectId: string;
    type: IssueType;
    title: string;
    description: string | null;
    priority: Prisma.IssueCreateInput["priority"];
    assigneeId: string | null;
    reporterId: string;
    epicId: string | null;
    /** Set only for a SUBTASK; the CHECK constraint keeps the two in step. */
    parentId?: string | null;
    /** Inherited from the parent for a subtask (BR-4), null otherwise. */
    sprintId?: string | null;
    storyPoints: number | null;
    dueDate: Date | null;
    /** Absent for a subtask created from its panel, which has no start field. */
    startDate?: Date | null;
    estimateMinutes: number | null;
    creatorId: string;
    /** Written in the same transaction as the issue (04_issues BR-12). */
    labelIds?: string[];
    componentIds?: string[];
  }) {
    const { created, status } = await prisma.$transaction(async (tx) => {
      const project = await tx.project.update({
        where: { id: input.projectId },
        data: { issueKeyCounter: { increment: 1 } },
        select: { key: true, issueKeyCounter: true },
      });
      const key = `${project.key}-${project.issueKeyCounter}`;
      // New issues land on the project's DEFAULT status (30_workflow BR-5) —
      // which is no longer necessarily "To Do", because a team can move the
      // default to whatever they actually start work in.
      const status = await WorkflowRepository.findDefault(tx, input.projectId);
      if (!status) {
        // Every project is seeded with statuses in the same transaction that
        // creates it, so this means the data is broken rather than new. Fail
        // loudly instead of inventing a status.
        throw new Error(`Project ${input.projectId} has no default status.`);
      }
      // Append after the last card in that column by generating a rank between
      // it and the open end — one row, no rebalance (ADR-0009).
      const last = await tx.issue.findFirst({
        where: { projectId: input.projectId, statusId: status.id, deletedAt: null },
        orderBy: { rank: "desc" },
        select: { rank: true },
      });
      const created = await tx.issue.create({
        data: {
          projectId: input.projectId,
          key,
          // The cached category (BR-2) and the resolution date (04_issues
          // BR-16), written in the same statement as the status they are
          // derived from — never in a second update that could fail on its own.
          ...statusWrite(status, null, new Date()),
          type: input.type,
          title: input.title,
          description: input.description,
          priority: input.priority,
          assigneeId: input.assigneeId,
          reporterId: input.reporterId,
          epicId: input.epicId,
          parentId: input.parentId ?? null,
          sprintId: input.sprintId ?? null,
          storyPoints: input.storyPoints,
          dueDate: input.dueDate,
          startDate: input.startDate ?? null,
          estimateMinutes: input.estimateMinutes,
          rank: rankAppend(last?.rank ?? null, input.creatorId),
          createdBy: input.creatorId,
        },
        // PERF-6: no `include`, so this is one INSERT … RETURNING. The
        // relations are read below, after COMMIT, which also stops them
        // lengthening the hold on the project row the key counter locks.
      });
      if (input.labelIds?.length) {
        await tx.issueLabel.createMany({
          data: input.labelIds.map((labelId) => ({
            issueId: created.id,
            labelId,
            createdBy: input.creatorId,
          })),
          skipDuplicates: true,
        });
      }
      if (input.componentIds?.length) {
        await tx.issueComponent.createMany({
          data: input.componentIds.map((componentId) => ({
            issueId: created.id,
            componentId,
            createdBy: input.creatorId,
          })),
          skipDuplicates: true,
        });
      }
      return { created, status };
    });
    // The same shape as findDetail. The status is the one just written; each
    // relation is read only when its id is set, reporter and assignee together.
    const [people, epic, parent, sprint] = await Promise.all([
      prisma.user.findMany({
        where: { id: { in: [created.reporterId, ...(created.assigneeId ? [created.assigneeId] : [])] } },
        ...assigneeSelect,
      }),
      created.epicId
        ? prisma.issue.findUnique({ where: { id: created.epicId }, select: { id: true, key: true, title: true } })
        : null,
      created.parentId
        ? prisma.issue.findUnique({
            where: { id: created.parentId },
            select: { id: true, key: true, title: true, type: true, status: true },
          })
        : null,
      created.sprintId
        ? prisma.sprint.findUnique({ where: { id: created.sprintId }, select: { id: true, name: true, status: true } })
        : null,
    ]);
    const reporter = people.find((p) => p.id === created.reporterId);
    if (!reporter) throw new Error(`Reporter ${created.reporterId} of ${created.key} not found.`);
    return {
      ...created,
      workflowStatus: status,
      assignee: people.find((p) => p.id === created.assigneeId) ?? null,
      reporter,
      epic,
      parent,
      sprint,
    };
  },

  // Version-checked edit (ADR-0011): applies only if the issue is still at
  // `expectedVersion`; returns the updated detail row, or null on a lost update
  // (someone else changed it since the client loaded the form).
  async updateWithVersion(
    id: string,
    expectedVersion: number,
    data: Prisma.IssueUncheckedUpdateInput,
    actorId: string,
  ) {
    const result = await prisma.issue.updateMany({
      where: { id, version: expectedVersion, deletedAt: null },
      data: { ...data, version: { increment: 1 }, updatedBy: actorId },
    });
    if (result.count === 0) return null;
    return IssueRepository.findDetail(id);
  },

  /**
   * Whether a user may be named reporter (04_issues BR-16): a live membership
   * of the project, held by a live, active user of the caller's org. The org
   * is checked on the user, not trusted from the membership, so a stray
   * cross-tenant row still can't be named.
   */
  async isActiveProjectMember(
    projectId: string,
    organizationId: string,
    userId: string,
  ): Promise<boolean> {
    const member = await prisma.projectMember.findFirst({
      where: {
        projectId,
        userId,
        deletedAt: null,
        user: { organizationId, isActive: true, deletedAt: null },
      },
      select: { id: true },
    });
    return member !== null;
  },

  // Version-checked status transition (ADR-0011). Null on a lost update.
  /**
   * Move an issue to a status, version-checked (ADR-0011).
   *
   * Writes the status AND its cached category in one statement — the invariant
   * in 30_workflow BR-2 is not something a second update can be trusted to
   * uphold, because the second update can fail on its own.
   */
  async setStatusWithVersion(
    id: string,
    expectedVersion: number,
    status: { id: string; category: StatusCategory },
    /** The category read at `expectedVersion`; decides `resolvedAt` (BR-16). */
    from: StatusCategory,
    actorId: string,
  ) {
    const where = { id, version: expectedVersion, deletedAt: null };
    const data = {
      ...statusWrite(status, from, new Date()),
      version: { increment: 1 },
      updatedBy: actorId,
    };
    let result;
    try {
      result = await prisma.issue.updateMany({ where, data });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
        throw error;
      }
      // The issue keeps its rank across a status change, and ranks are unique
      // per (project, category). Generated ranks carry a random suffix, so two
      // never match; ranks written without one (the VERUS demo data gives every
      // column the same a0, a1, …) can. The issue then goes to the end of the
      // target column. Deleted rows count: the constraint includes them.
      const issue = await prisma.issue.findUnique({ where: { id }, select: { projectId: true } });
      if (!issue) return null;
      const last = await prisma.issue.findFirst({
        where: { projectId: issue.projectId, status: status.category },
        orderBy: { rank: "desc" },
        select: { rank: true },
      });
      result = await prisma.issue.updateMany({
        where,
        data: { ...data, rank: rankAppend(last?.rank ?? null, actorId) },
      });
    }
    if (result.count === 0) return null;
    return IssueRepository.findDetail(id);
  },

  // Reorder neighbour lookup: the rank of a card that must live in the given
  // project + status column (non-deleted). Returns null if it doesn't — the
  // service treats that as an invalid/stale neighbour (never trust the client).
  findRankInColumn(id: string, projectId: string, statusId: string) {
    return prisma.issue.findFirst({
      where: { id, projectId, statusId, deletedAt: null },
      select: { id: true, rank: true },
    });
  },

  // Backlog reorder neighbour lookup (ADR-0013): the rank of a card that must
  // live in the same project and be unscheduled (`sprintId = null`). The backlog
  // is a single flat list across statuses, so — unlike the board — status is not
  // part of the scope. Returns null for a stale/invalid neighbour.
  findRankInBacklog(id: string, projectId: string) {
    return prisma.issue.findFirst({
      where: { id, projectId, sprintId: null, deletedAt: null },
      select: { id: true, rank: true },
    });
  },

  // Sprint move neighbour lookup (ADR-0014): the rank of a card that must live in
  // the same project and the given sprint. Returns null for a stale/invalid
  // neighbour (never trusted from the client).
  findRankInSprint(id: string, projectId: string, sprintId: string) {
    return prisma.issue.findFirst({
      where: { id, projectId, sprintId, deletedAt: null },
      select: { id: true, rank: true },
    });
  },

  // Sprint membership move (ADR-0014) guarded by optimistic concurrency
  // (ADR-0011): sets `sprintId` (a sprint, or null for the backlog) AND the
  // destination `rank` in one row write. Null if the version no longer matches.
  async moveToSprintWithVersion(
    id: string,
    expectedVersion: number,
    data: { sprintId: string | null; rank: string; epicId?: string | null },
    actorId: string,
  ) {
    const result = await prisma.issue.updateMany({
      where: { id, version: expectedVersion, deletedAt: null },
      data: {
        sprintId: data.sprintId,
        rank: data.rank,
        // Only reassign the parent epic when the move explicitly carries one
        // (a group-by-epic drop out of a sprint); otherwise the epic is left
        // unchanged (an issue keeps its epic while in a sprint) — ADR-0026.
        ...(data.epicId !== undefined ? { epicId: data.epicId } : {}),
        version: { increment: 1 },
        updatedBy: actorId,
      },
    });
    if (result.count === 0) return null;
    return IssueRepository.findDetail(id);
  },

  // Single-row reorder write (ADR-0009) guarded by optimistic concurrency
  // (ADR-0011): applies only if the row is still at `expectedVersion`. Returns
  // the updated detail row, or null if the version no longer matches (a lost
  // update — someone else changed the card since the client read it).
  async reorderWithVersion(
    id: string,
    expectedVersion: number,
    data: {
      rank: string;
      /**
       * Both halves of the invariant, or neither (30_workflow BR-2). `from` is
       * the category read at `expectedVersion` (04_issues BR-17).
       */
      status?: { id: string; category: StatusCategory; from: StatusCategory };
      epicId?: string | null;
    },
    actorId: string,
  ) {
    const result = await prisma.issue.updateMany({
      where: { id, version: expectedVersion, deletedAt: null },
      data: {
        rank: data.rank,
        ...(data.status ? statusWrite(data.status, data.status.from, new Date()) : {}),
        // Group-by-epic backlog drop reassigns the parent in the same write
        // (ADR-0026); omitted for ordinary reorders so the epic is untouched.
        ...(data.epicId !== undefined ? { epicId: data.epicId } : {}),
        version: { increment: 1 },
        updatedBy: actorId,
      },
    });
    if (result.count === 0) return null;
    return IssueRepository.findDetail(id);
  },

  softDelete(id: string, actorId: string) {
    return prisma.issue.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 }, updatedBy: actorId },
    });
  },
};
