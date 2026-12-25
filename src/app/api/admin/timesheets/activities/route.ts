import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor, requireMutationActor } from "@/features/authentication/services/actor.service";
import { TimesheetAdminService } from "@/features/timesheets/services/timesheet-admin.service";
import { activityInputSchema } from "@/features/timesheets/validation/timesheet-admin.schemas";

// Admin → Timesheets → Activities (39 §4). MANAGE_TIMESHEETS is checked in
// the service.
export async function GET() {
  return handleRoute(async () => {
    const actor = await requireActor();
    return NextResponse.json(await TimesheetAdminService.activities(actor));
  });
}

export async function POST(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const input = activityInputSchema.parse(await request.json());
    return NextResponse.json(await TimesheetAdminService.createActivity(actor, input), { status: 201 });
  });
}
