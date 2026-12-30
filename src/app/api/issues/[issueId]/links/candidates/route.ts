import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { DependencyService } from "@/features/dependencies/services/dependency.service";
import { linkCandidatesQuerySchema } from "@/features/dependencies/validation/dependency.schemas";

// GET /api/issues/{issueId}/links/candidates?q=&take= — the link row's search
// (27_dependencies BR-14, DEP-3).

type Params = { params: Promise<{ issueId: string }> };

export async function GET(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    const query = linkCandidatesQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    return NextResponse.json(await DependencyService.candidates(actor, params.issueId, query));
  });
}
