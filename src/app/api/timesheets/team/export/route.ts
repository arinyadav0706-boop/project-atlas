import { NextRequest } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { TimeReportService } from "@/features/timesheets/services/time-report.service";
import { csvResponse } from "@/features/timesheets/api/csv-response";
import { teamWeekQuerySchema } from "@/features/timesheets/validation/timesheet.schemas";
import { queryObject } from "@/features/timesheets/validation/time-report.schemas";

// GET /api/timesheets/team/export — the Team tab's week as CSV, every page
// (36_time_reports v2 BR-16). Same scope as the tab; audited.
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const query = teamWeekQuerySchema.parse(queryObject(request.nextUrl.searchParams));
    return csvResponse(await TimeReportService.exportTeamWeek(actor, query));
  });
}
