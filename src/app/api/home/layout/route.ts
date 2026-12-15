import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor, requireMutationActor } from "@/features/authentication/services/actor.service";
import { HomeLayoutService } from "@/features/home/services/home-layout.service";
import { homeLayoutSchema } from "@/features/home/validation/home-layout.schemas";

// /api/home/layout — my own Home layout (ADR-0068, 02_home BR-26).

export async function GET() {
  return handleRoute(async () => {
    const actor = await requireActor();
    return NextResponse.json(await HomeLayoutService.get(actor));
  });
}

export async function PUT(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const input = homeLayoutSchema.parse(await request.json());
    return NextResponse.json(await HomeLayoutService.save(actor, input));
  });
}

export async function DELETE() {
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    await HomeLayoutService.reset(actor);
    return new NextResponse(null, { status: 204 });
  });
}
