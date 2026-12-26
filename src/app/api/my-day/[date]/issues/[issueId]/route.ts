import { NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { MyDayService } from "@/features/my-day/services/my-day.service";
import { myDayDateSchema } from "@/features/my-day/validation/my-day.schemas";

// GET /api/my-day/{date}/issues/{issueId} — is this issue in my plan that day?
// For the issue page's "Add to My Day" button (40_my_day UI).

type Params = { params: Promise<{ date: string; issueId: string }> };

export async function GET(_request: Request, props: Params) {
  const { date, issueId } = await props.params;
  return handleRoute(async () => {
    const actor = await requireActor();
    return NextResponse.json(await MyDayService.issueState(actor, myDayDateSchema.parse(date), issueId));
  });
}
