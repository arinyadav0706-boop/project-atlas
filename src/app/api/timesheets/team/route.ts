import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { TimesheetTeamService } from "@/features/timesheets/services/timesheet-team.service";
import { teamWeekQuerySchema } from "@/features/timesheets/validation/timesheet.schemas";

// GET /api/timesheets/team — one period for the people the caller may see
// (38_timesheet_approvals BR-14–BR-19, ADR-0083 §4). 404 for an empty scope.
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const query = teamWeekQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams.entries()));
    return NextResponse.json(await TimesheetTeamService.week(actor, query));
  });
}
