import type { Actor } from "@/shared/types/actor";
import { ConflictError, ForbiddenError, NotFoundError } from "@/shared/lib/errors";
import { isOverdue } from "@/shared/lib/day";
import { dayFromIso } from "@/shared/lib/org-day";
import { orgClock, withOrgToday } from "@/shared/lib/org-day.server";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  SavedViewRepository,
} from "@/features/saved-views/repositories/saved-view.repository";
import { parseStoredFilter } from "@/features/saved-views/validation/saved-view.schemas";
import { CustomFieldService } from "@/features/custom-fields/services/custom-field.service";
import { OrgWide, PeopleVisibility } from "@/features/authorization/services/people-visibility.service";
import { ManagementViewAudit } from "@/features/authorization/services/management-view-audit.service";
import type {
  CreateSavedViewInput,
  UpdateSavedViewInput,
} from "@/features/saved-views/validation/saved-view.schemas";
import {
  COUNT_CAP,
  DEFAULT_SORT,
  type CrossProjectIssueDto,
  type FilterNamesDto,
  type IssueQueryResultDto,
  type SavedViewDto,
  type SavedViewSortDto,
} from "@/features/saved-views/types/saved-view.types";

// Business rules: docs/02_Modules/22_saved_views.md (ADR-0040). RBAC is enforced
// here, server-side, on every call — the client never decides scope.

type ViewRow = Awaited<ReturnType<typeof SavedViewRepository.findById>>;

/**
 * THE security rule of this module (ADR-0040 §1, BR-1..BR-3).
 *
 * The projects a query may read come from the VIEWER's membership, never from
 * the saved filter. A view's `projectIds` can only narrow that set. This is
 * what makes a shared view safe: two people opening the same view each see
 * their own slice, and a view naming a project you are not in simply omits it
 * rather than leaking it or erroring.
 *
 * One addition (BR-2a, ADR-0096 §3): a list filtered to a person the viewer
 * manages — or to a team they manage — also reads every active project that
 * person or team works in, so My team's and Workload's links count what
 * Workload counts. The assignee or team term still narrows the rows to that
 * work; nothing else in those projects comes into the list.
 *
 * Returning `[]` is a real answer — "you can see nothing" — and every caller
 * must treat it as an empty result, not as "no filter, show everything".
 */
async function viewerProjectIds(actor: Actor): Promise<string[]> {
  return actor.orgRole === "ADMIN"
    ? (await SavedViewRepository.allProjectIds(actor.organizationId)).map((p) => p.id)
    : (await SavedViewRepository.memberProjectIds(actor.organizationId, actor.userId)).map(
        (m) => m.projectId,
      );
}

/**
 * BR-2a: the projects a manager's person or team filter adds, and the person
 * whose work that opens (for the audit trail; null for a team). Nothing for an
 * admin, whose scope is already every project, or for any other filter.
 */
async function managerReach(
  actor: Actor,
  filter: IssueFilter,
): Promise<{ projectIds: string[]; subjectUserId: string | null }> {
  const none = { projectIds: [], subjectUserId: null };
  if (actor.orgRole === "ADMIN") return none;
  if (filter.assigneeId) {
    if (filter.assigneeId === actor.userId) return none;
    if (!(await PeopleVisibility.canViewUserWork(actor, filter.assigneeId, OrgWide.WORK))) return none;
    const rows = await SavedViewRepository.projectIdsWorkedIn(actor.organizationId, { userId: filter.assigneeId });
    return { projectIds: rows.map((r) => r.id), subjectUserId: filter.assigneeId };
  }
  if (filter.teamId) {
    const scope = await PeopleVisibility.scope(actor, OrgWide.WORK);
    if (!scope.orgWide && !scope.teamIds.has(filter.teamId)) return none;
    const rows = await SavedViewRepository.projectIdsWorkedIn(actor.organizationId, { teamId: filter.teamId });
    return { projectIds: rows.map((r) => r.id), subjectUserId: null };
  }
  return none;
}

function narrow(all: string[], filter: IssueFilter): string[] {
  if (!filter.projectIds?.length) return all;
  const requested = new Set(filter.projectIds);
  return all.filter((id) => requested.has(id));
}

function union(own: string[], extra: string[]): string[] {
  return extra.length ? [...new Set([...own, ...extra])] : own;
}

async function resolveProjectScope(
  actor: Actor,
  filter: IssueFilter,
): Promise<{ projectIds: string[]; subjectUserId: string | null }> {
  const [own, reach] = await Promise.all([viewerProjectIds(actor), managerReach(actor, filter)]);
  return { projectIds: narrow(union(own, reach.projectIds), filter), subjectUserId: reach.subjectUserId };
}

function toViewDto(row: NonNullable<ViewRow>, actor: Actor): SavedViewDto {
  // Re-validated on the way out (BR-7/BR-8): the column is JSON and Postgres
  // cannot enforce its shape.
  const { filter, corrupt } = parseStoredFilter(row.filter);
  return {
    id: row.id,
    name: row.name,
    filter,
    sort: row.sort as SavedViewSortDto,
    visibility: row.visibility,
    owner: row.owner,
    canEdit: row.ownerId === actor.userId || actor.orgRole === "ADMIN",
    filterCorrupt: corrupt,
  };
}

// `now` is passed in rather than read here, so every row on a page is judged
// overdue against ONE instant. Reading the clock per row lets two issues a
// millisecond apart disagree, and reading it during render is impure.
function toIssueDto(
  row: {
    id: string;
    key: string;
    title: string;
    type: string;
    status: string;
    priority: string;
    storyPoints: number | null;
    dueDate: Date | null;
    updatedAt: Date;
    createdAt: Date;
    version: number;
    projectId: string;
    project: { key: string; name: string };
    workflowStatus?: CrossProjectIssueDto["workflowStatus"];
    assignee: { id: string; name: string; avatarUrl: string | null } | null;
    parentId?: string | null;
    parent?: { key: string } | null;
    _count?: { linksIn: number };
  },
  /** The organization's today (ADR-0095). */
  now: Date,
): CrossProjectIssueDto {
  return {
    id: row.id,
    key: row.key,
    title: row.title,
    type: row.type as CrossProjectIssueDto["type"],
    status: row.status as CrossProjectIssueDto["status"],
    priority: row.priority as CrossProjectIssueDto["priority"],
    storyPoints: row.storyPoints,
    dueDate: row.dueDate ? row.dueDate.toISOString() : null,
    // Done work is never overdue — it is finished, whatever the date said.
    dueOverdue: isOverdue(row.dueDate, row.status === "DONE", now),
    updatedAt: row.updatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    // Carried so a row can drive an optimistic edit later without a refetch.
    version: row.version,
    projectId: row.projectId,
    projectKey: row.project.key,
    projectName: row.project.name,
    workflowStatus: row.workflowStatus as CrossProjectIssueDto["workflowStatus"],
    assignee: row.assignee,
    // Subtask parent (ADR-0045 §6) — this list mixes the two levels.
    parentId: row.parentId ?? null,
    parentKey: row.parent?.key,
    blockedBy: row._count?.linksIn ?? 0,
  };
}

export const SavedViewService = {
  /** The cross-project issue list (BR-1, BR-9, BR-12). */
  async queryIssues(
    actor: Actor,
    applied: IssueFilter,
    sort: SavedViewSortDto = DEFAULT_SORT,
    page: { cursor?: string; take?: number } = {},
  ): Promise<IssueQueryResultDto> {
    // "Overdue" and "this week" on the organization's clock (ADR-0095).
    const filter = await withOrgToday(actor.organizationId, applied);
    const { projectIds, subjectUserId } = await resolveProjectScope(actor, filter);
    // A manager opening a report's work is a management read (ADR-0096 §4).
    if (subjectUserId) await ManagementViewAudit.record(actor, subjectUserId, "ISSUES");
    const take = Math.min(Math.max(page.take ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);

    // No accessible projects is a legitimate empty result, and skipping the
    // query keeps `projectId IN ()` out of the database entirely.
    if (projectIds.length === 0) {
      return {
        items: [],
        nextCursor: null,
        projectsInScope: 0,
        projectsMatched: 0,
        totalCount: 0,
        totalCountCapped: false,
      };
    }

    // Types come from the definitions, never from the request (ADR-0043 §2).
    const predicates = await CustomFieldService.resolvePredicates(actor, filter.customFields);

    // Both queries, one round trip's worth of latency. The count is a
    // denominator only — retrieval stays keyset (ADR-0040 §6), so this adds a
    // bounded aggregate and no OFFSET anywhere.
    const [rows, counted, projectsMatched] = await Promise.all([
      SavedViewRepository.listIssues(projectIds, filter, sort, {
        cursor: page.cursor,
        take,
      }, predicates),
      SavedViewRepository.countIssues(projectIds, filter, COUNT_CAP, predicates),
      SavedViewRepository.matchedProjectCount(projectIds, filter, predicates),
    ]);

    // The repository fetched take+1 purely to answer "is there more".
    const hasMore = rows.length > take;
    const today = dayFromIso(filter.today);
    const items = (hasMore ? rows.slice(0, take) : rows).map((row) => toIssueDto(row, today));
    // The count query took cap+1, so anything above the cap means "more than
    // this" and the exact figure is deliberately unknown.
    const totalCountCapped = counted > COUNT_CAP;
    return {
      items,
      nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null,
      projectsInScope: projectIds.length,
      projectsMatched,
      totalCount: totalCountCapped ? COUNT_CAP : counted,
      totalCountCapped,
    };
  },

  /** Run a stored view (BR-1, BR-3, BR-8). */
  /**
   * Capped counts for the view panel (BR-16): one per filter, in the order
   * given, each over the same scope and where-builder as the list. The
   * caller's projects are read once for the lot.
   */
  async countFilters(
    actor: Actor,
    filters: IssueFilter[],
  ): Promise<{ count: number; capped: boolean }[]> {
    if (filters.length === 0) return [];
    const own = await viewerProjectIds(actor);
    const clock = await orgClock(actor.organizationId);
    return Promise.all(
      filters.map(async (stored) => {
        const filter: IssueFilter = { ...stored, today: clock.todayIso, timeZone: clock.timeZone };
        // Same scope as the list, manager reach included (BR-2a), so a view's
        // count matches the rows it opens.
        const reach = await managerReach(actor, filter);
        const projectIds = narrow(union(own, reach.projectIds), filter);
        if (projectIds.length === 0) return { count: 0, capped: false };
        const predicates = await CustomFieldService.resolvePredicates(actor, filter.customFields);
        const counted = await SavedViewRepository.countIssues(
          projectIds,
          filter,
          COUNT_CAP,
          predicates,
        );
        return counted > COUNT_CAP
          ? { count: COUNT_CAP, capped: true }
          : { count: counted, capped: false };
      }),
    );
  },

  /**
   * The projects the caller's people lists are drawn from (BR-18): every
   * project for an org admin, else the ones they belong to. Also the command
   * palette's people scope (12_search BR-9), so the two can't disagree.
   */
  projectScope(actor: Actor): Promise<string[]> {
    return viewerProjectIds(actor);
  },

  /** People the Assignee picker offers (BR-18). */
  /** Names for the ids in these filters, as far as the caller may see them. */
  async filterNames(actor: Actor, filters: IssueFilter[]): Promise<FilterNamesDto> {
    const collect = (pick: (f: IssueFilter) => (string | undefined)[] | undefined) => [
      ...new Set(filters.flatMap((f) => pick(f) ?? []).filter((id): id is string => !!id)),
    ];
    const ids = {
      sprintIds: collect((f) => [f.sprintId]),
      teamIds: collect((f) => [f.teamId]),
      issueIds: collect((f) => [f.epicId, f.parentId]),
      labelIds: collect((f) => f.labelIds),
      componentIds: collect((f) => f.componentIds),
    };
    const empty: FilterNamesDto = { sprints: {}, teams: {}, issues: {}, labels: {}, components: {} };
    if (Object.values(ids).every((list) => list.length === 0)) return empty;
    const projectIds = await viewerProjectIds(actor);
    const rows = await SavedViewRepository.filterNames(actor.organizationId, projectIds, ids);
    const byId = (list: { id: string; name: string }[]) =>
      Object.fromEntries(list.map((r) => [r.id, r.name]));
    return {
      sprints: byId(rows.sprints),
      teams: byId(rows.teams),
      issues: Object.fromEntries(rows.issues.map((i) => [i.id, `${i.key} ${i.title}`])),
      labels: byId(rows.labels),
      components: byId(rows.components),
    };
  },

  async assigneeOptions(actor: Actor): Promise<{ id: string; name: string; avatarUrl: string | null }[]> {
    if (actor.orgRole === "ADMIN") {
      return SavedViewRepository.assigneeOptions(actor.organizationId, "ALL");
    }
    // The people they manage too (BR-18, BR-2a): a report on none of the
    // viewer's projects is still someone whose work the viewer may list.
    const [projectIds, reports] = await Promise.all([viewerProjectIds(actor), PeopleVisibility.reports(actor)]);
    if (projectIds.length === 0 && reports.size === 0) return [];
    return SavedViewRepository.assigneeOptions(actor.organizationId, projectIds, [...reports]);
  },

  async queryByView(
    actor: Actor,
    viewId: string,
    page: { cursor?: string; take?: number } = {},
  ): Promise<{ view: SavedViewDto; result: IssueQueryResultDto }> {
    const view = await this.get(actor, viewId);
    const result = await this.queryIssues(actor, view.filter, view.sort, page);
    return { view, result };
  },

  async list(actor: Actor): Promise<SavedViewDto[]> {
    const rows = await SavedViewRepository.listViews(actor.organizationId, actor.userId);
    return rows.map((row) => toViewDto(row, actor));
  },

  async get(actor: Actor, id: string): Promise<SavedViewDto> {
    const row = await SavedViewRepository.findById(id, actor.organizationId);
    // A private view belonging to someone else is indistinguishable from one
    // that does not exist — a 403 here would confirm it is real.
    if (!row || (row.visibility === "PRIVATE" && row.ownerId !== actor.userId)) {
      throw new NotFoundError("View not found.");
    }
    return toViewDto(row, actor);
  },

  async create(actor: Actor, input: CreateSavedViewInput): Promise<SavedViewDto> {
    try {
      const row = await SavedViewRepository.create({
        organizationId: actor.organizationId,
        ownerId: actor.userId,
        name: input.name,
        filter: input.filter,
        sort: input.sort,
        visibility: input.visibility,
        actorId: actor.userId,
      });
      return toViewDto(row, actor);
    } catch (error) {
      // The unique index is the source of truth for BR-10; catching its
      // violation is what makes two simultaneous saves safe, where a
      // check-then-insert would let both through.
      if (isUniqueViolation(error)) {
        throw new ConflictError("You already have a view with that name.");
      }
      throw error;
    }
  },

  async update(
    actor: Actor,
    id: string,
    input: UpdateSavedViewInput,
  ): Promise<SavedViewDto> {
    await this.assertCanEdit(actor, id);
    try {
      const row = await SavedViewRepository.update(id, { ...input, actorId: actor.userId });
      return toViewDto(row, actor);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError("You already have a view with that name.");
      }
      throw error;
    }
  },

  async remove(actor: Actor, id: string): Promise<void> {
    await this.assertCanEdit(actor, id);
    await SavedViewRepository.softDelete(id, actor.userId);
  },

  /**
   * Owner or org admin (BR-5). Sharing a view never confers write — otherwise
   * one reader's edit silently changes what the whole org sees.
   */
  async assertCanEdit(actor: Actor, id: string): Promise<void> {
    const row = await SavedViewRepository.findById(id, actor.organizationId);
    if (!row || (row.visibility === "PRIVATE" && row.ownerId !== actor.userId)) {
      throw new NotFoundError("View not found.");
    }
    if (row.ownerId !== actor.userId && actor.orgRole !== "ADMIN") {
      throw new ForbiddenError("Only the owner can change this view.");
    }
  },
};

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === "P2002"
  );
}
