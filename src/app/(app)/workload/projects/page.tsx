export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { loadPageData } from "@/shared/lib/load-page-data";
import { WorkloadService } from "@/features/workload/services/workload.service";
import { ProjectBalanceTable } from "@/features/workload/components/project-balance-table";
import { teamLabel } from "@/features/workload/lib/team-label";
import { WorkloadDetailShell } from "@/features/workload/components/workload-detail-shell";

// Every project this team has open work in — the complete list the dashboard
// card shows the top five of.
//
// This route exists because of how the numbers grow: four projects fit in a
// card, thirty do not, and a manager whose team spans the org still needs to
// see all thirty. Truncating on the dashboard and holding the full ranking here
// keeps the summary readable without hiding anything.
export default async function WorkloadProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ teamId?: string }>;
}) {
  const actor = await getActor();
  if (!actor) redirect("/sign-in");

  const { teamId } = await searchParams;
  const data = await loadPageData(() => WorkloadService.getWorkload(actor, teamId));

  const team = data.teams.find((t) => t.id === data.selectedTeamId);
  const backHref = `/workload${data.selectedTeamId ? `?teamId=${data.selectedTeamId}` : ""}`;

  return (
    <WorkloadDetailShell
      icon="layers:fill=1"
      title="Project balance"
      subtitle="Every project the team has open work in, most remaining first."
      teamName={team ? teamLabel(team) : undefined}
      backHref={backHref}
    >
      <ProjectBalanceTable projects={data.projects} teamId={data.selectedTeamId} />
    </WorkloadDetailShell>
  );
}
