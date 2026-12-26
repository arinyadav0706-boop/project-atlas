// Someone else's week opens at /timesheets?timesheet=<id>. The list it was
// opened from rides along as `back`, so the review's breadcrumb returns to
// the same filtered list (audit T-9). Only these two lists are accepted —
// `back` is a query value, so anything else would be an open redirect.
const BACK = /^\/timesheets\/(approvals|team)(\?[^#\s]*)?$/;

export function reviewHref(timesheetId: string, back?: string): string {
  const sp = new URLSearchParams({ timesheet: timesheetId });
  if (back && BACK.test(back)) sp.set("back", back);
  return `/timesheets?${sp.toString()}`;
}

export function reviewBack(raw: string | undefined): { label: string; href: string } | null {
  if (!raw || !BACK.test(raw)) return null;
  return { label: raw.startsWith("/timesheets/team") ? "Team" : "Approvals", href: raw };
}
