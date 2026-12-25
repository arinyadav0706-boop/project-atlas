import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { TimesheetAdminService } from "@/features/timesheets/services/timesheet-admin.service";
import { categoryInputSchema } from "@/features/timesheets/validation/timesheet-admin.schemas";

export async function POST(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const input = categoryInputSchema.parse(await request.json());
    return NextResponse.json(await TimesheetAdminService.createCategory(actor, input), { status: 201 });
  });
}
