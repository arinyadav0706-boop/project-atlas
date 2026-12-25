import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { TimesheetAdminService } from "@/features/timesheets/services/timesheet-admin.service";
import { clientPickerQuerySchema } from "@/features/timesheets/validation/timesheet-admin.schemas";

// Any member: active clients for a row or a project (39 BR-16), at most 20.
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const { q } = clientPickerQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    return NextResponse.json({ items: await TimesheetAdminService.clientOptions(actor, q) });
  });
}
