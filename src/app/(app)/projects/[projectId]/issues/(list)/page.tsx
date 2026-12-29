import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { LabelService } from "@/features/labels/services/label.service";
import { ComponentService } from "@/features/components/services/component.service";
import { SprintService } from "@/features/sprints/services/sprint.service";
import { WorkflowService } from "@/features/workflow/services/workflow.service";
import { SavedViewService } from "@/features/saved-views/services/saved-view.service";
import { IssuesView, type IssueListData } from "@/features/issues/components/issues-view";
import type { IssueListQuery } from "@/features/issues/lib/issue-list-url";
import { readListQuery } from "@/features/issues/lib/issue-list-query";
import { loadPageData } from "@/shared/lib/load-page-data";
import { PAGE_SIZE_OPTIONS } from "@/shared/lib/pagination";

// The project's Issues page (04_issues BR-10, Stitch 06). Rendered from the
// URL: every filter, sort and grouping change is a navigation, so the server
// renders the groups' first pages and the client only fetches further pages.

const FIRST_PAGE = PAGE_SIZE_OPTIONS[0];

export default async function ProjectIssuesPage(props: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [params, raw] = await Promise.all([props.params, props.searchParams]);
  const actor = await getActor();
  if (!actor) redirect("/sign-in");

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
      search.append(key, v);
    }
  }
  const query: IssueListQuery = readListQuery(search);
  const { filter, statusId, sort } = query;

  const [project, data, members, labels, components, epics, sprints, workflow, teamName] = await loadPageData(() =>
    Promise.all([
      ProjectService.get(actor, params.projectId),
      query.group === "assignee" || query.group === "priority"
        ? IssueService.listGroupedBy(actor, params.projectId, {
            by: query.group,
            filter,
            statusId,
            sort,
            take: FIRST_PAGE,
          }).then(
            (grouped): IssueListData => ({
              statuses: grouped.statuses,
              counts: grouped.counts,
              by: grouped.by,
              more: grouped.more,
              total: grouped.total,
              groups: grouped.groups.map((g) => ({
                statusId: null,
                key: g.key,
                total: g.total,
                items: g.items,
                nextCursor: g.nextCursor,
              })),
            }),
          )
        : query.group === "none"
        ? Promise.all([
            WorkflowService.listStatuses(actor, params.projectId),
            IssueService.list(actor, params.projectId, { filter, statusId, sort, take: FIRST_PAGE }),
          ]).then(
            ([statuses, page]): IssueListData => ({
              statuses,
              counts: page.counts,
              groups: [
                {
                  statusId: null,
                  total: statusId
                    ? (page.statusCounts[statusId] ?? 0)
                    : Object.values(page.statusCounts).reduce((a, b) => a + b, 0),
                  items: page.items,
                  nextCursor: page.nextCursor,
                },
              ],
            }),
          )
        : IssueService.listGrouped(actor, params.projectId, {
            filter,
            statusId,
            sort,
            take: FIRST_PAGE,
          }),
      ProjectService.listMembers(actor, params.projectId),
      // The filter's labels named even past the first page (FILT-29).
      LabelService.page(actor, { ids: filter.labelIds ?? [] }),
      ComponentService.list(actor, params.projectId),
      // The filter's epic named even past the first page (PERF-30).
      IssueService.listEpics(actor, params.projectId, { ids: filter.epicId ? [filter.epicId] : [] }),
      SprintService.list(actor, params.projectId),
      // The inline status menu offers only the moves the workflow allows
      // (30_workflow BR-6); the server still checks each one.
      WorkflowService.get(actor, params.projectId),
      // The team chip's name (FILT-25), from the workspace's own name source.
      filter.teamId
        ? SavedViewService.filterNames(actor, [{ teamId: filter.teamId }]).then((n) => n.teams[filter.teamId!] ?? null)
        : Promise.resolve(null),
    ]),
  );
  let allowedMoves: Record<string, string[]> | null = null;
  if (workflow.enforceTransitions) {
    allowedMoves = Object.fromEntries(workflow.statuses.map((s) => [s.id, [] as string[]]));
    for (const t of workflow.transitions) allowedMoves[t.fromStatusId]?.push(t.toStatusId);
  }
  const canWrite =
    project.status === "ACTIVE" && (project.myRole === "LEAD" || project.myRole === "MEMBER");

  return (
    <IssuesView
      projectId={params.projectId}
      query={query}
      data={data}
      pageSize={FIRST_PAGE}
      members={members.map((m) => ({ userId: m.userId, name: m.name, avatarUrl: m.avatarUrl }))}
      labels={labels.items.map((l) => ({ id: l.id, name: l.name }))}
      labelSearch={labels.hasMore}
      components={components.items.map((c) => ({ id: c.id, name: c.name }))}
      epics={epics.epics}
      epicSearchProjectId={epics.hasMore ? params.projectId : undefined}
      sprints={sprints.map((s) => ({ id: s.id, name: s.name, status: s.status }))}
      teamName={teamName}
      canWrite={canWrite}
      allowedMoves={allowedMoves}
    />
  );
}
