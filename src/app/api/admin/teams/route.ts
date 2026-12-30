import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import {
  requireActor,
  requireMutationActor,
} from "@/features/authentication/services/actor.service";
import { TeamService } from "@/features/teams/services/team.service";
import { createTeamSchema, teamListQuerySchema } from "@/features/teams/validation/team.schemas";

// GET /api/admin/teams?q=&page=&pageSize=&collapsed= — a page of the teams
// tree, or of a search's matches (20_teams BR-12, MANAGE_TEAMS).
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const query = teamListQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    return NextResponse.json(await TeamService.page(actor, query));
  });
}

// POST /api/admin/teams — create a team.
export async function POST(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const input = createTeamSchema.parse(await request.json());
    return NextResponse.json(await TeamService.create(actor, input), { status: 201 });
  });
}
