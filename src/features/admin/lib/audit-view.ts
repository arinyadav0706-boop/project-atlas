// Pure helpers for the Audit log rows (Stitch 25d/25e, ADR-0081).

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * "Today 10:24", "Mon 14:05", "Nov 3 09:12", "Nov 3 2025" — in the viewer's
 * own zone, so it is only ever computed in the browser.
 */
export function auditWhen(iso: string, now: Date): string {
  const at = new Date(iso);
  const time = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(at)) / 86_400_000);
  if (days === 0) return `Today ${time}`;
  if (days > 0 && days < 7) return `${WEEKDAY[at.getDay()]} ${time}`;
  const day = `${MONTH[at.getMonth()]} ${at.getDate()}`;
  return at.getFullYear() === now.getFullYear() ? `${day} ${time}` : `${day} ${at.getFullYear()}`;
}

/**
 * The expanded row's two columns: one `"key": value` line per key that the
 * change touched. A create has only an after, a delete only a before.
 */
export function auditDiff(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): { before: string[]; after: string[] } {
  const b = before ?? {};
  const a = after ?? {};
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])];
  const changed = before && after ? keys.filter((k) => JSON.stringify(b[k]) !== JSON.stringify(a[k])) : keys;
  const line = (data: Record<string, unknown>, key: string) => `"${key}": ${JSON.stringify(data[key])}`;
  return {
    before: changed.filter((k) => k in b).map((k) => line(b, k)),
    after: changed.filter((k) => k in a).map((k) => line(a, k)),
  };
}

/** "Nov 1 – Nov 17" for the From–To pill; days are `YYYY-MM-DD`. */
export function rangeLabel(from: string, to: string): string {
  const show = (day: string) => {
    const [, m, d] = day.split("-").map(Number) as [number, number, number];
    return `${MONTH[m - 1]} ${d}`;
  };
  if (from && to) return from === to ? show(from) : `${show(from)} – ${show(to)}`;
  if (from) return `From ${show(from)}`;
  if (to) return `Until ${show(to)}`;
  return "From – To";
}
