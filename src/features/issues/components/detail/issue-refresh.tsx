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

export function useIssueRefresh(): Refresh {
  const router = useRouter();
  const provided = useContext(RefreshContext);
  const routerRefresh = useCallback(async () => router.refresh(), [router]);
  return provided ?? routerRefresh;
}
