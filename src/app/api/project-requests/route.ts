import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import {
  requireActor,
  requireMutationActor,
} from "@/features/authentication/services/actor.service";
import { ProjectRequestService } from "@/features/projects/services/project-request.service";
import {
  createProjectRequestSchema,
  projectRequestListQuerySchema,
} from "@/features/projects/validation/project-request.schemas";

// GET/POST /api/project-requests (03_projects BR-15–BR-22, ADR-0090).
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const query = projectRequestListQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams),
    );
    return NextResponse.json(await ProjectRequestService.list(actor, query));
  });
}

export async function POST(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const input = createProjectRequestSchema.parse(await request.json());
    return NextResponse.json(await ProjectRequestService.create(actor, input), { status: 201 });
  });
}
