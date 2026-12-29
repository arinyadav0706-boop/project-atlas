import {
  BacklogRepository,
  DEFAULT_BACKLOG_PAGE_SIZE,
  MAX_BACKLOG_PAGE_SIZE,
} from "@/features/backlog/repositories/backlog.repository";
import { ProjectService } from "@/features/projects/services/project.service";
import { NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import { BACKLOG_EPIC_GROUPS_PAGE } from "@/features/backlog/types/backlog.types";
import type {
  BacklogDto,
  BacklogEpicGroupDto,
  BacklogGroupDto,
} from "@/features/backlog/types/backlog.types";
// One card mapper for every list surface — see issue-card.mapper.ts.
import { dayFromIso } from "@/shared/lib/org-day";
import { withOrgToday } from "@/shared/lib/org-day.server";
import { toIssueCardDto } from "@/features/issues/services/issue-card.mapper";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { isIssueFilterActive } from "@/features/issues/lib/issue-filter-query";
import { elevate, canWriteContent } from "@/features/authorization/permission";

// Business rules from docs/02_Modules/06_backlog.md. RBAC is enforced here,
// server-side. The reorder write lives in IssueService.reorder (scope=backlog,
// ADR-0013); this service owns the read-only backlog view.


const canWrite = canWriteContent;

// Groups that open with the page carry their first page; the rest read theirs
// when opened (BR-11), so the grouped read stays bounded like the board's.
export const BACKLOG_GROUPS_OPEN = 3;

export const BacklogService = {
  // BR-1/BR-5: any authenticated org member may VIEW a project's backlog
  // (projects are org-visible, 03_projects.md BR-7); drag rights are role-gated.
  // VIEWER (or a non-member) gets a read-only backlog.
  //
  // `group: "EPIC"` returns the epic groups instead of a flat page (BR-11,
  // ADR-0065). A group's later pages are the flat read narrowed by `epicId` or
  // `noEpic`, without `group`. `epicCursor` reads the next page of epic groups
  // (PERF-31).
  async getBacklog(
    actor: Actor,
    projectId: string,
    applied: IssueFilter = {},
    page: { cursor?: string; take?: number } = {},
    view: { group?: BacklogGroupDto; epicCursor?: string } = {},
  ): Promise<BacklogDto> {
    // Existence + tenant scope (F-1): a project outside the caller's org is
    // treated as absent — never reveal existence across organizations.
    const context = await ProjectService.getContext(projectId);
    if (!context || context.organizationId !== actor.organizationId) {
      throw new NotFoundError("Project not found.");
    }
    const role = elevate(actor, await ProjectService.getMemberRole(projectId, actor.userId));

    const pageSize = Math.min(
      page.take ?? DEFAULT_BACKLOG_PAGE_SIZE,
      MAX_BACKLOG_PAGE_SIZE,
    );
    // "Overdue" and "this week" on the organization's clock (ADR-0095).
    const filter = await withOrgToday(actor.organizationId, applied);
    const now = dayFromIso(filter.today);

    if (view.group === "EPIC") {
      const narrowed = isIssueFilterActive(filter);
      // An open epic is a drop target even when empty; a done one only shows
      // while it still has backlog issues. Under a filter, dragging is off
      // (BR-8), so an empty group would be a header with nothing to offer.
      const openEmpty = !narrowed;
      // The epic groups come a page at a time (PERF-31): a project with
      // hundreds of epics would otherwise draw hundreds of headers. A later
      // page is only epic groups; Deleted epic and No epic come with the first.
      const later = view.epicCursor !== undefined;
      // The count is of the epic groups after the cursor this request came
      // with (all of them, on the first page), so it runs alongside the page
      // rather than after it.
      const [counts, pagePlusOne, deleted, fromCursor] = await Promise.all([
        BacklogRepository.epicCounts(projectId, filter),
        BacklogRepository.epicGroupPage(projectId, filter, openEmpty, {
          after: view.epicCursor,
          take: BACKLOG_EPIC_GROUPS_PAGE,
        }),
        later ? Promise.resolve(null) : BacklogRepository.deletedEpicIds(projectId, filter),
        BacklogRepository.countEpicGroups(projectId, filter, openEmpty, view.epicCursor),
      ]);
      const hasMoreEpics = pagePlusOne.length > BACKLOG_EPIC_GROUPS_PAGE;
      const epics = hasMoreEpics ? pagePlusOne.slice(0, BACKLOG_EPIC_GROUPS_PAGE) : pagePlusOne;
      const epicCursor = hasMoreEpics ? (epics.at(-1)?.id ?? null) : null;
      const moreEpics = epicCursor ? Math.max(fromCursor - epics.length, 0) : 0;
      const groups: Omit<BacklogEpicGroupDto, "items" | "nextCursor">[] = [
        ...epics.map((e) => ({ epicId: e.id, epicKey: e.key, title: e.title, count: counts.get(e.id) ?? 0 })),
        ...(deleted
          ? [
              // An epicId that is no longer an epic (deleted since) still has
              // issues that must be counted somewhere.
              ...deleted.map((id) => ({ epicId: id, epicKey: null, title: "Deleted epic", count: counts.get(id) ?? 0 })),
              { epicId: null, epicKey: null, title: "No epic", count: counts.get(null) ?? 0 },
            ]
          : []),
      ].filter((g) => g.epicId !== null || g.count > 0 || !narrowed);
      // A later page's groups start closed and read their issues when opened.
      const opened = new Set(
        later ? [] : groups.filter((g) => g.count > 0).slice(0, BACKLOG_GROUPS_OPEN).map((g) => g.epicId),
      );
      const filled = await Promise.all(
        groups.map(async (g) => {
          if (!opened.has(g.epicId)) return { ...g, items: null, nextCursor: null };
          const one: IssueFilter = g.epicId
            ? { ...filter, epicId: g.epicId }
            : { ...filter, epicId: undefined, noEpic: true };
          const rows = await BacklogRepository.listUnscheduled(projectId, one, { take: pageSize });
          const hasMore = rows.length > pageSize;
          const items = hasMore ? rows.slice(0, pageSize) : rows;
          return {
            ...g,
            items: items.map((row) => toIssueCardDto(row, now)),
            nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null,
          };
        }),
      );
      return {
        items: [],
        nextCursor: null,
        canWrite: canWrite(role),
        // Every group's count, loaded or not: each backlog issue is in
        // exactly one group, so this is the backlog under the filter.
        total: [...counts.values()].reduce((sum, n) => sum + n, 0),
        appliedFilter: applied,
        groups: filled,
        epicCursor,
        moreEpics,
      };
    }

    // The count runs alongside the page: a filtered backlog must be able to say
    // how much it matched, not just how much fits on one page.
    const [rows, total] = await Promise.all([
      BacklogRepository.listUnscheduled(projectId, filter, {
        cursor: page.cursor,
        take: pageSize,
      }),
      BacklogRepository.countUnscheduled(projectId, filter),
    ]);

    // listUnscheduled fetches pageSize + 1 to detect a further page.
    const hasMore = rows.length > pageSize;
    const items = hasMore ? rows.slice(0, pageSize) : rows;
    const nextCursor = hasMore ? (items.at(-1)?.id ?? null) : null;

    return {
      items: items.map((row) => toIssueCardDto(row, now)),
      nextCursor,
      canWrite: canWrite(role),
      total,
      // Echoed so the client renders exactly what the server applied — never
      // its own optimistic idea of the filter.
      appliedFilter: applied,
      groups: null,
      epicCursor: null,
      moreEpics: 0,
    };
  },
};
