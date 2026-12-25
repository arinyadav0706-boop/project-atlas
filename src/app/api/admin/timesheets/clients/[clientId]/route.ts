import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { TimesheetAdminService } from "@/features/timesheets/services/timesheet-admin.service";
import { clientPatchSchema } from "@/features/timesheets/validation/timesheet-admin.schemas";

type Params = { params: Promise<{ clientId: string }> };

export async function PATCH(request: NextRequest, props: Params) {
  const { clientId } = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const patch = clientPatchSchema.parse(await request.json());
    return NextResponse.json(await TimesheetAdminService.updateClient(actor, clientId, patch));
  });
}
