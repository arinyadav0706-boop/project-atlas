import { listIsCurrent, type PeopleStatus } from "@/features/people/lib/person-picker";
import {
  EPIC_PAGE_SIZE,
  type EpicListDto,
  type EpicSummaryDto,
} from "@/features/issues/types/issue.types";

// The epic pickers' decisions, kept out of the components so they can be
// tested without a DOM (PERF-30, 04_issues BR-4c).

export type EpicSearchStatus = PeopleStatus;

/** `/api/projects/{id}/epics?…`. Empty values are left out. */
export function epicsUrl(
  projectId: string,
  params: { q?: string; ids?: readonly (string | null | undefined)[]; take?: number } = {},
): string {
  const sp = new URLSearchParams();
  const q = params.q?.trim();
  if (q) sp.set("q", q);
  const ids = (params.ids ?? []).filter((id): id is string => !!id);
  if (ids.length > 0) sp.set("ids", ids.join(","));
  if (params.take && params.take !== EPIC_PAGE_SIZE) sp.set("take", String(params.take));
  const qs = sp.toString();
  return `/api/projects/${projectId}/epics${qs ? `?${qs}` : ""}`;
}

/** The server's match, on a list already in hand: title or key, any case. */
export function matchEpics(epics: readonly EpicSummaryDto[], query: string): EpicSummaryDto[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...epics];
  return epics.filter((e) => e.title.toLowerCase().includes(q) || e.key.toLowerCase().includes(q));
}

export interface EpicSearchView {
  epics: EpicSummaryDto[];
  status: EpicSearchStatus;
  /** The words the shown list answers; lags the typed ones while a search waits. */
  settledQuery: string;
  /** The shown list was cut: "Type to find more". */
  hasMore: boolean;
  /** The project has more epics than the first page, so the picker searches the server. */
  capped: boolean;
}

/**
 * What a picker shows for the words typed. A first page that held every epic
 * is filtered in place, as before, so a project of tens of epics sees no
 * change; past it, the server's answer for the words is shown.
 */
export function epicSearchView(
  base: { status: EpicSearchStatus; page: EpicListDto | null },
  server: { status: EpicSearchStatus; settledQuery: string; page: EpicListDto | null },
  query: string,
): EpicSearchView {
  const q = query.trim();
  if (base.status !== "ready" || !base.page) {
    return { epics: [], status: base.status, settledQuery: "", hasMore: false, capped: false };
  }
  const capped = base.page.hasMore;
  if (!capped || q === "") {
    return {
      epics: matchEpics(base.page.epics, q),
      status: "ready",
      settledQuery: q,
      hasMore: capped && q === "",
      capped,
    };
  }
  return {
    // Until the first answer lands, the first page stands in, dimmed.
    epics: server.page?.epics ?? base.page.epics,
    status: server.status,
    settledQuery: server.settledQuery,
    hasMore: server.page?.hasMore ?? false,
    capped,
  };
}

/**
 * Whether Enter may act on the list shown. While a search waits out the
 * debounce or is in flight the list answers other words: Enter would pick
 * from it (ADR-0101 §2's guard, the same one the person picker uses).
 */
export function epicListIsCurrent(view: Pick<EpicSearchView, "status" | "settledQuery">, query: string): boolean {
  return listIsCurrent(view.status, view.settledQuery, query);
}
