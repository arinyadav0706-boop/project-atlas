// The drawer is opened by `?issue=KEY` on a project page (04_issues BR-15), so
// a drawer can be linked to, reloaded, and closed with Back.

export const DRAWER_PARAM = "issue";

/** The Linked issues section, as a fragment on a drawer or issue URL. */
export const LINKS_ANCHOR = "linked-issues";

/** The current URL with the drawer opened on `key`, or closed when null. */
export function withDrawerIssue(
  pathname: string,
  search: string,
  key: string | null,
): string {
  const q = new URLSearchParams(search);
  if (key === null) q.delete(DRAWER_PARAM);
  else q.set(DRAWER_PARAM, key);
  const s = q.toString();
  return s ? `${pathname}?${s}` : pathname;
}

/**
 * Open the drawer on `key` from code: a click on a Timeline bar or Calendar
 * event, which can't be a plain link because the same press may be a drag
 * (audit P-15). A history entry, so Back closes it, as on Board and Backlog.
 */
export function openIssueDrawer(key: string): void {
  const { pathname, search } = window.location;
  window.history.pushState(null, "", withDrawerIssue(pathname, search, key));
}

/**
 * The page's own state in its address (audit P-16), keeping an open drawer's
 * `?issue=`. `replaceState`: changing a filter or the zoom is not a step Back
 * should undo one at a time.
 */
export function replaceViewQuery(query: URLSearchParams): void {
  const { pathname, search } = window.location;
  const open = new URLSearchParams(search).get(DRAWER_PARAM);
  if (open) query.set(DRAWER_PARAM, open);
  const s = query.toString();
  const next = s ? `${pathname}?${s}` : pathname;
  // `null`, not the current state: Next's patched replaceState copies its own
  // record across, and skips syncing useSearchParams for a state it made.
  // Callers must not run this during the first render, before Next patches
  // history; that write would leave an entry Back can't return to.
  if (next !== `${pathname}${search}`) window.history.replaceState(null, "", next);
}
