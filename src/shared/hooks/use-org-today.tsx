"use client";

import { createContext, useContext, useMemo, useSyncExternalStore } from "react";
import { DEFAULT_ORG_TIME_ZONE, zonedDayString } from "@/shared/lib/org-day";

// Today on the organization's clock, in the browser (ADR-0095). The app layout
// reads the zone on the server and hands it down, so the server render and the
// browser compute the same day and hydration never disagrees. Not the
// browser's own zone: Calendar's Today and the work-log "not in the future"
// rule must name the same day for everyone in the organization.

const OrgTimeZoneContext = createContext<string>(DEFAULT_ORG_TIME_ZONE);

export function OrgTimeZoneProvider({ timeZone, children }: { timeZone: string; children: React.ReactNode }) {
  return <OrgTimeZoneContext.Provider value={timeZone}>{children}</OrgTimeZoneContext.Provider>;
}

/** The organization's IANA zone. */
export function useOrgTimeZone(): string {
  return useContext(OrgTimeZoneContext);
}

// A tab left open past midnight picks up the new day when it is looked at
// again.
function subscribe(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  window.addEventListener("focus", onChange);
  return () => {
    document.removeEventListener("visibilitychange", onChange);
    window.removeEventListener("focus", onChange);
  };
}

/** Today's date on the organization's clock, `YYYY-MM-DD`. */
export function useOrgTodayIso(): string {
  const timeZone = useOrgTimeZone();
  const read = () => zonedDayString(timeZone);
  return useSyncExternalStore(subscribe, read, read);
}

/** Today on the organization's clock, as that date's midnight UTC. */
export function useOrgToday(): Date {
  const key = useOrgTodayIso();
  return useMemo(() => new Date(`${key}T00:00:00.000Z`), [key]);
}
