import type { Actor } from "@/shared/types/actor";
import { ConflictError, ForbiddenError, NotFoundError } from "@/shared/lib/errors";
import { isOverdue } from "@/shared/lib/day";
import { dayFromIso } from "@/shared/lib/org-day";
import { orgClock, withOrgToday } from "@/shared/lib/org-day.server";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type { IssueQueryScope } from "@/features/issues/repositories/issue-filter.repository";
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  SavedViewRepository,
} from "@/features/saved-views/repositories/saved-view.repository";
import { parseStoredFilter } from "@/features/saved-views/validation/saved-view.schemas";
import { CustomFieldService } from "@/features/custom-fields/services/custom-field.service";
import {
  OrgWide,
  PeopleVisibility,
  type PeopleScope,
} from "@/features/authorization/services/people-visibility.service";
import { ManagementViewAudit } from "@/features/authorization/services/management-view-audit.service";
import { canWriteContent } from "@/features/authorization/permission";
import {
  PRIORITY_ORDER,
  capKeyedGroups,
  groupBatchSize,
  narrowToGroup,
  groupKeyOutsideFilter,
  orderKeyedGroups,
} from "@/features/issues/lib/issue-grouping";
import type {
  CreateSavedViewInput,
  UpdateSavedViewInput,
} from "@/features/saved-views/validation/saved-view.schemas";
import {
  COUNT_CAP,
  DEFAULT_SORT,
  type CrossProjectIssueDto,
  type FilterNamesDto,
  type IssueGroupedQueryResultDto,
  type IssueGroupPageDto,
  type IssueQueryResultDto,
  type SavedViewDto,
  type SavedViewGroupDto,
  type SavedViewListDto,
  type SavedViewPageDto,
  type SavedViewSortDto,
  SAVED_VIEW_PAGE_SIZE,
  UNASSIGNED_GROUP_KEY,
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
 * Whether a list reads every active project in the organization: `scope=all`
 * (BR-2b, ADR-0098) — what 03_projects BR-7 lets everyone read, and what
 * Delivery counts — or an org admin's own list (BR-2). That set is a join on
 * `projects`, not an id list (FILT-22).
 */
function readsEveryActiveProject(actor: Actor, filter: IssueFilter): boolean {
  return filter.scope === "all" || actor.orgRole === "ADMIN";
}

/**
 * The projects whose rows the caller may edit, or null for "all of them" (an
 * org admin). Reading a project is not writing to it (ADR-0098 §4): rows
 * outside this set are marked read-only, and the write paths refuse them.
 */
async function writableProjectIds(actor: Actor): Promise<Set<string> | null> {
  if (actor.orgRole === "ADMIN") return null;
  const roles = await SavedViewRepository.memberRoles(actor.organizationId, actor.userId);
  return new Set(roles.filter((r) => canWriteContent(r.role)).map((r) => r.projectId));
}

function markReadOnly(items: CrossProjectIssueDto[], writable: Set<string> | null): CrossProjectIssueDto[] {
  if (!writable) return items;
  return items.map((item) => (writable.has(item.projectId) ? item : { ...item, readOnly: true }));
}

/**
 * BR-2a: the projects a manager's person or team filter adds, and the person
 * whose work that opens (for the audit trail; null for a team). Nothing for an
 * admin, whose scope is already every project, or for any other filter.
 * `people` is the viewer's scope over people, passed in so a caller resolving
 * many filters walks the hierarchy once.
 */
async function managerReach(
  actor: Actor,
  filter: IssueFilter,
  people: () => Promise<PeopleScope>,
  /** False when the base is every active project, which the reach can't add to: only the subject is wanted. */
  wantProjects = true,
): Promise<{ projectIds: string[]; subjectUserId: string | null }> {
  const none = { projectIds: [], subjectUserId: null };
  if (actor.orgRole === "ADMIN") return none;
  if (filter.assigneeId) {
    if (filter.assigneeId === actor.userId) return none;
    if (!(await PeopleVisibility.canViewUserWork(actor, filter.assigneeId, OrgWide.WORK, await people()))) return none;
    const rows = wantProjects
      ? await SavedViewRepository.projectIdsWorkedIn(actor.organizationId, { userId: filter.assigneeId })
      : [];
    return { projectIds: rows.map((r) => r.id), subjectUserId: filter.assigneeId };
  }
  if (filter.teamId) {
    if (!wantProjects) return none;
    const scope = await people();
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

export interface ListScope {
  /** What the list reads, after `projectIds` narrows it: the where's project scope. */
  projects: IssueQueryScope;
  /** How many projects that is — "· N projects", and 0 means nothing to read. */
  projectsInScope: number;
  /** The person a manager's filter opens (BR-2a), for the audit trail; else null. */
  subjectUserId: string | null;
}

/** Whether two scopes read the same projects. */
export function sameScope(a: ListScope, b: ListScope): boolean {
  if ("activeProjectsOf" in a.projects || "activeProjectsOf" in b.projects) {
    return (
      "activeProjectsOf" in a.projects &&
      "activeProjectsOf" in b.projects &&
      a.projects.activeProjectsOf === b.projects.activeProjectsOf
    );
  }
  const theirs = new Set(b.projects.projectIds);
  return a.projects.projectIds.length === theirs.size && a.projects.projectIds.every((p) => theirs.has(p));
}

/**
 * The list's scope for any number of filters in one request (BR-2, BR-2a,
 * BR-2b). The viewer's projects, the active-project count, the viewer's scope
 * over people and each person's or team's reach are each read at most once,
 * however many filters ask.
 */
function listScoper(actor: Actor): (filter: IssueFilter) => Promise<ListScope> {
  let own: Promise<string[]> | null = null;
  let activeCount: Promise<number> | null = null;
  let people: Promise<PeopleScope> | null = null;
  const reaches = new Map<string, ReturnType<typeof managerReach>>();
  const peopleScope = () => (people ??= PeopleVisibility.scope(actor, OrgWide.WORK));
  const reachOf = (filter: IssueFilter, wantProjects: boolean) => {
    // Only these terms decide the reach (managerReach), so a dashboard's bars
    // for one person share one read.
    const key = `${wantProjects}|${filter.assigneeId ?? ""}|${filter.teamId ?? ""}`;
    let reach = reaches.get(key);
    if (!reach) {
      reach = managerReach(actor, filter, peopleScope, wantProjects);
      reaches.set(key, reach);
    }
    return reach;
  };
  return async (filter) => {
    if (readsEveryActiveProject(actor, filter)) {
      // Every project a manager's reach adds is an active project in the
      // org (projectIdsWorkedIn), so it can't widen this set; only the
      // subject is read, for the audit trail.
      const { subjectUserId } = await reachOf(filter, false);
      if (filter.projectIds?.length) {
        const ids = (await SavedViewRepository.activeProjectIdsAmong(actor.organizationId, filter.projectIds)).map((p) => p.id);
        return { projects: { projectIds: ids }, projectsInScope: ids.length, subjectUserId };
      }
      return {
        projects: { activeProjectsOf: actor.organizationId },
        projectsInScope: await (activeCount ??= SavedViewRepository.countActiveProjects(actor.organizationId)),
        subjectUserId,
      };
    }
    const [base, reach] = await Promise.all([(own ??= viewerProjectIds(actor)), reachOf(filter, true)]);
    const ids = narrow(union(base, reach.projectIds), filter);
    return { projects: { projectIds: ids }, projectsInScope: ids.length, subjectUserId: reach.subjectUserId };
  };
}

function resolveProjectScope(actor: Actor, filter: IssueFilter): Promise<ListScope> {
  return listScoper(actor)(filter);
}

/**
 * The "· 5 projects" beside the count (ADR-0069 §7), read only while the list
 * is countable. Past COUNT_CAP the per-project groupBy would read every match
 * for one chip, so it is skipped and `null` says "more than the cap matched":
 * the count line reads "up to N projects" (PERF-28). No match, or one project
 * in scope, needs no read at all.
 */
function matchedProjects(
  counted: number,
  projectsInScope: number,
  count: () => Promise<number>,
): Promise<number | null> {
  if (counted === 0) return Promise.resolve(0);
  if (projectsInScope === 1) return Promise.resolve(1);
  return counted > COUNT_CAP ? Promise.resolve(null) : count();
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
    group: row.group === "ASSIGNEE" ? "assignee" : row.group === "PRIORITY" ? "priority" : null,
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
    const { projects, projectsInScope, subjectUserId } = await resolveProjectScope(actor, filter);
    // A manager opening a report's work is a management read (ADR-0096 §4).
    if (subjectUserId) await ManagementViewAudit.record(actor, subjectUserId, "ISSUES");
    const take = Math.min(Math.max(page.take ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);

    // No accessible projects is a legitimate empty result, and skipping the
    // query keeps `projectId IN ()` out of the database entirely.
    if (projectsInScope === 0) {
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
    const counting = SavedViewRepository.countIssues(projects, filter, COUNT_CAP, predicates);
    const [rows, counted, projectsMatched, writable] = await Promise.all([
      SavedViewRepository.listIssues(projects, filter, sort, {
        cursor: page.cursor,
        take,
      }, predicates),
      counting,
      counting.then((c) =>
        matchedProjects(c, projectsInScope, () => SavedViewRepository.matchedProjectCount(projects, filter, predicates)),
      ),
      writableProjectIds(actor),
    ]);

    // The repository fetched take+1 purely to answer "is there more".
    const hasMore = rows.length > take;
    const today = dayFromIso(filter.today);
    const items = markReadOnly(
      (hasMore ? rows.slice(0, take) : rows).map((row) => toIssueDto(row, today)),
      writable,
    );
    // The count query took cap+1, so anything above the cap means "more than
    // this" and the exact figure is deliberately unknown.
    const totalCountCapped = counted > COUNT_CAP;
    return {
      items,
      nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null,
      projectsInScope,
      projectsMatched,
      totalCount: totalCountCapped ? COUNT_CAP : counted,
      totalCountCapped,
    };
  },

  /**
   * The list grouped by assignee or priority (ADR-0099, 04_issues BR-19):
   * the list's own scope, count and where, then one groupBy and one bounded
   * page per group, ordered and capped as the project Issues page does.
   *
   * The groupBy runs however many issues match (FILT-23), so every group's
   * total is exact — the number on a group is the list it opens. It returns
   * one row per person or priority, never the issues, and reads at most the
   * organization's issues (~50 ms at 500k, ADR-0099 §3 amendment). The count
   * line keeps the flat list's capped total (BR-9a), taken from the groups'
   * sum: they partition the list, so it is the flat count, capped the same way.
   *
   * `groupOffset` (FILT-14) skips the groups already shown: "Show more
   * groups" reads the next batch in the same order — `MAX_KEYED_GROUPS`, or
   * `SEARCH_GROUP_BATCH` while a search is on (FILT-30).
   */
  async queryGroups(
    actor: Actor,
    applied: IssueFilter,
    by: SavedViewGroupDto,
    sort: SavedViewSortDto = DEFAULT_SORT,
    page: { take?: number; groupOffset?: number } = {},
  ): Promise<IssueGroupedQueryResultDto> {
    // Due today and overdue on the organization's clock, as the flat list (ADR-0095).
    const filter = await withOrgToday(actor.organizationId, applied);
    const { projects, projectsInScope, subjectUserId } = await resolveProjectScope(actor, filter);
    if (subjectUserId) await ManagementViewAudit.record(actor, subjectUserId, "ISSUES");
    const take = Math.min(Math.max(page.take ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
    const empty: IssueGroupedQueryResultDto = {
      by,
      groups: [],
      more: 0,
      totalCount: 0,
      totalCountCapped: false,
      projectsInScope,
      projectsMatched: 0,
    };
    if (projectsInScope === 0) return empty;

    const predicates = await CustomFieldService.resolvePredicates(actor, filter.customFields);
    const [keyed, writable] = await Promise.all([
      by === "assignee"
        ? SavedViewRepository.countByAssignee(projects, filter, predicates).then((rows) =>
            rows.map((r) => ({ key: r.assigneeId, total: r._count._all })),
          )
        : SavedViewRepository.countByPriority(projects, filter, predicates).then((rows) =>
            rows.map((r) => ({ key: r.priority as string, total: r._count._all })),
          ),
      writableProjectIds(actor),
    ]);
    const counted = keyed.reduce((sum, g) => sum + g.total, 0);
    const { read, more } = capKeyedGroups(orderKeyedGroups(by, keyed), page.groupOffset, groupBatchSize(filter));
    const today = dayFromIso(filter.today);
    // The project count waits for the groups' sum (the capped count) and then
    // runs beside the group pages, so it adds no step of its own (PERF-28).
    const [projectsMatched, groups] = await Promise.all([
      matchedProjects(counted, projectsInScope, () => SavedViewRepository.matchedProjectCount(projects, filter, predicates)),
      Promise.all(
        read.map(async ({ key, total }) => {
          const rows = await SavedViewRepository.listIssues(projects, narrowToGroup(by, filter, key), sort, { take }, predicates);
          const hasMore = rows.length > take;
          const items = markReadOnly((hasMore ? rows.slice(0, take) : rows).map((row) => toIssueDto(row, today)), writable);
          return { key, total, items, nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null };
        }),
      ),
    ]);
    return {
      ...empty,
      totalCount: Math.min(counted, COUNT_CAP),
      totalCountCapped: counted > COUNT_CAP,
      projectsMatched,
      groups,
      more,
    };
  },

  /**
   * A further page of one group (ADR-0099). Read over the scope of the
   * UNNARROWED filter, so a manager's person group pages through exactly the
   * rows its count covered — narrowing first would add that person's projects
   * (BR-2a) and page past the total.
   */
  async queryGroupPage(
    actor: Actor,
    applied: IssueFilter,
    by: SavedViewGroupDto,
    key: string,
    sort: SavedViewSortDto = DEFAULT_SORT,
    page: { cursor?: string; take?: number } = {},
  ): Promise<IssueGroupPageDto> {
    // A key that names no group of this kind is an empty group, like any lens.
    if (by === "priority" && !(PRIORITY_ORDER as readonly string[]).includes(key)) return { items: [], nextCursor: null };
    const groupKey = by === "assignee" && key === UNASSIGNED_GROUP_KEY ? null : key;
    // So is a key the filter's own term excludes: narrowing would REPLACE that
    // term and read someone else's rows over a scope computed for the person
    // the filter names (BR-2a). Answered before anything is read.
    if (groupKeyOutsideFilter(by, applied, groupKey)) return { items: [], nextCursor: null };
    const filter = await withOrgToday(actor.organizationId, applied);
    const { projects, projectsInScope, subjectUserId } = await resolveProjectScope(actor, filter);
    // A manager paging a report's work is a management read, like the first page (ADR-0096 §4).
    if (subjectUserId) await ManagementViewAudit.record(actor, subjectUserId, "ISSUES");
    const take = Math.min(Math.max(page.take ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
    if (projectsInScope === 0) return { items: [], nextCursor: null };
    const predicates = await CustomFieldService.resolvePredicates(actor, filter.customFields);
    const [rows, writable] = await Promise.all([
      SavedViewRepository.listIssues(projects, narrowToGroup(by, filter, groupKey), sort, { cursor: page.cursor, take }, predicates),
      writableProjectIds(actor),
    ]);
    const hasMore = rows.length > take;
    const today = dayFromIso(filter.today);
    const items = markReadOnly((hasMore ? rows.slice(0, take) : rows).map((row) => toIssueDto(row, today)), writable);
    return { items, nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null };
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
    // Each scope read once for the lot (BR-2, BR-2b), manager reach included
    // (BR-2a), so a view's count matches the rows it opens.
    const scopeOf = listScoper(actor);
    const clock = await orgClock(actor.organizationId);
    return Promise.all(
      filters.map(async (stored) => {
        const filter: IssueFilter = { ...stored, today: clock.todayIso, timeZone: clock.timeZone };
        const { projects, projectsInScope } = await scopeOf(filter);
        if (projectsInScope === 0) return { count: 0, capped: false };
        const predicates = await CustomFieldService.resolvePredicates(actor, filter.customFields);
        const counted = await SavedViewRepository.countIssues(
          projects,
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
   * The list's scope, for a surface that counts what a list link opens
   * (25_dashboards BR-3, DSH-24): call once per request, then once per
   * filter. The same reach as the list, from the same code, so a number and
   * its list can't disagree; the caller records `subjectUserId` as the list
   * does (ADR-0096 §4).
   */
  listScopes(actor: Actor): (filter: IssueFilter) => Promise<ListScope> {
    return listScoper(actor);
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
      userIds: collect((f) => [f.assigneeId, f.reporterId, f.mentionedUserId]),
    };
    const empty: FilterNamesDto = { sprints: {}, teams: {}, issues: {}, labels: {}, components: {}, people: {} };
    if (Object.values(ids).every((list) => list.length === 0)) return empty;
    // A filter reading every active project names what it reads (BR-2b).
    const scope: IssueQueryScope = readsEveryActiveProject(actor, filters.some((f) => f.scope === "all") ? { scope: "all" } : {})
      ? { activeProjectsOf: actor.organizationId }
      : { projectIds: await viewerProjectIds(actor) };
    const rows = await SavedViewRepository.filterNames(actor.organizationId, scope, ids);
    const byId = (list: { id: string; name: string }[]) =>
      Object.fromEntries(list.map((r) => [r.id, r.name]));
    return {
      sprints: byId(rows.sprints),
      teams: byId(rows.teams),
      issues: Object.fromEntries(rows.issues.map((i) => [i.id, `${i.key} ${i.title}`])),
      labels: byId(rows.labels),
      components: byId(rows.components),
      people: byId(rows.people),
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

  // Every view the caller may open: for dashboards' view picker and card data
  // (FILT-32). The workspace reads `page`.
  // These views, as far as the caller may open them (BR-4, FILT-32): an id
  // that is gone or someone else's private view is simply not returned.
  async visibleByIds(actor: Actor, ids: string[]): Promise<SavedViewDto[]> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return [];
    const rows = await SavedViewRepository.findVisibleByIds(actor.organizationId, actor.userId, unique);
    return rows.map((row) => toViewDto(row, actor));
  },

  // A page of them by name, searched by name, with how many match (BR-16a).
  async page(
    actor: Actor,
    query: { q?: string; take?: number; owner?: "mine" | "shared" } = {},
  ): Promise<SavedViewPageDto> {
    const take = query.take ?? SAVED_VIEW_PAGE_SIZE;
    const { rows, total } = await SavedViewRepository.viewPage(actor.organizationId, actor.userId, {
      q: query.q || undefined,
      owner: query.owner,
      take: take + 1,
    });
    return { views: rows.slice(0, take).map((row) => toViewDto(row, actor)), hasMore: rows.length > take, total };
  },

  // GET /saved-views: a page and the names its filters need, so a view
  // opened from the View all dialog names its chips (BR-14c, BR-16a). The
  // asked-for `ids` follow the page, so a picker names its chosen view
  // (FILT-32); `hasMore` and `total` don't count them.
  async listPage(
    actor: Actor,
    query: { q?: string; take?: number; ids?: string[] } = {},
  ): Promise<SavedViewListDto> {
    const [page, chosen] = await Promise.all([
      this.page(actor, { q: query.q, take: query.take }),
      this.visibleByIds(actor, query.ids ?? []),
    ]);
    const shown = new Set(page.views.map((v) => v.id));
    const views = [...page.views, ...chosen.filter((v) => !shown.has(v.id))];
    return { ...page, views, names: await this.filterNames(actor, views.map((v) => v.filter)) };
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
        group: input.group ?? null,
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
