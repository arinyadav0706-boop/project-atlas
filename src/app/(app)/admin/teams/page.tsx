// Admin is a live control plane — never serve a stale team list.
export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { AdminCapability, hasCapability } from "@/features/admin/authz/capabilities";
import { TeamService } from "@/features/teams/services/team.service";
import { TeamsView } from "@/features/teams/components/teams-view";
import { NotFoundError } from "@/shared/lib/errors";
import type { TeamDetailDto } from "@/features/teams/types/team.types";

export default async function AdminTeamsPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const team = (await props.searchParams).team;
  const actor = await getActor();
  if (!actor || !hasCapability(actor, AdminCapability.MANAGE_TEAMS)) notFound();

  // The first page; the rest are read as they're asked for (20_teams BR-12).
  // `?team=` is read by id, whichever page it is on; an unknown id opens
  // nothing (BR-9).
  const [initial, initialTeam] = await Promise.all([
    TeamService.page(actor),
    typeof team === "string" && team
      ? TeamService.getDetail(actor, team).catch((error: unknown): TeamDetailDto | null => {
          if (error instanceof NotFoundError) return null;
          throw error;
        })
      : Promise.resolve(null),
  ]);

  return <TeamsView initial={initial} initialTeam={initialTeam} />;
}
