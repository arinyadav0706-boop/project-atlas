import { NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { TimesheetPolicyService } from "@/features/timesheets/services/timesheet-policy.service";

// The policy in force, the scheduled change and the live counts (39 BR-18).
export async function GET() {
  return handleRoute(async () => {
    const actor = await requireActor();
    return NextResponse.json(await TimesheetPolicyService.view(actor));
  });
}
