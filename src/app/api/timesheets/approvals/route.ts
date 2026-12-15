import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { TimesheetApprovalService } from "@/features/timesheets/services/timesheet-approval.service";
import { approvalQueueQuerySchema } from "@/features/timesheets/validation/timesheet.schemas";

// GET /api/timesheets/approvals — timesheets waiting for the caller's decision (ADR-0067 §5).
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const { limit } = approvalQueueQuerySchema.parse({
      limit: request.nextUrl.searchParams.get("limit") ?? undefined,
    });
    return NextResponse.json(await TimesheetApprovalService.queue(actor, limit));
  });
}
