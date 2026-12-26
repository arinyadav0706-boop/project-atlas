import { cache } from "react";
import { OrgDayRepository } from "@/shared/lib/org-day.repository";
import { zoneInForce, zonedToday, zonedWeekStart, zonedDayString, type IsoDay } from "@/shared/lib/org-day";

// The server half of ADR-0095: the organization's zone, read once per request.
//
// Per request and no longer: React's cache() shares one read between a page,
// its layout and every section rendered with them, and a policy change is seen
// by the next request. A cross-request cache would save one indexed read of a
// few rows and cost a stale "today" for its lifetime.

const policyZones = cache((organizationId: string) => OrgDayRepository.policyZones(organizationId));

/** The organization's IANA zone at `now`; UTC when it has no timesheet policy. */
export async function orgTimeZone(organizationId: string, now: Date = new Date()): Promise<string> {
  return zoneInForce(await policyZones(organizationId), now);
}

/** Today on the organization's clock, as that date's midnight UTC. */
export async function orgToday(organizationId: string, now: Date = new Date()): Promise<Date> {
  return zonedToday(await orgTimeZone(organizationId, now), now);
}

export interface OrgClock {
  timeZone: string;
  /** The instant the clock was read. */
  now: Date;
  /** Today's date, midnight UTC. */
  today: Date;
  todayIso: IsoDay;
  /** This week's Monday, midnight UTC. */
  weekStart: Date;
}

/**
 * An issue filter with `today` and `timeZone` set to the organization's
 * (ADR-0095), so its "overdue", "today", "this week" and completion days are
 * the org's.
 */
export async function withOrgToday<T extends object>(
  organizationId: string,
  filter: T,
): Promise<T & { today: IsoDay; timeZone: string }> {
  const timeZone = await orgTimeZone(organizationId);
  return { ...filter, today: zonedDayString(timeZone), timeZone };
}

/** Everything a service needs to answer "today" and "this week" in one read. */
export async function orgClock(organizationId: string, now: Date = new Date()): Promise<OrgClock> {
  const timeZone = await orgTimeZone(organizationId, now);
  return {
    timeZone,
    now,
    today: zonedToday(timeZone, now),
    todayIso: zonedDayString(timeZone, now),
    weekStart: zonedWeekStart(timeZone, now),
  };
}
