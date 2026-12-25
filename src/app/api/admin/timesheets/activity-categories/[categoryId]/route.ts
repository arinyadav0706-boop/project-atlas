import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { TimesheetAdminService } from "@/features/timesheets/services/timesheet-admin.service";
import { categoryPatchSchema } from "@/features/timesheets/validation/timesheet-admin.schemas";

type Params = { params: Promise<{ categoryId: string }> };

export async function PATCH(request: NextRequest, props: Params) {
  const { categoryId } = await props.params;
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const patch = categoryPatchSchema.parse(await request.json());
    return NextResponse.json(await TimesheetAdminService.updateCategory(actor, categoryId, patch));
  });
}
