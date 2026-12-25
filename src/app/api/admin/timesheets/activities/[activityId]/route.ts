import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { TimesheetAdminService } from "@/features/timesheets/services/timesheet-admin.service";
import { activityPatchSchema } from "@/features/timesheets/validation/timesheet-admin.schemas";

type Params = { params: Promise<{ activityId: string }> };

export async function PATCH(request: NextRequest, props: Params) {
  const { activityId } = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const patch = activityPatchSchema.parse(await request.json());
    return NextResponse.json(await TimesheetAdminService.updateActivity(actor, activityId, patch));
  });
}
