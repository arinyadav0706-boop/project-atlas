import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { TeamService } from "@/features/teams/services/team.service";
import { teamParentOptionsQuerySchema } from "@/features/teams/validation/team.schemas";

// GET /api/admin/teams/parent-options?teamId=&q=&take=&ids= — the Parent team
// picker's page, without the team's own subtree (20_teams BR-4, BR-12).
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const query = teamParentOptionsQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    return NextResponse.json(await TeamService.parentOptions(actor, query));
  });
}
