// The drawer is opened by `?issue=KEY` on a project page (04_issues BR-15), so
// a drawer can be linked to, reloaded, and closed with Back.

export const DRAWER_PARAM = "issue";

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
