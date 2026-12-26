import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { MyDayService } from "@/features/my-day/services/my-day.service";
import { addMyDayItemSchema, myDayDateSchema } from "@/features/my-day/validation/my-day.schemas";

// POST /api/my-day/{date}/items — add an issue I can open to today's plan
// (40_my_day BR-3, BR-4). 201 when added, 200 when it was already there.

type Params = { params: Promise<{ date: string }> };

export async function POST(request: NextRequest, props: Params) {
  const { date } = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const day = myDayDateSchema.parse(date);
    const { issueId } = addMyDayItemSchema.parse(await request.json());
    const result = await MyDayService.add(actor, day, issueId);
    return NextResponse.json(result.day, { status: result.created ? 201 : 200 });
  });
}
