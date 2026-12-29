import type { FilterNamesDto, SavedViewDto } from "@/features/saved-views/types/saved-view.types";

// Which views the panel shows (ADR-0069 §1). Here, not in the panel, because
// the page counts exactly these on the server (BR-16).

export const MY_VIEWS_SHOWN = 8;
export const SHARED_VIEWS_SHOWN = 5;

/** The key All issues' count is stored under. */
export const ALL_ISSUES = "ALL";

/**
 * `views` is what the page read: a page of each list, and the open view
 * (BR-16a). `totals` are the lists' counts, when known; without them the
 * lists' own lengths stand in.
 */
export function panelLists(
  views: SavedViewDto[],
  currentUserId: string,
  totals?: { mine: number; shared: number },
) {
  const mine = views.filter((v) => v.owner.id === currentUserId);
  const shared = views.filter((v) => v.owner.id !== currentUserId);
  return {
    mine,
    shared,
    mineShown: mine.slice(0, MY_VIEWS_SHOWN),
    sharedShown: shared.slice(0, SHARED_VIEWS_SHOWN),
    mineTotal: Math.max(totals?.mine ?? 0, mine.length),
    sharedTotal: Math.max(totals?.shared ?? 0, shared.length),
  };
}

/** The page's names with those a View all page brought (BR-14c, BR-16a); the page's win. */
export function mergeFilterNames(base: FilterNamesDto, more: FilterNamesDto | null): FilterNamesDto {
  if (!more) return base;
  return {
    sprints: { ...more.sprints, ...base.sprints },
    teams: { ...more.teams, ...base.teams },
    issues: { ...more.issues, ...base.issues },
    labels: { ...more.labels, ...base.labels },
    components: { ...more.components, ...base.components },
    people: { ...more.people, ...base.people },
  };
}
