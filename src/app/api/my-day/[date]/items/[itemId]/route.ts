import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { MyDayService } from "@/features/my-day/services/my-day.service";
import { myDayDateSchema, tickMyDayItemSchema } from "@/features/my-day/validation/my-day.schemas";

// /api/my-day/{date}/items/{itemId} — tick or untick (BR-6, with the Done
// offer of BR-7), or remove (BR-8). Another person's item reads as 404.

type Params = { params: Promise<{ date: string; itemId: string }> };

export async function PATCH(request: NextRequest, props: Params) {
  const { date, itemId } = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const day = myDayDateSchema.parse(date);
    const { done } = tickMyDayItemSchema.parse(await request.json());
    return NextResponse.json(await MyDayService.tick(actor, day, itemId, done));
  });
}

export async function DELETE(_request: NextRequest, props: Params) {
  const { date, itemId } = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    return NextResponse.json(await MyDayService.remove(actor, myDayDateSchema.parse(date), itemId));
  });
}
