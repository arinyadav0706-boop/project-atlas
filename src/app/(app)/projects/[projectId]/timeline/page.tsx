// The chart reflects live dates — never serve it stale.
export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { CustomFieldService } from "@/features/custom-fields/services/custom-field.service";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";
import { TimelineView } from "@/features/timeline/components/timeline-view";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type { ZoomDto } from "@/features/timeline/lib/scale";
import { loadPageData } from "@/shared/lib/load-page-data";

// Timeline (28_timeline.md §5, ADR-0047, Stitch 14 / ADR-0070).
//
// The chart itself loads client-side: it depends on the zoom, which is a
// client concern, and re-rendering the server component on every zoom change
// would round-trip for something that is pure arithmetic. The project header
// and tabs come from the project layout, as on Board and Issues.
export default async function ProjectTimelinePage(props: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [params, search] = await Promise.all([props.params, props.searchParams]);
  const actor = await getActor();
  if (!actor) redirect("/sign-in");

  const [members, fields] = await loadPageData(() =>
    Promise.all([
      ProjectService.listMembers(actor, params.projectId),
      CustomFieldService.filterable(actor),
    ]),
  );

  return (
    <TimelineView
      projectId={params.projectId}
      // The Assignee picker lists this project's people, not the org's.
      people={members.map((m) => ({ id: m.userId, name: m.name, avatarUrl: m.avatarUrl }))}
      fields={fields}
      currentUserId={actor.userId}
      initialFilter={parseFilterFromParams(search)}
      initialZoom={parseZoom(search.zoom)}
    />
  );
}

/**
 * `searchParams` gives `string | string[]`; the shared parser reads a
 * `URLSearchParams`. One wire format, one parser (see /issues).
 *
 * With no params at all the timeline opens on **open work**, not everything. A
 * Gantt is a picture of the plan, and defaulting to include finished issues
 * makes it a picture of the archive — on the seeded project that is 193 closed
 * bars pushing the live ones past the row cap.
 *
 * Set as the initial FILTER rather than injected in the service, so the filter
 * row visibly reads "Open only" and one click clears it. A default the user
 * cannot see is a default they will misread.
 */
function parseFilterFromParams(
  params: Record<string, string | string[] | undefined>,
): IssueFilter {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) for (const v of value) query.append(key, v);
    else if (value !== undefined) query.set(key, value);
  }
  try {
    const parsed = parseIssueFilter(query);
    // `all=1` is how the page writes "no filter at all" into its own address
    // (audit P-16), so a reload doesn't put "Open only" back.
    if (query.get("all") === "1") return parsed;
    return Object.keys(parsed).length === 0 ? { openOnly: true } : parsed;
  } catch {
    return { openOnly: true };
  }
}

const ZOOMS: readonly ZoomDto[] = ["DAY", "WEEK", "MONTH"];

/** `?zoom=` as the page writes it; anything else is the default, Week. */
function parseZoom(value: string | string[] | undefined): ZoomDto {
  return typeof value === "string" && (ZOOMS as readonly string[]).includes(value)
    ? (value as ZoomDto)
    : "WEEK";
}
