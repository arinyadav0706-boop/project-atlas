import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { PeopleService } from "@/features/people/services/people.service";
import { peopleQuerySchema } from "@/features/people/validation/people.schemas";

// GET /api/people — the organization directory behind the person pickers (ADR-0101).
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const query = peopleQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    return NextResponse.json(await PeopleService.search(actor, query));
  });
}
