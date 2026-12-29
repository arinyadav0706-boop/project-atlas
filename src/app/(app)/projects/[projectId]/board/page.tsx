import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { BoardService } from "@/features/board/services/board.service";
import { LabelService } from "@/features/labels/services/label.service";
import { ComponentService } from "@/features/components/services/component.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { SprintService } from "@/features/sprints/services/sprint.service";
import { BoardView } from "@/features/board/components/board-view";
import { readBoardQuery } from "@/features/board/lib/board-query";
import { loadPageData } from "@/shared/lib/load-page-data";

// The project board (05_board, Stitch 07). Rendered from the URL (BR-13):
// every filter, sort and group change is a navigation, so the server renders
// the board and the client only pages columns, opens lanes and drags.

export default async function ProjectBoardPage(props: {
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
  const query = readBoardQuery(search);

  const [project, board, members, labels, components, epics, sprints] = await loadPageData(() =>
    Promise.all([
      ProjectService.get(actor, params.projectId),
      BoardService.getBoard(actor, params.projectId, query.filter, {
        sort: query.sort,
        group: query.group,
      }),
      ProjectService.listMembers(actor, params.projectId),
      // The filter's labels named even past the first page (FILT-29).
      LabelService.page(actor, { ids: query.filter.labelIds ?? [] }),
      ComponentService.list(actor, params.projectId),
      // The filter's epic named even past the first page (PERF-30).
      IssueService.listEpics(actor, params.projectId, {
        ids: query.filter.epicId ? [query.filter.epicId] : [],
      }),
      // A kanban project has no sprints, and the Sprint facet stays empty.
      SprintService.list(actor, params.projectId),
    ]),
  );

  return (
    <BoardView
      projectId={params.projectId}
      projectName={project.name}
      query={query}
      board={board}
      options={{
        statuses: board.columns.map((c) => c.status),
        members: members.map((m) => ({ userId: m.userId, name: m.name, avatarUrl: m.avatarUrl })),
        labels: labels.items.map((l) => ({ id: l.id, name: l.name })),
        labelSearch: labels.hasMore,
        components: components.items.map((c) => ({ id: c.id, name: c.name })),
        epics: epics.epics,
        epicSearchProjectId: epics.hasMore ? params.projectId : undefined,
        sprints: sprints.map((s) => ({ id: s.id, name: s.name, status: s.status })),
      }}
      thisYear={new Date().getFullYear()}
    />
  );
}
