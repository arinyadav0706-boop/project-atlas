import { NextRequest, NextResponse } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { TimeReportService } from "@/features/timesheets/services/time-report.service";
import { queryObject, timeReportQuerySchema } from "@/features/timesheets/validation/time-report.schemas";

// GET /api/timesheets/reports — totals, chart and grouped table for the
// caller's scope (36_time_reports v2 §4, ADR-0085). Out of scope is 404.
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const query = timeReportQuerySchema.parse(queryObject(request.nextUrl.searchParams));
    return NextResponse.json(await TimeReportService.report(actor, query));
  });
}
