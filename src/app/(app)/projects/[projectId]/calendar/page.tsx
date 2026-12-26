// The grid reflects live dates — never serve it stale.
export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { CustomFieldService } from "@/features/custom-fields/services/custom-field.service";
import { parseIssueFilter } from "@/features/issues/validation/issue-filter.schemas";
import { CalendarView } from "@/features/calendar/components/calendar-view";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import { loadPageData } from "@/shared/lib/load-page-data";

// Calendar (29_calendar.md §5, ADR-0048; Stitch 15, ADR-0071).
//
// The grid loads client-side: it depends on the visible window, which changes
// with a button press, and round-tripping the server for arithmetic that is
// pure would make paging months feel like navigation. The project header and
// tabs come from the project layout.
export default async function ProjectCalendarPage(props: {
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
    <CalendarView
      projectId={params.projectId}
      // The Assignee picker lists this project's people, not the org's.
      people={members.map((m) => ({ id: m.userId, name: m.name, avatarUrl: m.avatarUrl }))}
      fields={fields}
      currentUserId={actor.userId}
      initialFilter={parseFilterFromParams(search)}
      initialMode={search.mode === "WEEK" ? "WEEK" : "MONTH"}
      initialDate={
        typeof search.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search.date)
          ? search.date
          : null
      }
    />
  );
}

/**
 * `searchParams` gives `string | string[]`; the shared parser reads a
 * `URLSearchParams`. One wire format, one parser (see /issues).
 *
 * With no params the calendar opens on **open work across the whole project**.
 *
 * It briefly opened on "my open work" instead, to thin out a crowded month.
 * That was the wrong trade and it was reverted: a project tab that silently
 * shows one person's slice looks exactly like an app losing data, and no
 * competitor does it — ClickUp's calendar shows everything in the scope you
 * opened. Density is a layout problem and has to be solved in the layout, never
 * by quietly narrowing what the page is about.
 *
 * `openOnly` stays, because a month full of finished work is a picture of the
 * archive — and it is visible in the filter row as "Open only", one click from
 * off.
 */
function parseFilterFromParams(
  params: Record<string, string | string[] | undefined>,
): IssueFilter {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) for (const v of value) query.append(key, v);
    else if (value !== undefined) query.set(key, value);
  }
  const fallback: IssueFilter = { openOnly: true };
  try {
    const parsed = parseIssueFilter(query);
    // `all=1`: the page's own way of writing "no filter" (audit P-16).
    if (query.get("all") === "1") return parsed;
    return Object.keys(parsed).length === 0 ? fallback : parsed;
  } catch {
    return fallback;
  }
}
