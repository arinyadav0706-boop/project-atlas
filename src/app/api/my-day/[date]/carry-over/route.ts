import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { MyDayService } from "@/features/my-day/services/my-day.service";
import { ValidationError } from "@/shared/lib/errors";
import { carryOverSchema, myDayDateSchema } from "@/features/my-day/validation/my-day.schemas";

// POST /api/my-day/{date}/carry-over — the unfinished items of my last plan,
// or the named ones among them, onto today's (40_my_day BR-11). The body is
// optional: none means all of them.

async function optionalJson(request: NextRequest): Promise<unknown> {
  const text = await request.text();
  if (text.trim() === "") return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ValidationError("The request body must be JSON.");
  }
}

type Params = { params: Promise<{ date: string }> };

export async function POST(request: NextRequest, props: Params) {
  const { date } = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const day = myDayDateSchema.parse(date);
    const { issueIds } = carryOverSchema.parse(await optionalJson(request));
    return NextResponse.json(await MyDayService.carryOver(actor, day, issueIds));
  });
}
