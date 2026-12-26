import { NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { MyDayService } from "@/features/my-day/services/my-day.service";
import { myDayDateSchema } from "@/features/my-day/validation/my-day.schemas";

// GET /api/my-day/{date} — my plan for `today` or a YYYY-MM-DD day (40_my_day,
// ADR-0093). Only ever the signed-in person's own plan (BR-12).

type Params = { params: Promise<{ date: string }> };

export async function GET(_request: Request, props: Params) {
  const { date } = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    return NextResponse.json(await MyDayService.day(actor, myDayDateSchema.parse(date)));
  });
}
