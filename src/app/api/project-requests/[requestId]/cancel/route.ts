import { NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { ProjectRequestService } from "@/features/projects/services/project-request.service";

type Params = { params: Promise<{ requestId: string }> };

// POST /api/project-requests/{id}/cancel — the requester withdraws it (BR-18).
export async function POST(_request: Request, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    return NextResponse.json(await ProjectRequestService.cancel(actor, params.requestId));
  });
}
