import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { TimeReportService } from "@/features/timesheets/services/time-report.service";
import { queryObject, timeReportItemsQuerySchema } from "@/features/timesheets/validation/time-report.schemas";

// GET /api/timesheets/reports/items — a person's work items for the
// drill-down, 25 at a time (36_time_reports v2 BR-9).
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const query = timeReportItemsQuerySchema.parse(queryObject(request.nextUrl.searchParams));
    return NextResponse.json(await TimeReportService.items(actor, query));
  });
}
