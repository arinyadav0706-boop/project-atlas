// Times on the Code screen, as Stitch 25f/25h writes them: "Last event 3 min
// ago", "linked 386 · yesterday", "resuming in 42m". `now` is a parameter so
// every card on the page reads one clock, and only the browser computes it.

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function ago(iso: string, now: Date): string {
  const at = new Date(iso);
  const minutes = Math.round((now.getTime() - at.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const days = Math.round((startOfDay(now) - startOfDay(at)) / 86_400_000);
  if (days === 0) return `${Math.round(minutes / 60)} h ago`;
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  const year = at.getFullYear() === now.getFullYear() ? "" : ` ${at.getFullYear()}`;
  return `${MONTH[at.getMonth()]} ${at.getDate()}${year}`;
}

/** When a paused run resumes: "in 42m", "at 14:05", or "shortly". */
export function until(iso: string | null, now: Date): string {
  if (!iso) return "shortly";
  const at = new Date(iso);
  const minutes = Math.round((at.getTime() - now.getTime()) / 60_000);
  if (minutes <= 0) return "any moment";
  if (minutes < 60) return `in ${minutes}m`;
  return `at ${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
}

interface FinishedRun {
  status: string;
  scanned: number;
  linked: number;
  finishedAt: string | null;
}

/**
 * "Last run: scanned 1,240, linked 386 · yesterday" — the latest finished run
 * of each repository, summed, at the newest finish. Null before any finished.
 */
export function lastRunTotal(runs: FinishedRun[]): { scanned: number; linked: number; at: string } | null {
  const done = runs.filter((r) => r.status === "SUCCEEDED" && r.finishedAt);
  if (done.length === 0) return null;
  return {
    scanned: done.reduce((sum, r) => sum + r.scanned, 0),
    linked: done.reduce((sum, r) => sum + r.linked, 0),
    at: done.map((r) => r.finishedAt!).sort().at(-1)!,
  };
}
