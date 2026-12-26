// Same liveness rule as the dashboard it drills into.
export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { loadPageData } from "@/shared/lib/load-page-data";
import { WorkloadService } from "@/features/workload/services/workload.service";
import { PeopleSection } from "@/features/workload/components/people-section";
import { scopeLabel } from "@/features/workload/lib/team-label";
import { workloadQuery, withWorkloadQuery } from "@/features/workload/lib/workload-query";
import { workloadQueryFromSearchParams } from "@/features/workload/validation/workload.schemas";

// Everyone on the team, with the per-person drill-in (BR-11).
//
// `teamId` is a search param rather than client state because this route is
// linked INTO from the dashboard — the link has to carry which team it meant,
// or a manager of three teams lands on whichever one the service picks by
// default. `person` deep-links a single row open.
export default async function WorkloadPeoplePage({
  searchParams,
}: {
  searchParams: Promise<{ teamId?: string; projectId?: string; sprint?: string; person?: string }>;
}) {
  const actor = await getActor();
  if (!actor) redirect("/sign-in");

  const params = await searchParams;
  const { person } = params;
  // An unscoped or cross-org teamId throws NotFoundError in the service; this
  // turns it into a 404 rather than a 500 (BR-9).
  const data = await loadPageData(() =>
    WorkloadService.getWorkload(actor, workloadQueryFromSearchParams(params)),
  );

  const query = workloadQuery({
    teamId: data.selectedTeamId,
    projectId: data.selectedProjectId,
    sprint: data.sprint,
  });

  return (
    <PeopleSection
      rows={data.rows}
      focusUserId={person}
      teamName={scopeLabel(data)}
      backHref={withWorkloadQuery("/workload", query)}
      projectId={data.selectedProjectId}
      sprint={data.sprint}
    />
  );
}
