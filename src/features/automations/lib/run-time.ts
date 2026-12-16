// When a rule last ran, as Stitch 23 writes it: "10:18" today, "Mon 15:02"
// within the week, then "Nov 2" in the rule list and "Thu Nov 12 11:05" in the
// run log, which has room for the time. `now` is a parameter so every row on a
// page reads one clock.

const pad = (n: number) => String(n).padStart(2, "0");
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function runTime(iso: string, now: number, mode: "list" | "log"): string {
  const at = new Date(iso);
  const today = new Date(now);
  const clock = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  const daysAgo = Math.round((startOfDay(today) - startOfDay(at)) / 86_400_000);
  if (daysAgo <= 0) return clock;
  if (daysAgo < 7) return `${DAY[at.getDay()]} ${clock}`;
  const year = at.getFullYear() === today.getFullYear() ? "" : ` ${at.getFullYear()}`;
  const date = `${MONTH[at.getMonth()]} ${at.getDate()}${year}`;
  return mode === "list" ? date : `${DAY[at.getDay()]} ${date} ${clock}`;
}
