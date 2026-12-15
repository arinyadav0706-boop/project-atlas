import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireMutationActor } from "@/features/authentication/services/actor.service";
import { TimesheetApprovalService } from "@/features/timesheets/services/timesheet-approval.service";
import { approveManySchema } from "@/features/timesheets/validation/timesheet.schemas";

// POST /api/timesheets/approvals/approve — approve several, each on its own (ADR-0067 §5).
export async function POST(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireMutationActor();
    const { items } = approveManySchema.parse(await request.json());
    return NextResponse.json(await TimesheetApprovalService.approveMany(actor, items));
  });
}
