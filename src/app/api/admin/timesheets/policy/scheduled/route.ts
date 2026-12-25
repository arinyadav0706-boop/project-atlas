import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { TimesheetPolicyService } from "@/features/timesheets/services/timesheet-policy.service";
import { policyChangeSchema } from "@/features/timesheets/validation/timesheet-admin.schemas";

// Create or replace the one scheduled change, or cancel it (39 BR-19).
export async function PUT(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const input = policyChangeSchema.parse(await request.json());
    return NextResponse.json(await TimesheetPolicyService.schedule(actor, input));
  });
}

export async function DELETE() {
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    return NextResponse.json(await TimesheetPolicyService.cancel(actor));
  });
}
