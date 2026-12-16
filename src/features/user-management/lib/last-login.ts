// Stitch 24b's LAST LOGIN: "Today", else "Thu Nov 12" — with the year when it
// isn't this year's. In the reader's own time zone, so it runs in the browser.
export function lastLoginLabel(iso: string | null, now: Date): string {
  if (!iso) return "Never";
  const at = new Date(iso);
  if (at.toDateString() === now.toDateString()) return "Today";
  const sameYear = at.getFullYear() === now.getFullYear();
  const day = at.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
  // en-US writes "Thu, Nov 12" and "Thu, Nov 12, 2025"; Stitch has no commas.
  return day.replace(/,/g, "");
}
