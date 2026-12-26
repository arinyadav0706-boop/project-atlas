"use client";

import { createContext, useCallback, useContext } from "react";
import { useRouter } from "next/navigation";

// How an issue's sections ask for fresh data after a write. On the issue page
// the data comes from the server render, so it is router.refresh(). In the
// drawer it was fetched on the client, so the drawer refetches it as well as
// refreshing the page behind (a board card shows the new status too).

type Refresh = () => Promise<void>;

const RefreshContext = createContext<Refresh | null>(null);

export function IssueRefreshProvider({
  refresh,
  children,
}: {
  refresh: Refresh;
  children: React.ReactNode;
}) {
  return <RefreshContext.Provider value={refresh}>{children}</RefreshContext.Provider>;
}

// Fired after every refresh, so a section that reads on the client (Activity)
// picks up writes that don't change the issue's version: a comment, a log, a
// file (audit I-8). One issue is open at a time, so it carries no id.
export const ISSUE_REFRESHED = "eagles:issue-refreshed";

export function useIssueRefresh(): Refresh {
  const router = useRouter();
  const provided = useContext(RefreshContext);
  return useCallback(async () => {
    if (provided) await provided();
    else router.refresh();
    window.dispatchEvent(new Event(ISSUE_REFRESHED));
  }, [provided, router]);
}
