import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { WorkloadService } from "@/features/workload/services/workload.service";
import {
  workloadCellQuerySchema,
  workloadUserParamsSchema,
} from "@/features/workload/validation/workload.schemas";

type Params = { params: Promise<{ userId: string }> };

// GET /api/workload/users/{userId}/issues?week=…&teamId=|projectId=&sprint=active&cursor=
// — the issues behind one By week grid cell, or the person's Total
// (21_workload BR-22, BR-23). Scope and the management-view audit are the
// drill-in's, in the service.
export async function GET(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    const { userId } = workloadUserParamsSchema.parse(params);
    const q = request.nextUrl.searchParams;
    const query = workloadCellQuerySchema.parse({
      week: q.get("week") ?? undefined,
      teamId: q.get("teamId") ?? undefined,
      projectId: q.get("projectId") ?? undefined,
      sprint: q.get("sprint") ?? undefined,
      cursor: q.get("cursor") ?? undefined,
    });
    return NextResponse.json(await WorkloadService.getCellIssues(actor, userId, query));
  });
}
