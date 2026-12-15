export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { TeamService } from "@/features/teams/services/team.service";
import { PageShell } from "@/shared/components/ui/page-shell";
import {
  MyTeamHeader,
  MyTeamNotice,
  MyTeamView,
} from "@/features/teams/components/my-team-view";

export default async function MyTeamPage() {
  const actor = await getActor();
  if (!actor) redirect("/sign-in");
  const { manages, reports } = await TeamService.getMyTeam(actor);

  return (
    <PageShell>
      <MyTeamHeader />
      {!manages ? (
        <MyTeamNotice
          title="You don't manage a team yet"
          body="An admin can assign you as a team manager, and your reports will appear here."
        />
      ) : reports.length === 0 ? (
        <MyTeamNotice
          title="Your team has no members yet"
          body="Add people to the team in Admin → Teams and they will appear here."
        />
      ) : (
        <MyTeamView reports={reports} />
      )}
    </PageShell>
  );
}
