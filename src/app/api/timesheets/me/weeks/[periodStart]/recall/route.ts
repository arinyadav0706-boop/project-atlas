import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { TimesheetService } from "@/features/timesheets/services/timesheet.service";
import { isoDateSchema, submitSchema } from "@/features/timesheets/validation/timesheet.schemas";

type Params = { params: Promise<{ periodStart: string }> };

// POST …/recall — SUBMITTED → DRAFT for the owner until approved (37 BR-25a);
// 409 once approved, locked, or changed since the owner looked.
export async function POST(request: NextRequest, props: Params) {
  const params = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const periodStart = isoDateSchema.parse(params.periodStart);
    // Same body as submit: the version the owner saw.
    const { expectedVersion } = submitSchema.parse(await request.json());
    return NextResponse.json(await TimesheetService.recall(actor, periodStart, expectedVersion));
  });
}
