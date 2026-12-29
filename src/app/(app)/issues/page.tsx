// The list reflects live issue state — never serve it stale.
export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import { CustomFieldService } from "@/features/custom-fields/services/custom-field.service";
import { parseIssueFilterLeniently } from "@/features/issues/validation/issue-filter.schemas";
import { IssueWorkspace } from "@/features/saved-views/components/issue-workspace";
import { normalizeLinkQuery } from "@/features/saved-views/lib/link-query";
import { PAGE_SIZE_OPTIONS } from "@/shared/lib/pagination";
import {
  DEFAULT_PAGE_SIZE,
  DEFAULT_SORT,
  type SavedViewSortDto,
} from "@/features/saved-views/types/saved-view.types";
import { parseGroupParam, savedViewSort } from "@/features/saved-views/validation/saved-view.schemas";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { ALL_ISSUES, MY_VIEWS_SHOWN, SHARED_VIEWS_SHOWN, panelLists } from "@/features/saved-views/lib/panel-lists";
import type { PanelCount } from "@/features/saved-views/components/view-panel";
import type { Actor } from "@/shared/types/actor";
import { NotFoundError } from "@/shared/lib/errors";
import type { SavedViewDto } from "@/features/saved-views/types/saved-view.types";

// Cross-project issues + saved views (22_saved_views.md §5, ADR-0040).
//
// The filter is read from the URL here so a shared link opens already filtered
// rather than flashing the unfiltered list and then narrowing.
export default async function IssuesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await getActor();
  if (!actor) redirect("/sign-in");

  const params = await searchParams;
  // `?view=` names the view the link came from (ADR-0069 §7). With no filter
  // of its own, the link opens the view as saved.
  const viewId = first(params.view);
  // The panel's lists, not every view: a page of each with its count (BR-16a).
  const [mine, shared, projects, filterableFields, people] = await Promise.all([
    SavedViewService.page(actor, { owner: "mine", take: MY_VIEWS_SHOWN }),
    SavedViewService.page(actor, { owner: "shared", take: SHARED_VIEWS_SHOWN }),
    ProjectService.listActive(actor),
    CustomFieldService.filterable(actor),
    SavedViewService.assigneeOptions(actor),
  ]);
  const panelViews = [...mine.views, ...shared.views];
  const view =
    panelViews.find((v) => v.id === viewId) ??
    (viewId ? await SavedViewService.get(actor, viewId).catch(staleViewIsNone) : null);
  // The open view is known to the workspace even past the panel's lists.
  const views = view && !panelViews.some((v) => v.id === view.id) ? [...panelViews, view] : panelViews;
  const query = toQuery(params);
  const { filter: linkFilter, dropped } = parseIssueFilterLeniently(query);
  const linkSaysMore = FILTER_OR_SORT.some((key) => query.has(key));
  const useView = view !== null && !linkSaysMore;
  // One read for every filter the page can show: the link's and each view's.
  const filterNames = await SavedViewService.filterNames(actor, [
    linkFilter as IssueFilter,
    ...views.map((v) => v.filter),
  ]);

  return (
    <IssueWorkspace
      projects={projects.map((p) => ({ id: p.id, key: p.key, name: p.name }))}
      people={people}
      currentUserId={actor.userId}
      views={views}
      viewTotals={{ mine: mine.total, shared: shared.total }}
      // Not awaited: the list paints while the panel's numbers arrive (BR-16).
      counts={panelCounts(actor, views)}
      filterableFields={filterableFields}
      initialView={view}
      initialFilter={useView ? view.filter : (linkFilter as IssueFilter)}
      initialSort={useView ? view.sort : parseSort(params.sort)}
      initialGroup={useView ? view.group : parseGroupParam(first(params.group))}
      initialPageSize={parsePageSize(params.take)}
      droppedParams={dropped}
      linkKey={normalizeLinkQuery(query.toString())}
      filterNames={filterNames}
    />
  );
}

/** Keys that mean the link carries its own question, not just a view's name. */
const FILTER_OR_SORT = [
  "blocked", "projectIds", "status", "openOnly", "hasEstimate", "sprintId", "epicId",
  "noEpic", "assigneeId", "unassigned", "reporterId", "mentionedUserId", "teamId", "noTeam", "due", "dueFrom",
  "dueTo", "startFrom", "startTo", "completedFrom", "completedTo", "parentId", "type", "subtask", "priority", "labelIds", "componentIds", "search", "cf", "sort",
  // ADR-0098, ADR-0099: a report's scope and a grouping are the link's own too.
  "scope", "group",
];

/** All issues and each view the panel shows; a broken view is not counted (BR-16). */
async function panelCounts(actor: Actor, views: SavedViewDto[]) {
  const { mineShown, sharedShown } = panelLists(views, actor.userId);
  const counted = [...mineShown, ...sharedShown].filter((v) => !v.filterCorrupt);
  // A failed count blanks the numbers; it must not take the page down.
  const values = await SavedViewService.countFilters(actor, [{}, ...counted.map((v) => v.filter)]).catch(
    () => [],
  );
  const out: Record<string, PanelCount> = { [ALL_ISSUES]: values[0] ?? null };
  counted.forEach((v, i) => {
    out[v.id] = values[i + 1] ?? null;
  });
  return out;
}

/** A link to a view that is gone or private to someone else opens the list unfiltered. */
function staleViewIsNone(error: unknown): null {
  if (error instanceof NotFoundError) return null;
  throw error;
}

function first(raw: string | string[] | undefined): string | undefined {
  return Array.isArray(raw) ? raw[0] : raw;
}

function toQuery(params: Record<string, string | string[] | undefined>): URLSearchParams {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) for (const v of value) query.append(key, v);
    else if (value !== undefined) query.set(key, value);
  }
  return query;
}

/**
 * `?sort=` from a shared link, validated against the tokens the API accepts.
 *
 * An unrecognised sort falls back to the default rather than 400ing — the same
 * posture the API route takes, for the same reason: a stale bookmark should
 * still open the list.
 */
function parseSort(raw: string | string[] | undefined): SavedViewSortDto {
  const parsed = savedViewSort.safeParse(Array.isArray(raw) ? raw[0] : raw);
  return parsed.success ? parsed.data : DEFAULT_SORT;
}

/**
 * `?take=` from a shared link, clamped to the sizes the control offers.
 *
 * Anything else — a missing value, a word, 5000 — falls back to the default
 * rather than 400ing. The server clamps `take` again anyway (MAX_PAGE_SIZE);
 * this is about the control showing a size it can actually select.
 */
function parsePageSize(raw: string | string[] | undefined): number {
  const value = Number(Array.isArray(raw) ? raw[0] : raw);
  return (PAGE_SIZE_OPTIONS as readonly number[]).includes(value) ? value : DEFAULT_PAGE_SIZE;
}
