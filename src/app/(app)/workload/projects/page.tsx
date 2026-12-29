export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { loadPageData } from "@/shared/lib/load-page-data";
import { WorkloadService } from "@/features/workload/services/workload.service";
import { ProjectBalanceTable } from "@/features/workload/components/project-balance-table";
import { scopeLabel } from "@/features/workload/lib/team-label";
import { workloadQuery, withWorkloadQuery } from "@/features/workload/lib/workload-query";
import { workloadQueryFromSearchParams } from "@/features/workload/validation/workload.schemas";
import { WorkloadDetailShell } from "@/features/workload/components/workload-detail-shell";
import * as ms from "@/shared/components/icons/material-symbols.generated";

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
  searchParams: Promise<{ teamId?: string; projectId?: string; sprint?: string }>;
}) {
  const actor = await getActor();
  if (!actor) redirect("/sign-in");

  const data = await loadPageData(async () =>
    WorkloadService.getWorkload(actor, workloadQueryFromSearchParams(await searchParams)),
  );
  const backHref = withWorkloadQuery(
    "/workload",
    workloadQuery({ teamId: data.selectedTeamId, projectId: data.selectedProjectId, sprint: data.sprint }),
  );

  return (
    <WorkloadDetailShell
      icon={ms.layers_fill1}
      title="Project balance"
      subtitle="Every project the team has open work in, most remaining first."
      teamName={scopeLabel(data)}
      backHref={backHref}
    >
      <ProjectBalanceTable projects={data.projects} teamId={data.selectedTeamId} />
    </WorkloadDetailShell>
  );
}
