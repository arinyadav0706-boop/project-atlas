import type { Prisma, SavedViewGroup } from "@prisma/client";
import { prisma } from "@/shared/lib/db";
import { insensitiveContains } from "@/shared/lib/insensitive-equals";
import {
  issueFilterWhere,
  issueOrderBy,
  projectScopeWhere,
  type IssueQueryScope,
} from "@/features/issues/repositories/issue-filter.repository";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  type SavedViewGroupDto,
  type SavedViewSortDto,
} from "@/features/saved-views/types/saved-view.types";
import type { ResolvedPredicate } from "@/features/custom-fields/lib/field-predicate";

// Saved views + the cross-project issue query (ADR-0040). Prisma lives only in
// `*.repository.ts` (Feature Architecture §4).

// Re-exported so existing importers keep working; defined in the types
// module (client components need them too).
export { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE };

// The column spells the DTO's words in capitals (ADR-0099).
function toGroupColumn(group: SavedViewGroupDto | null): SavedViewGroup | null {
  return group === null ? null : group === "assignee" ? "ASSIGNEE" : "PRIORITY";
}

const ownerSelect = { select: { id: true, name: true, avatarUrl: true } } as const;

const viewSelect = {
  id: true,
  name: true,
  filter: true,
  sort: true,
  group: true,
  visibility: true,
  ownerId: true,
  owner: ownerSelect,
} as const;

// The row shape the cross-project list returns. `project` is the addition over
// a scoped list — without it a reader cannot tell which VWP-12 they are seeing.
const crossProjectSelect = {
  id: true,
  key: true,
  title: true,
  type: true,
  status: true,
  priority: true,
  storyPoints: true,
  dueDate: true,
  updatedAt: true,
  createdAt: true,
  version: true,
  projectId: true,
  project: { select: { key: true, name: true } },
  workflowStatus: {
    select: { id: true, name: true, category: true, color: true, position: true, isDefault: true },
  },
  assignee: { select: { id: true, name: true, avatarUrl: true } },
  // A subtask's parent key (ADR-0045 §6). This list mixes subtasks with
  // standalone issues, and without it a subtask row reads as an orphan
  // sentence — the same reason the board card carries it.
  parentId: true,
  parent: { select: { key: true } },
  // Open blockers, for the Blocked badge (ADR-0046 §7).
  _count: {
    select: {
      linksIn: {
        where: { type: "BLOCKS", source: { deletedAt: null, status: { not: "DONE" } } },
      },
    },
  },
} as const;

// What a caller may open (BR-4): their own, and every shared view. `mine` is
// their own, `shared` everyone else's shared ones, as the panel splits them.
function visibleViewsWhere(
  organizationId: string,
  userId: string,
  page: { q?: string; owner?: "mine" | "shared" },
): Prisma.SavedViewWhereInput {
  const whose: Prisma.SavedViewWhereInput =
    page.owner === "mine"
      ? { ownerId: userId }
      : page.owner === "shared"
        ? { ownerId: { not: userId }, visibility: "SHARED" }
        : { OR: [{ ownerId: userId }, { visibility: "SHARED" }] };
  return {
    organizationId,
    deletedAt: null,
    ...whose,
    ...(page.q ? { name: insensitiveContains(page.q) } : {}),
  };
}

export const SavedViewRepository = {
  /** Active projects the caller belongs to, in their org (BR-2). */
  memberProjectIds(organizationId: string, userId: string) {
    return prisma.projectMember.findMany({
      where: {
        userId,
        deletedAt: null,
        project: { organizationId, status: "ACTIVE", deletedAt: null },
      },
      select: { projectId: true },
    });
  },

  /**
   * Active projects one person — or the direct members of one team — works
   * in: a project membership, or live work assigned to them there (BR-2a).
   * Assigned work counts on its own because Workload counts it on its own: an
   * issue still assigned to someone who has left the project is still theirs.
   */
  projectIdsWorkedIn(organizationId: string, who: { userId: string } | { teamId: string }) {
    // A team is its active members, as the rows' own teamId term reads it.
    const person =
      "userId" in who
        ? { id: who.userId }
        : { isActive: true, deletedAt: null, teamMemberships: { some: { teamId: who.teamId } } };
    return prisma.project.findMany({
      where: {
        organizationId,
        status: "ACTIVE",
        deletedAt: null,
        OR: [
          { members: { some: { deletedAt: null, user: person } } },
          { issues: { some: { deletedAt: null, assignee: person } } },
        ],
      },
      select: { id: true },
    });
  },

  /**
   * The caller's project roles, for which rows they may edit (ADR-0098 §4).
   * Active projects only: the list never reads another kind.
   */
  memberRoles(organizationId: string, userId: string) {
    return prisma.projectMember.findMany({
      where: {
        userId,
        deletedAt: null,
        project: { organizationId, status: "ACTIVE", deletedAt: null },
      },
      select: { projectId: true, role: true },
    });
  },

  /**
   * Every active project in the org — the org-admin path (BR-2), and anyone's
   * under `scope=all` (BR-2b, ADR-0098): the set Delivery counts.
   */
  allProjectIds(organizationId: string) {
    return prisma.project.findMany({
      where: { organizationId, status: "ACTIVE", deletedAt: null },
      select: { id: true },
    });
  },

  /** How many projects that is: the list's "· N projects" under that scope (FILT-22). */
  countActiveProjects(organizationId: string) {
    return prisma.project.count({ where: { organizationId, status: "ACTIVE", deletedAt: null } });
  },

  /** The requested projects that are active in the org: `projectIds` narrowing every active project. */
  activeProjectIdsAmong(organizationId: string, ids: string[]) {
    return prisma.project.findMany({
      where: { id: { in: ids }, organizationId, status: "ACTIVE", deletedAt: null },
      select: { id: true },
    });
  },

  /**
   * One page of issues across the given projects.
   *
   * Takes `take + 1` and lets the service decide whether there is a next page,
   * so "is there more" costs no extra query.
   */
  listIssues(
    scope: IssueQueryScope,
    filter: IssueFilter,
    sort: SavedViewSortDto,
    page: { cursor?: string; take: number },
    customFields: ResolvedPredicate[] = [],
  ) {
    return prisma.issue.findMany({
      where: issueFilterWhere(scope, filter, customFields),
      select: crossProjectSelect,
      orderBy: issueOrderBy(sort),
      take: page.take + 1,
      ...(page.cursor ? { cursor: { id: page.cursor }, skip: 1 } : {}),
    });
  },

  /**
   * How many issues match — the denominator, bounded by `cap`.
   *
   * Reuses `issueFilterWhere` with the SAME arguments `listIssues` passes, and
   * that is the entire point: a count built from a second, hand-written where
   * clause is a count that disagrees with its own list the first time a filter
   * grows a case. One builder, two queries.
   *
   * `take` on a Prisma `count` is not decoration — it compiles to
   * `SELECT COUNT(*) FROM (SELECT id FROM issues WHERE … LIMIT $1) AS sub`,
   * verified against Postgres 16 with query logging on. So the database stops
   * at the cap instead of counting five million rows, and no row is
   * transferred. Fetching ids and measuring the array would have been the
   * other way to bound it, and it moves 10,000 cuids over the wire to learn
   * one integer.
   */
  countIssues(
    scope: IssueQueryScope,
    filter: IssueFilter,
    cap: number,
    customFields: ResolvedPredicate[] = [],
  ) {
    return prisma.issue.count({
      where: issueFilterWhere(scope, filter, customFields),
      // cap + 1 so the service can tell "exactly at the cap" from "more than
      // the cap" — the difference between "10,000" and "10,000+".
      take: cap + 1,
    });
  },

  /**
   * Totals per assignee (`null` is Unassigned) or per priority under the same
   * where as the list (ADR-0099). The service only asks once it has counted
   * at most `COUNT_CAP` matches, so the aggregate is bounded.
   */
  countByAssignee(scope: IssueQueryScope, filter: IssueFilter, customFields: ResolvedPredicate[] = []) {
    return prisma.issue.groupBy({
      by: ["assigneeId"],
      where: issueFilterWhere(scope, filter, customFields),
      _count: { _all: true },
    });
  },

  countByPriority(scope: IssueQueryScope, filter: IssueFilter, customFields: ResolvedPredicate[] = []) {
    return prisma.issue.groupBy({
      by: ["priority"],
      where: issueFilterWhere(scope, filter, customFields),
      _count: { _all: true },
    });
  },

  // ── Views ────────────────────────────────────────────────────────────────

  /** The caller's own views plus everything shared in their org (BR-4). */
  /**
   * How many projects hold at least one match — the "· 5 projects" beside the
   * count (ADR-0069 §7). One grouped read over the same where as the list;
   * the group count is bounded by the projects in scope, not by the issues.
   */
  async matchedProjectCount(
    scope: IssueQueryScope,
    filter: IssueFilter,
    customFields: ResolvedPredicate[] = [],
  ): Promise<number> {
    const groups = await prisma.issue.groupBy({
      by: ["projectId"],
      where: issueFilterWhere(scope, filter, customFields),
    });
    return groups.length;
  },

  /**
   * People the Assignee picker may offer (22_saved_views BR-18): active
   * members of the given projects plus `alsoUserIds` (the people a manager
   * manages), or, for an org admin, everyone active in the org. Bounded by
   * the organisation's size.
   */
  assigneeOptions(organizationId: string, projectIds: string[] | "ALL", alsoUserIds: string[] = []) {
    const inProjects = { projectMemberships: { some: { projectId: { in: projectIds === "ALL" ? [] : projectIds }, deletedAt: null } } };
    return prisma.user.findMany({
      where: {
        organizationId,
        isActive: true,
        deletedAt: null,
        ...(projectIds === "ALL"
          ? {}
          : alsoUserIds.length
            ? { OR: [inProjects, { id: { in: alsoUserIds } }] }
            : inProjects),
      },
      select: { id: true, name: true, avatarUrl: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
  },

  // Names for the ids a filter carries, for its chips (audit I-19). Only
  // what the caller may see: sprints, issues and components in their
  // projects, teams, labels and people in their organization.
  async filterNames(
    organizationId: string,
    scope: IssueQueryScope,
    ids: {
      sprintIds: string[];
      teamIds: string[];
      issueIds: string[];
      labelIds: string[];
      componentIds: string[];
      userIds: string[];
    },
  ) {
    const none = Promise.resolve([]);
    const [sprints, teams, issues, labels, components, people] = await Promise.all([
      ids.sprintIds.length
        ? prisma.sprint.findMany({
            where: { id: { in: ids.sprintIds }, ...projectScopeWhere(scope) },
            select: { id: true, name: true },
          })
        : none,
      ids.teamIds.length
        ? prisma.team.findMany({
            where: { id: { in: ids.teamIds }, organizationId },
            select: { id: true, name: true },
          })
        : none,
      ids.issueIds.length
        ? prisma.issue.findMany({
            where: { id: { in: ids.issueIds }, ...projectScopeWhere(scope) },
            select: { id: true, key: true, title: true },
          })
        : none,
      ids.labelIds.length
        ? prisma.label.findMany({
            where: { id: { in: ids.labelIds }, organizationId },
            select: { id: true, name: true },
          })
        : none,
      ids.componentIds.length
        ? prisma.component.findMany({
            where: { id: { in: ids.componentIds }, ...projectScopeWhere(scope) },
            select: { id: true, name: true },
          })
        : none,
      // Who the directory lists (ADR-0101 §1): active members of this organization.
      ids.userIds.length
        ? prisma.user.findMany({
            where: { id: { in: ids.userIds }, organizationId, isActive: true, deletedAt: null },
            select: { id: true, name: true },
          })
        : none,
    ]);
    return { sprints, teams, issues, labels, components, people };
  },

  // These views, as far as the caller may open them (BR-4): a picker's
  // chosen view, and the views a dashboard's cards name (FILT-32).
  findVisibleByIds(organizationId: string, userId: string, ids: string[]) {
    return prisma.savedView.findMany({
      where: { ...visibleViewsWhere(organizationId, userId, {}), id: { in: ids } },
      select: viewSelect,
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
  },

  // A page of them by name, and how many match (BR-16a, FILT-29); the caller
  // asks for one more than it shows to learn whether there are more.
  async viewPage(
    organizationId: string,
    userId: string,
    page: { q?: string; owner?: "mine" | "shared"; take: number },
  ) {
    const where = visibleViewsWhere(organizationId, userId, page);
    const [rows, total] = await Promise.all([
      prisma.savedView.findMany({ where, select: viewSelect, orderBy: [{ name: "asc" }, { id: "asc" }], take: page.take }),
      prisma.savedView.count({ where }),
    ]);
    return { rows, total };
  },

  findById(id: string, organizationId: string) {
    return prisma.savedView.findFirst({
      where: { id, organizationId, deletedAt: null },
      select: viewSelect,
    });
  },

  create(data: {
    organizationId: string;
    ownerId: string;
    name: string;
    filter: IssueFilter;
    sort: SavedViewSortDto;
    group: SavedViewGroupDto | null;
    visibility: "PRIVATE" | "SHARED";
    actorId: string;
  }) {
    return prisma.savedView.create({
      data: {
        organizationId: data.organizationId,
        ownerId: data.ownerId,
        name: data.name,
        filter: data.filter as Prisma.InputJsonValue,
        sort: data.sort,
        group: toGroupColumn(data.group),
        visibility: data.visibility,
        createdBy: data.actorId,
        updatedBy: data.actorId,
      },
      select: viewSelect,
    });
  },

  update(
    id: string,
    data: {
      name?: string;
      filter?: IssueFilter;
      sort?: SavedViewSortDto;
      group?: SavedViewGroupDto | null;
      visibility?: "PRIVATE" | "SHARED";
      actorId: string;
    },
  ) {
    return prisma.savedView.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.filter !== undefined
          ? { filter: data.filter as Prisma.InputJsonValue }
          : {}),
        ...(data.sort !== undefined ? { sort: data.sort } : {}),
        ...(data.group !== undefined ? { group: toGroupColumn(data.group) } : {}),
        ...(data.visibility !== undefined ? { visibility: data.visibility } : {}),
        updatedBy: data.actorId,
      },
      select: viewSelect,
    });
  },

  /** Soft delete, like everything else (BR-11) — no hard deletes from app code. */
  softDelete(id: string, actorId: string) {
    return prisma.savedView.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: actorId },
      select: { id: true },
    });
  },
};
