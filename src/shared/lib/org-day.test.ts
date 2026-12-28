import { describe, expect, it } from "vitest";
import {
  dateToDay,
  dayFromIso,
  dayToDate,
  isIsoDay,
  safeTimeZone,
  shiftDay,
  zonedDayBounds,
  isTimeZone,
  zoneInForce,
  zonedDayEnd,
  zonedDayStart,
  zonedDayString,
  zonedToday,
  zonedWeekStart,
} from "./org-day";
import { isOverdue } from "./day";

// ADR-0095 with frozen clocks at the boundaries that used to disagree. IST is
// UTC+05:30 with no DST, so every UTC instant below has one IST reading.
const IST = "Asia/Kolkata";
const iso = (d: Date) => d.toISOString();

describe("zonedDayString / zonedToday", () => {
  it("is already Tuesday at 01:30 IST, while UTC still says Monday", () => {
    const now = new Date("2026-12-28T20:00:00.000Z");
    expect(zonedDayString(IST, now)).toBe("2026-12-29");
    expect(zonedDayString("UTC", now)).toBe("2026-12-28");
    expect(iso(zonedToday(IST, now))).toBe("2026-12-29T00:00:00.000Z");
  });

  it("turns over at 18:30 UTC, the IST midnight, and not a minute before", () => {
    expect(zonedDayString(IST, new Date("2026-12-28T18:29:59.999Z"))).toBe("2026-12-28");
    expect(zonedDayString(IST, new Date("2026-12-28T18:30:00.000Z"))).toBe("2026-12-29");
  });

  it("is still yesterday west of Greenwich", () => {
    expect(zonedDayString("America/New_York", new Date("2026-12-29T03:00:00.000Z"))).toBe("2026-12-28");
  });

  it("falls back to UTC for no zone or a zone the runtime doesn't know", () => {
    const now = new Date("2026-12-28T20:00:00.000Z");
    expect(zonedDayString(null, now)).toBe("2026-12-28");
    expect(zonedDayString("Mars/Olympus_Mons", now)).toBe("2026-12-28");
    expect(isTimeZone("Mars/Olympus_Mons")).toBe(false);
    expect(isTimeZone(IST)).toBe(true);
  });

  it("crosses the year on the org's clock", () => {
    expect(zonedDayString(IST, new Date("2026-12-31T19:00:00.000Z"))).toBe("2027-01-01");
  });
});

describe("zonedWeekStart", () => {
  it("is Monday 28 Dec at 00:30 IST, while UTC is Sunday 27 Dec and its week began on the 21st", () => {
    const now = new Date("2026-12-27T19:00:00.000Z");
    expect(iso(zonedWeekStart(IST, now))).toBe("2026-12-28T00:00:00.000Z");
    expect(iso(zonedWeekStart("UTC", now))).toBe("2026-12-21T00:00:00.000Z");
  });

  it("keeps Sunday 23:59 IST in the week that began on Monday", () => {
    expect(iso(zonedWeekStart(IST, new Date("2027-01-03T18:29:00.000Z")))).toBe("2026-12-28T00:00:00.000Z");
  });
});

describe("zonedDayStart / zonedDayEnd", () => {
  it("is the instant the org day begins", () => {
    expect(iso(zonedDayStart("2026-12-28", IST))).toBe("2026-12-27T18:30:00.000Z");
    expect(iso(zonedDayStart(new Date("2026-12-28T00:00:00.000Z"), IST))).toBe("2026-12-27T18:30:00.000Z");
    expect(iso(zonedDayEnd("2026-12-28", IST))).toBe("2026-12-28T18:30:00.000Z");
    expect(iso(zonedDayStart("2026-12-28", "UTC"))).toBe("2026-12-28T00:00:00.000Z");
  });

  it("lands on the right hour across a DST change", () => {
    // Clocks went forward in New York at 02:00 on 8 March 2026: that day
    // began at 05:00Z (EST) and the next at 04:00Z (EDT).
    expect(iso(zonedDayStart("2026-03-08", "America/New_York"))).toBe("2026-03-08T05:00:00.000Z");
    expect(iso(zonedDayEnd("2026-03-08", "America/New_York"))).toBe("2026-03-09T04:00:00.000Z");
  });

  // These zones jump from 00:00 straight to 01:00, so the day has no
  // midnight: it begins at the transition, never at 23:00 the day before.
  it.each([
    ["America/Havana", "2026-03-08", "2026-03-08T05:00:00.000Z"],
    ["America/Santiago", "2026-09-06", "2026-09-06T04:00:00.000Z"],
    ["Atlantic/Azores", "2026-03-29", "2026-03-29T01:00:00.000Z"],
  ])("begins at the transition where DST skips midnight (%s, %s)", (zone, day, start) => {
    const begins = zonedDayStart(day, zone);
    expect(iso(begins)).toBe(start);
    expect(zonedDayString(zone, begins)).toBe(day);
    expect(zonedDayString(zone, new Date(begins.getTime() - 1000))).toBe(shiftDay(day, -1));
  });

  it("begins on its own date in Asunción too, whichever rules the runtime ships", () => {
    // Paraguay's 2024 move to permanent UTC−3 reaches runtimes at different
    // times, so the instant isn't pinned; the boundary is.
    const zone = "America/Asuncion";
    const begins = zonedDayStart("2026-10-04", zone);
    expect(zonedDayString(zone, begins)).toBe("2026-10-04");
    expect(zonedDayString(zone, new Date(begins.getTime() - 1000))).toBe("2026-10-03");
  });

  it("is unchanged in a zone with no DST and on an ordinary day", () => {
    expect(iso(zonedDayStart("2026-03-29", IST))).toBe("2026-03-28T18:30:00.000Z");
    expect(iso(zonedDayStart("2026-07-15", "America/Havana"))).toBe("2026-07-15T04:00:00.000Z");
    expect(iso(zonedDayEnd("2026-03-07", "America/Havana"))).toBe("2026-03-08T05:00:00.000Z");
  });
});

describe("zoneInForce", () => {
  const policies = [
    { effectiveFrom: new Date("2000-01-03T00:00:00.000Z"), timezone: "UTC" },
    { effectiveFrom: new Date("2026-12-28T00:00:00.000Z"), timezone: IST },
  ];

  it("ignores a scheduled change until its first day has begun on its own clock", () => {
    // Sunday 27 Dec 23:00 IST: the IST policy starts tomorrow.
    expect(zoneInForce(policies, new Date("2026-12-27T17:30:00.000Z"))).toBe("UTC");
    // Monday 28 Dec 00:30 IST: in force, though UTC is still Sunday.
    expect(zoneInForce(policies, new Date("2026-12-27T19:00:00.000Z"))).toBe(IST);
  });

  it("is UTC with no policy at all", () => {
    expect(zoneInForce([], new Date())).toBe("UTC");
  });

  it("doesn't depend on the order it is given", () => {
    expect(zoneInForce([...policies].reverse(), new Date("2027-01-05T00:00:00.000Z"))).toBe(IST);
  });
});

describe("overdue on the org's day", () => {
  const now = new Date("2026-12-28T20:00:00.000Z"); // Tue 01:30 IST

  it("calls Monday's work overdue on Tuesday 01:30 IST; the UTC date would not", () => {
    const due = new Date("2026-12-28T00:00:00.000Z");
    expect(isOverdue(due, false, zonedToday(IST, now))).toBe(true);
    expect(isOverdue(due, false, zonedToday("UTC", now))).toBe(false);
  });

  it("never calls the org's today overdue", () => {
    expect(isOverdue(new Date("2026-12-29T00:00:00.000Z"), false, zonedToday(IST, now))).toBe(false);
  });
});

describe("dayFromIso", () => {
  it("reads a resolved day as its UTC midnight", () => {
    expect(iso(dayFromIso("2026-12-29"))).toBe("2026-12-29T00:00:00.000Z");
  });
});

// Folded in from My Day's copy (HOME-23, ADR-0093 §2).
describe("calendar-day utilities", () => {
  it("shifts across month and year ends", () => {
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftDay("2028-03-01", -1)).toBe("2028-02-29");
  });

  it("validates real calendar dates only", () => {
    expect(isIsoDay("2026-12-27")).toBe(true);
    expect(isIsoDay("2026-02-30")).toBe(false);
    expect(isIsoDay("27-12-2026")).toBe(false);
    expect(isIsoDay("today")).toBe(false);
  });

  it("round-trips a DATE column value", () => {
    expect(dateToDay(dayToDate("2026-12-28"))).toBe("2026-12-28");
  });

  it("falls back to UTC for an unknown zone", () => {
    expect(safeTimeZone("Mars/Olympus")).toBe("UTC");
    expect(safeTimeZone(IST)).toBe(IST);
  });

  it("makes a DST day 23 or 25 hours long", () => {
    const spring = zonedDayBounds("2026-03-08", "America/New_York");
    expect((spring.end.getTime() - spring.start.getTime()) / 3_600_000).toBe(23);
    const autumn = zonedDayBounds("2026-11-01", "America/New_York");
    expect((autumn.end.getTime() - autumn.start.getTime()) / 3_600_000).toBe(25);
  });
});
