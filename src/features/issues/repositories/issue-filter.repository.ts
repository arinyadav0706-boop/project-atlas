import type { Prisma } from "@prisma/client";
import { insensitiveContains } from "@/shared/lib/insensitive-equals";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type { ResolvedPredicate } from "@/features/custom-fields/lib/field-predicate";
import type { ProjectIssueSortDto } from "@/features/issues/types/issue-sort.types";
import { addDays, startOfDay, startOfWeek } from "@/shared/lib/day";
import { dayFromIso, zonedDayEnd, zonedDayStart } from "@/shared/lib/org-day";
import { customFieldWhere } from "@/features/custom-fields/repositories/field-predicate.repository";

// The single translation from `IssueFilter` to a Prisma `where` (ADR-0008).
//
// Named `.repository.ts` because it deals in Prisma types, which the
// architecture confines to that suffix (Feature Architecture §4) — it holds no
// queries of its own. Board and Backlog both call it, so adding a filter is
// one change here plus one control in the shared filter bar, and the two
// surfaces cannot disagree about what a filter means.

/**
 * The projects this query may read.
 *
 * Resolved by the SERVICE from the viewer's membership and then intersected
 * with any `filter.projectIds` (ADR-0040 §1). It is passed in rather than read
 * off the filter on purpose: a saved view is shared between people, and the
 * rows it returns must depend on who is looking, not on what was saved.
 * `filter.projectIds` is deliberately ignored here.
 */
export type IssueQueryScope =
  | { projectIds: string[] }
  /**
   * Every ACTIVE project of one organization — `scope=all` and an org admin's
   * list (22_saved_views BR-2, BR-2b). A join on `projects` rather than an id
   * list, so the query doesn't grow with the organization (FILT-22): the
   * same set `DeliveryRepository` counts over.
   */
  | { activeProjectsOf: string };

/** The scope as a `where` term, for any model with a `projectId` and a `project`. */
export function projectScopeWhere(scope: IssueQueryScope) {
  return "activeProjectsOf" in scope
    ? { project: { organizationId: scope.activeProjectsOf, status: "ACTIVE" as const, deletedAt: null } }
    : { projectId: { in: scope.projectIds } };
}

export function issueFilterWhere(
  scope: IssueQueryScope,
  filter: IssueFilter,
  /**
   * Custom-field predicates WITH their types already resolved by the service
   * (ADR-0043 §2). Like `scope`, this is passed in rather than read off the
   * filter: `filter.customFields` is untrusted and carries no type.
   */
  resolvedCustomFields: ResolvedPredicate[] = [],
): Prisma.IssueWhereInput {
  const clauses = [
    // Each predicate is its OWN clause. Merging them would ask for one value
    // row satisfying every condition, which across two fields is never true.
    ...customFieldWhere(resolvedCustomFields),
    // Clauses of their own as well: each can hold an OR, and an object has room
    // for one.
    ...dueWhere(filter),
    ...startWhere(filter),
    ...completedWhere(filter),
    ...searchWhere(filter.search),
    // Its own clause: it says `assigneeId`, which the assignee terms below
    // already spread, and one object has room for one.
    ...noTeamWhere(filter),
  ];
  return {
    ...(clauses.length ? { AND: clauses } : {}),
    // A single-project surface passes one id; `in` with one element plans the
    // same as equality, so Board and Backlog lose nothing by sharing this.
    ...projectScopeWhere(scope),
    deletedAt: null,
    // `status` beats `openOnly`: asking for "In Review" is a narrower question
    // than "not done", and applying both would be redundant at best.
    ...(filter.status
      ? { status: filter.status }
      : filter.openOnly
        ? { status: { not: "DONE" as const } }
        : {}),
    // Tri-state: absent means "don't care", which is why this tests against
    // undefined rather than truthiness.
    ...(filter.hasEstimate === undefined
      ? {}
      : filter.hasEstimate
        ? { estimateMinutes: { not: null } }
        : { estimateMinutes: null }),
    ...(filter.assigneeId
      ? { assigneeId: filter.assigneeId }
      : filter.unassigned
        ? { assigneeId: null }
        : {}),
    // Through the relation, so it ANDs with `assigneeId` rather than replacing
    // it. The caller's project scope is already in the where, so this only
    // narrows (BR-14a).
    ...(filter.reporterId ? { reporterId: filter.reporterId } : {}),
    // The Home "Mentioned" tab's own predicate: a live mention on a live comment.
    ...(filter.mentionedUserId
      ? {
          comments: {
            some: { deletedAt: null, mentions: { some: { userId: filter.mentionedUserId, deletedAt: null } } },
          },
        }
      : {}),
    // Active accounts only, as Workload counts a team (12_Metrics §2, ADR-0096
    // §3): a deactivated member's issues would otherwise inflate the list a
    // team's number opens.
    ...(filter.teamId
      ? { assignee: { isActive: true, deletedAt: null, teamMemberships: { some: { teamId: filter.teamId } } } }
      : {}),
    // An explicit `type` wins: asking for BUG already answers the subtask
    // question, and applying both would let `type=BUG&subtask=only` return
    // nothing for a reason no reader could see (a subtask's type IS SUBTASK).
    ...(filter.type
      ? { type: filter.type }
      : filter.subtask === "only"
        ? { type: "SUBTASK" as const }
        : filter.subtask === "exclude"
          ? { type: { not: "SUBTASK" as const } }
          : {}),
    // "Blocked" is a question asked of the link table, never a column on Issue
    // that could fall out of step with it (ADR-0046 §3). `some`/`none` over an
    // indexed FK — the sub-query only appears when the filter asks for it.
    ...(filter.blocked === undefined
      ? {}
      : filter.blocked
        ? {
            linksIn: {
              some: { type: "BLOCKS" as const, source: { deletedAt: null, status: { not: "DONE" as const } } },
            },
          }
        : {
            linksIn: {
              none: { type: "BLOCKS" as const, source: { deletedAt: null, status: { not: "DONE" as const } } },
            },
          }),
    ...(filter.priority ? { priority: filter.priority } : {}),
    ...(filter.sprintId ? { sprintId: filter.sprintId } : {}),
    ...(filter.epicId ? { epicId: filter.epicId } : filter.noEpic ? { epicId: null } : {}),
    ...(filter.parentId ? { parentId: filter.parentId } : {}),
    ...(filter.componentIds?.length
      ? { components: { some: { componentId: { in: filter.componentIds } } } }
      : {}),
    ...(filter.labelIds?.length
      ? { labels: { some: { labelId: { in: filter.labelIds } } } }
      : {}),
  };
}

/**
 * RP-22: exactly the issues Delivery's rollup counts under "No team" (its
 * `FROM` joins only an ACTIVE assignee to a LIVE team): assigned, and the
 * assignee is not an active account in a live team. A deactivated person's
 * issues land here for the same reason they drop out of `teamId`: no team's
 * number counts them, so the No team number must.
 */
function noTeamWhere(filter: IssueFilter): Prisma.IssueWhereInput[] {
  if (!filter.noTeam || filter.teamId) return [];
  return [
    {
      assigneeId: { not: null },
      NOT: {
        assignee: { isActive: true, deletedAt: null, teamMemberships: { some: { team: { deletedAt: null } } } },
      },
    },
  ];
}

/** 22_saved_views BR-13. The words are defined in 12_Metrics. */
function dueWhere(filter: IssueFilter): Prisma.IssueWhereInput[] {
  // The organization's today when the service resolved it (ADR-0095).
  const today = dayFromIso(filter.today);
  switch (filter.due) {
    case "NONE":
      return [{ dueDate: null }];
    case "TODAY":
      // Every status, like THIS_WEEK: "what's due today" includes what was
      // finished today; "open" is left to `openOnly` (12_Metrics §1).
      return [{ dueDate: { gte: today, lt: addDays(today, 1) } }];
    case "OVERDUE":
      return [{ dueDate: { lt: today }, status: { not: "DONE" } }];
    case "THIS_WEEK": {
      // Monday to Sunday only (12_Metrics, decided 2026-12-26). Earlier open
      // work is Overdue, its own question; "open" is left to `openOnly`.
      const monday = startOfWeek(today);
      return [{ dueDate: { gte: monday, lt: addDays(monday, 7) } }];
    }
  }
  if (!filter.dueFrom && !filter.dueTo) return [];
  return [
    {
      dueDate: {
        ...(filter.dueFrom ? { gte: startOfDay(filter.dueFrom) } : {}),
        // Up to the next midnight, so a due date saved with a time still counts.
        ...(filter.dueTo ? { lt: addDays(startOfDay(filter.dueTo), 1) } : {}),
      },
    },
  ];
}

/** 04_issues BR-20: exact start days, both included, as `dueFrom`/`dueTo`. */
function startWhere(filter: IssueFilter): Prisma.IssueWhereInput[] {
  if (!filter.startFrom && !filter.startTo) return [];
  return [
    {
      startDate: {
        ...(filter.startFrom ? { gte: startOfDay(filter.startFrom) } : {}),
        ...(filter.startTo ? { lt: addDays(startOfDay(filter.startTo), 1) } : {}),
      },
    },
  ];
}

/**
 * 04_issues BR-18: resolved on these days, on the organization's clock
 * (ADR-0095): from the instant the first org day began to the instant the day
 * after the last began. The same arithmetic as Home's Completed count, which
 * is what lets its card link here and agree.
 */
export function completedWhere(
  filter: Pick<IssueFilter, "completedFrom" | "completedTo" | "timeZone">,
): Prisma.IssueWhereInput[] {
  if (!filter.completedFrom && !filter.completedTo) return [];
  return [
    {
      resolvedAt: {
        // A bound alone still means "resolved", never "or not resolved".
        not: null,
        ...(filter.completedFrom ? { gte: zonedDayStart(filter.completedFrom, filter.timeZone) } : {}),
        ...(filter.completedTo ? { lt: zonedDayEnd(filter.completedTo, filter.timeZone) } : {}),
      },
    },
  ];
}

/**
 * 22_saved_views BR-15.
 *
 * The key is only searched when the text looks like one. Matching it always
 * would make "log" return every issue of a project whose key is LOG.
 *
 * Substring rather than full-text: this filters a list the reader is already
 * looking at. Global discovery is the ⌘K palette's job (ADR-0021), which uses
 * the FTS indexes.
 */
export function searchWhere(search: string | undefined): Prisma.IssueWhereInput[] {
  if (!search) return [];
  const inTitle: Prisma.IssueWhereInput = { title: insensitiveContains(search) };
  const text = search.trim().toUpperCase();
  if (/^\d+$/.test(text)) return [{ OR: [inTitle, { key: { endsWith: `-${text}` } }] }];
  if (/^[A-Z][A-Z0-9]*-\d+$/.test(text)) {
    return [{ OR: [inTitle, { key: { startsWith: text } }] }];
  }
  return [inTitle];
}

/**
 * Sort, as an `orderBy` with a total tiebreaker.
 *
 * Every option ends with `id` so the ordering is total and the keyset cursor is
 * deterministic. Without it, two issues sharing an `updatedAt` can swap places
 * between pages and the reader sees one twice while another never appears.
 *
 * Nulls are placed last on the date sorts: an issue with no due date is not
 * "due first", which is what ascending nulls would imply.
 */
export function issueOrderBy(sort: ProjectIssueSortDto): Prisma.IssueOrderByWithRelationInput[] {
  switch (sort) {
    // The team's own order (BR-7). `status` first keeps one status's issues
    // together when no status is filtered; `createdAt` breaks ties between
    // issues that were never ranked.
    case "RANK":
      return [{ status: "asc" }, { rank: "asc" }, { createdAt: "desc" }, { id: "asc" }];
    case "UPDATED_ASC":
      return [{ updatedAt: "asc" }, { id: "asc" }];
    case "CREATED_DESC":
      return [{ createdAt: "desc" }, { id: "asc" }];
    case "CREATED_ASC":
      return [{ createdAt: "asc" }, { id: "asc" }];
    case "DUE_DATE_ASC":
      return [{ dueDate: { sort: "asc", nulls: "last" } }, { id: "asc" }];
    case "DUE_DATE_DESC":
      return [{ dueDate: { sort: "desc", nulls: "last" } }, { id: "asc" }];
    // Open issues have no resolution yet; they follow the finished ones rather
    // than lead, which is what descending nulls would do (BR-17).
    case "RESOLVED_DESC":
      return [{ resolvedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }];
    // `priority` is a Postgres enum declared LOWEST→HIGHEST, so "desc" is
    // most-urgent-first. Named by what the reader wants, not by the sort word.
    case "PRIORITY_DESC":
      return [{ priority: "desc" }, { id: "asc" }];
    case "PRIORITY_ASC":
      return [{ priority: "asc" }, { id: "asc" }];
    case "KEY_ASC":
      return [{ key: "asc" }, { id: "asc" }];
    case "KEY_DESC":
      return [{ key: "desc" }, { id: "asc" }];
    case "UPDATED_DESC":
    default:
      return [{ updatedAt: "desc" }, { id: "asc" }];
  }
}

/**
 * The same order walked backwards, nulls included: "nulls last" ascending
 * becomes "nulls first" descending, so the reversed list is exactly the list
 * read from the end. What the previous arrow and the position count use
 * (04_issues BR-14).
 */
export function reverseOrderBy(
  orderBy: Prisma.IssueOrderByWithRelationInput[],
): Prisma.IssueOrderByWithRelationInput[] {
  const flip = (dir: Prisma.SortOrder): Prisma.SortOrder => (dir === "asc" ? "desc" : "asc");
  return orderBy.map((entry) =>
    Object.fromEntries(
      Object.entries(entry).map(([field, value]) => {
        if (value === "asc" || value === "desc") return [field, flip(value)];
        const sortNulls = value as Prisma.SortOrderInput;
        return [
          field,
          { sort: flip(sortNulls.sort), nulls: sortNulls.nulls === "last" ? "first" : "last" },
        ];
      }),
    ) as Prisma.IssueOrderByWithRelationInput,
  );
}
