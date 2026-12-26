import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { MyDayService } from "@/features/my-day/services/my-day.service";
import { myDayDateSchema, reorderMyDaySchema } from "@/features/my-day/validation/my-day.schemas";

// PUT /api/my-day/{date}/order — today's visible items in their new order,
// each once (40_my_day BR-5).

type Params = { params: Promise<{ date: string }> };

export async function PUT(request: NextRequest, props: Params) {
  const { date } = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const day = myDayDateSchema.parse(date);
    const { itemIds } = reorderMyDaySchema.parse(await request.json());
    return NextResponse.json(await MyDayService.reorder(actor, day, itemIds));
  });
}
