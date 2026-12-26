import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { WorkloadService } from "@/features/workload/services/workload.service";
import {
  workloadUserParamsSchema,
  workloadUserQuerySchema,
} from "@/features/workload/validation/workload.schemas";

type Params = { params: Promise<{ userId: string }> };

// GET /api/workload/users/{userId}?projectId=&sprint=active — that person's
// open issues (drill-in), narrowed like the page it came from (BR-11).
// Scope-checked in the service: seeing a number never implies seeing the work.
export async function GET(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    const { userId } = workloadUserParamsSchema.parse(params);
    const q = request.nextUrl.searchParams;
    const selection = workloadUserQuerySchema.parse({
      projectId: q.get("projectId") ?? undefined,
      sprint: q.get("sprint") ?? undefined,
    });
    return NextResponse.json(await WorkloadService.getUserIssues(actor, userId, selection));
  });
}
