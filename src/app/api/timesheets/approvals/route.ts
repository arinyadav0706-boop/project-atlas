import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { TimesheetApprovalService } from "@/features/timesheets/services/timesheet-approval.service";
import { approvalQueueQuerySchema } from "@/features/timesheets/validation/timesheet.schemas";

// GET /api/timesheets/approvals — the approvals inbox: waiting for the
// caller's decision, or decided by them (ADR-0067 §5, ADR-0083 §3).
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const query = approvalQueueQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams.entries()));
    return NextResponse.json(await TimesheetApprovalService.queue(actor, query.limit, query));
  });
}
