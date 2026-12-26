import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { WorkloadService } from "@/features/workload/services/workload.service";
import { workloadQuerySchema } from "@/features/workload/validation/workload.schemas";

// GET /api/workload?teamId=…|projectId=…&sprint=active — the caller's scopes +
// the selected one's rows/totals. Scope is resolved server-side (21_workload.md
// BR-8, BR-17); the query only selects among scopes the caller already has.
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const q = request.nextUrl.searchParams;
    const selection = workloadQuerySchema.parse({
      teamId: q.get("teamId") ?? undefined,
      projectId: q.get("projectId") ?? undefined,
      sprint: q.get("sprint") ?? undefined,
    });
    return NextResponse.json(await WorkloadService.getWorkload(actor, selection));
  });
}
