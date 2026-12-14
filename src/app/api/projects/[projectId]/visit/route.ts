import { NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { RecentItemService } from "@/features/home/services/recent-item.service";

type Params = { params: Promise<{ projectId: string }> };

// POST /api/projects/{id}/visit — the caller opened this project (02_home BR-5).
export async function POST(_request: Request, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    await RecentItemService.recordProjectVisit(actor, params.projectId);
    return new NextResponse(null, { status: 204 });
  });
}
