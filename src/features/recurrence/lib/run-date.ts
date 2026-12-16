// A schedule's date as Stitch 23d/23e writes it: "Mon Nov 23, 09:00", with the
// year only when it isn't this one ("Mon Feb 15 2027, 10:00"). Always in the
// schedule's own time zone (BR-10), never the viewer's.

const parts = (date: Date, timeZone: string) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  ) as Record<string, string>;

export function runDate(at: Date | string, timeZone: string, now: number): string {
  const p = parts(new Date(at), timeZone);
  const thisYear = parts(new Date(now), timeZone).year;
  const year = p.year === thisYear ? "" : ` ${p.year}`;
  return `${p.weekday} ${p.month} ${p.day}${year}, ${p.hour}:${p.minute}`;
}
