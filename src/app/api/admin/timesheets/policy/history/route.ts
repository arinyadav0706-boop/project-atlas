import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { TimesheetPolicyService } from "@/features/timesheets/services/timesheet-policy.service";
import { policyHistoryQuerySchema } from "@/features/timesheets/validation/timesheet-admin.schemas";

export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const query = policyHistoryQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    return NextResponse.json(await TimesheetPolicyService.history(actor, query));
  });
}
