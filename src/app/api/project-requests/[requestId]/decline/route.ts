import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { ProjectRequestService } from "@/features/projects/services/project-request.service";
import { declineProjectRequestSchema } from "@/features/projects/validation/project-request.schemas";

type Params = { params: Promise<{ requestId: string }> };

// POST /api/project-requests/{id}/decline — optional reason (BR-18).
export async function POST(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    // The body is optional: no reason is a plain decline.
    const body: unknown = await request.json().catch(() => ({}));
    const input = declineProjectRequestSchema.parse(body);
    return NextResponse.json(await ProjectRequestService.decline(actor, params.requestId, input));
  });
}
