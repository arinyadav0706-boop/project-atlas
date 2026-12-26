import { redirect } from "next/navigation";
import { getSession, getActor } from "@/features/authentication/services/actor.service";
import { FeatureFlagService } from "@/features/admin/services/feature-flag.service";
import { TeamService } from "@/features/teams/services/team.service";
import { WorkloadService } from "@/features/workload/services/workload.service";
import { Sidebar } from "@/shared/components/app-shell/sidebar";
import { TopBar } from "@/shared/components/app-shell/top-bar";
import { RouteFont } from "@/shared/components/app-shell/route-font";
import { orgTimeZone } from "@/shared/lib/org-day.server";
import { AppProviders } from "./providers";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // getSession fails closed (returns null on error) and is request-cached, so
  // the layout and the page it wraps share a single JWT verification.
  const session = await getSession();
  // getActor re-reads live account state (F2, ADR-0029), so a deactivated user
  // is bounced here mid-session, not only when their JWT expires.
  const actor = await getActor();
  if (!session || !actor) {
    redirect("/sign-in");
  }

  // The command palette is gated by a feature flag (ADR-0023) — evaluated
  // server-side here (flags are never a client boundary) and passed down. This
  // is the end-to-end proof that the flag platform gates real features.
  const [searchEnabled, managesTeam, hasWorkload, timeZone] = await Promise.all([
    FeatureFlagService.isEnabled(actor, "platform.commandPalette"),
    TeamService.managesAnyTeam(actor),
    WorkloadService.hasScope(actor),
    orgTimeZone(actor.organizationId),
  ]);

  return (
    <AppProviders timeZone={timeZone}>
      {/* The sidebar comes first on every page; this lets a keyboard user pass it. */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-20 focus:top-3 focus:z-50 focus:rounded-full focus:bg-surface focus:px-4 focus:py-2 focus:text-control focus:font-medium focus:text-accent focus:shadow-pop focus:outline-none focus:ring-2 focus:ring-focus"
      >
        Skip to content
      </a>
      <RouteFont className="flex h-screen">
        <Sidebar
          isOrgAdmin={actor.orgRole === "ADMIN"}
          managesTeam={managesTeam}
          hasWorkloadScope={hasWorkload}
          user={{
            name: session.user.name ?? session.user.email ?? "User",
            email: session.user.email ?? "",
            image: session.user.image,
          }}
        />
        {/* `min-w-0`/`min-h-0`: a flex child defaults to min-size:auto, so it
            refuses to shrink below its content and the column grows past
            h-screen. That put a SECOND scrollbar on the document — the window
            scrolled the whole shell while <main> scrolled its own content, and
            the top bar slid away with it. Measured, not guessed:
            documentElement.scrollHeight was 955 against a 900px viewport. */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <TopBar
            userName={session.user.name ?? session.user.email ?? "User"}
            userImage={session.user.image}
            searchEnabled={searchEnabled}
          />
          {/* `relative`: hidden screen-reader text is positioned absolutely, and
              would otherwise escape this scroll area and stretch the page. */}
          <main
            id="main"
            tabIndex={-1}
            className="relative min-h-0 flex-1 overflow-y-auto bg-canvas p-6 focus:outline-none"
          >
            {children}
          </main>
        </div>
      </RouteFont>
    </AppProviders>
  );
}
