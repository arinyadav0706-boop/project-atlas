import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { BacklogService } from "@/features/backlog/services/backlog.service";
import { SprintService } from "@/features/sprints/services/sprint.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { LabelService } from "@/features/labels/services/label.service";
import { ComponentService } from "@/features/components/services/component.service";
import { WorkflowService } from "@/features/workflow/services/workflow.service";
import { allowedMovesOf } from "@/features/issues/lib/row-edit";
import { SprintPlanningView } from "@/features/sprints/components/sprint-planning-view";
import { readBacklogQuery } from "@/features/backlog/lib/backlog-query";
import { loadPageData } from "@/shared/lib/load-page-data";

// The Backlog page (06_backlog, 07_sprint, Stitch 08). Rendered from the URL
// (06_backlog BR-12): every filter and group change is a navigation, so the
// server renders the first page of every list and the client only pages,
// drags and opens dialogs.

// Stitch 08's "25 ▾".
const BACKLOG_PAGE_SIZE = 25;

export default async function ProjectBacklogPage(props: {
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
  const query = readBacklogQuery(search);

  const [project, panel, backlog, epics, members, labels, components, workflow] = await loadPageData(() =>
    Promise.all([
      ProjectService.get(actor, params.projectId),
      SprintService.getPanel(actor, params.projectId, query.filter),
      BacklogService.getBacklog(
        actor,
        params.projectId,
        query.filter,
        { take: BACKLOG_PAGE_SIZE },
        { group: query.group },
      ),
      // The filter's epic named even past the first page (PERF-30).
      IssueService.listEpics(actor, params.projectId, {
        ids: query.filter.epicId ? [query.filter.epicId] : [],
      }),
      ProjectService.listMembers(actor, params.projectId),
      // The filter's labels named even past the first page (FILT-29).
      LabelService.page(actor, { ids: query.filter.labelIds ?? [] }),
      ComponentService.list(actor, params.projectId),
      // Inline edit's status menu offers only the moves the workflow allows
      // (FILT-15, 30_workflow BR-6); the server still checks each one.
      WorkflowService.get(actor, params.projectId),
    ]),
  );

  return (
    <SprintPlanningView
      projectId={params.projectId}
      projectName={project.name}
      query={query}
      panel={panel}
      backlog={backlog}
      pageSize={BACKLOG_PAGE_SIZE}
      options={{
        // The sections are the status question's answer here: no Status facet.
        statuses: [],
        members: members.map((m) => ({ userId: m.userId, name: m.name, avatarUrl: m.avatarUrl })),
        labels: labels.items.map((l) => ({ id: l.id, name: l.name })),
        labelSearch: labels.hasMore,
        components: components.items.map((c) => ({ id: c.id, name: c.name })),
        epics: epics.epics,
        epicSearchProjectId: epics.hasMore ? params.projectId : undefined,
        // Open sprints, for the bulk bar's Move to sprint.
        sprints: panel.sprints.map((s) => ({ id: s.sprint.id, name: s.sprint.name, status: s.sprint.status })),
      }}
      rowEdit={{
        // Who may edit a row, exactly as the project Issues page decides it.
        canEdit: project.status === "ACTIVE" && (project.myRole === "LEAD" || project.myRole === "MEMBER"),
        statuses: workflow.statuses,
        allowedMoves: allowedMovesOf(workflow),
      }}
      thisYear={new Date().getFullYear()}
    />
  );
}
