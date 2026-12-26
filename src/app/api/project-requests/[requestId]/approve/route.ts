import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { ProjectRequestService } from "@/features/projects/services/project-request.service";
import { approveProjectRequestSchema } from "@/features/projects/validation/project-request.schemas";

type Params = { params: Promise<{ requestId: string }> };

// POST /api/project-requests/{id}/approve — creates the project, requester as LEAD (BR-19).
export async function POST(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const input = approveProjectRequestSchema.parse(await request.json());
    const project = await ProjectRequestService.approve(actor, params.requestId, input);
    return NextResponse.json(project, { status: 201 });
  });
}
