import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { WorkloadService } from "@/features/workload/services/workload.service";
import { workloadColumnQuerySchema } from "@/features/workload/validation/workload.schemas";

// GET /api/workload/issues?week=…&teamId=|projectId=&sprint=active&cursor=
// — the issues behind one Total-row figure of the By week grid, across its
// people (21_workload BR-23). Scope is checked in the service; a roll-up, so
// not audited (ADR-0096 §4).
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const q = request.nextUrl.searchParams;
    const query = workloadColumnQuerySchema.parse({
      week: q.get("week") ?? undefined,
      teamId: q.get("teamId") ?? undefined,
      projectId: q.get("projectId") ?? undefined,
      sprint: q.get("sprint") ?? undefined,
      cursor: q.get("cursor") ?? undefined,
    });
    return NextResponse.json(await WorkloadService.getColumnIssues(actor, query));
  });
}
