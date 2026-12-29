import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { IssueService } from "@/features/issues/services/issue.service";
import { epicListQuerySchema } from "@/features/issues/validation/epic-list.schemas";

type Params = { params: Promise<{ projectId: string }> };

// GET /api/projects/{projectId}/epics?q=&take=&ids= — a page of the project's
// epics for the epic pickers and the Epic filters (ADR-0026, PERF-30). Any org
// member who can see the project can read it.
export async function GET(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    const query = epicListQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    return NextResponse.json(await IssueService.listEpics(actor, params.projectId, query));
  });
}
