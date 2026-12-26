"use client";

import { SessionProvider } from "next-auth/react";
import { BreadcrumbProvider } from "@/shared/components/app-shell/breadcrumb";
import { TopBarSlotProvider } from "@/shared/components/app-shell/top-bar-slot";
import { OrgTimeZoneProvider } from "@/shared/hooks/use-org-today";

// Client-side session context for the authenticated app shell. It lets the
// Profile screen call useSession().update({}) after a save so the top-bar name and
// avatar refresh without a re-login (ADR-0027). The session strategy is JWT, so
// the provider fetches the current session from the Auth.js session endpoint.
// The organization's time zone rides along so every client "today" is the
// organization's (ADR-0095).
export function AppProviders({ children, timeZone }: { children: React.ReactNode; timeZone: string }) {
  return (
    <SessionProvider>
      <OrgTimeZoneProvider timeZone={timeZone}>
        <BreadcrumbProvider>
          <TopBarSlotProvider>{children}</TopBarSlotProvider>
        </BreadcrumbProvider>
      </OrgTimeZoneProvider>
    </SessionProvider>
  );
}
