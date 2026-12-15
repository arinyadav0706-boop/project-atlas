import type { SavedViewDto } from "@/features/saved-views/types/saved-view.types";

// Which views the panel shows (ADR-0069 §1). Here, not in the panel, because
// the page counts exactly these on the server (BR-16).

export const MY_VIEWS_SHOWN = 8;
export const SHARED_VIEWS_SHOWN = 5;

/** The key All issues' count is stored under. */
export const ALL_ISSUES = "ALL";

export function panelLists(views: SavedViewDto[], currentUserId: string) {
  const mine = views.filter((v) => v.owner.id === currentUserId);
  const shared = views.filter((v) => v.owner.id !== currentUserId);
  return {
    mine,
    shared,
    mineShown: mine.slice(0, MY_VIEWS_SHOWN),
    sharedShown: shared.slice(0, SHARED_VIEWS_SHOWN),
  };
}
