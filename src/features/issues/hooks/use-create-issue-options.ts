"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/shared/lib/api-client";
import type {
  ProjectDto,
  ProjectMemberDto,
} from "@/features/projects/types/project.types";
import type { EpicListDto } from "@/features/issues/types/issue.types";
import { epicsUrl } from "@/features/issues/lib/epic-search";
import type { SprintDto } from "@/features/sprints/types/sprint.types";
import type {
  ComponentDto,
  ComponentListDto,
} from "@/features/components/types/component.types";
import type { LabelDto, LabelListDto } from "@/features/labels/types/label.types";
import { labelsUrl } from "@/features/labels/lib/label-search";
import type {
  CustomFieldDefinitionDto,
  ProjectCustomFieldsDto,
} from "@/features/custom-fields/types/custom-field.types";
import type { WorkflowDto } from "@/features/workflow/types/workflow.types";

/** Everything the Create dialog offers for one project (04_issues BR-12). */
export interface CreateIssueOptions {
  project: ProjectDto;
  members: ProjectMemberDto[];
  /** The first page, naming the epic the dialog starts under (PERF-30). */
  epics: EpicListDto;
  /** ACTIVE first, then PLANNED; completed sprints can't take new issues. */
  sprints: SprintDto[];
  components: ComponentDto[];
  fields: CustomFieldDefinitionDto[];
  defaultStatusName: string;
}

type State =
  | { status: "loading" }
  | { status: "ready"; options: CreateIssueOptions }
  | { status: "error"; message: string };

/**
 * Loads a project's options while the dialog is open. The dialog can switch
 * project, so this is fetched rather than passed down: whatever page opened it
 * only knows its own project.
 */
export function useCreateIssueOptions(
  projectId: string | null,
  open: boolean,
  startEpicId: string | null = null,
): State {
  const [state, setState] = useState<State>({ status: "loading" });
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  const wanted = open && projectId ? projectId : null;
  // Reset during render, not in the effect, so a project switch never shows
  // the old project's options for a frame.
  if (wanted !== loadedFor) {
    setLoadedFor(wanted);
    setState({ status: "loading" });
  }

  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    const base = `/api/projects/${wanted}`;
    Promise.all([
      apiRequest<ProjectDto>(base),
      apiRequest<ProjectMemberDto[]>(`${base}/members`),
      apiRequest<EpicListDto>(epicsUrl(wanted, { ids: [startEpicId] })),
      apiRequest<SprintDto[]>(`${base}/sprints`),
      apiRequest<ComponentListDto>(`${base}/components`),
      apiRequest<ProjectCustomFieldsDto>(`${base}/custom-fields`),
      apiRequest<WorkflowDto>(`${base}/statuses`),
    ])
      .then(([project, members, epics, sprints, components, fields, workflow]) => {
        if (cancelled) return;
        const open = sprints.filter((s) => s.status !== "COMPLETED");
        open.sort(
          (a, b) => Number(b.status === "ACTIVE") - Number(a.status === "ACTIVE"),
        );
        const fallback = workflow.statuses[0]?.name ?? "To Do";
        setState({
          status: "ready",
          options: {
            project,
            members,
            epics,
            sprints: open,
            components: components.items,
            fields: fields.enabled,
            defaultStatusName:
              workflow.statuses.find((s) => s.isDefault)?.name ?? fallback,
          },
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setState({
          status: "error",
          message: error instanceof Error ? error.message : "Couldn't load this project.",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [wanted, startEpicId]);

  return state;
}

/**
 * The first page of the organization's labels, loaded once per open dialog
 * (17_labels BR-1); past it the field searches the server (BR-9).
 */
export function useOrgLabels(open: boolean) {
  const [labels, setLabels] = useState<LabelDto[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [canCreate, setCanCreate] = useState(false);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    apiRequest<LabelListDto>(labelsUrl())
      .then((list) => {
        if (cancelled) return;
        setLabels(list.items);
        setHasMore(list.hasMore);
        setCanCreate(list.canCreate);
      })
      .catch(() => {
        // Labels are optional; the picker just offers none.
      });
    return () => {
      cancelled = true;
    };
  }, [open]);
  return { labels, setLabels, hasMore, canCreate };
}
