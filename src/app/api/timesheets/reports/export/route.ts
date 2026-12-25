import { NextRequest } from "next/server";
import { handleRoute } from "@/shared/lib/api";
import { requireActor } from "@/features/authentication/services/actor.service";
import { TimeReportService } from "@/features/timesheets/services/time-report.service";
import { csvResponse } from "@/features/timesheets/api/csv-response";
import { queryObject, timeReportExportQuerySchema } from "@/features/timesheets/validation/time-report.schemas";

// GET /api/timesheets/reports/export — Summary or Detailed CSV of the same
// query as the screen (36_time_reports v2 BR-15–BR-20). Over 100,000 rows is
// a 422 before any byte; every export is audited (TIME_EXPORTED).
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const actor = await requireActor();
    const query = timeReportExportQuerySchema.parse(queryObject(request.nextUrl.searchParams));
    return csvResponse(await TimeReportService.exportReport(actor, query));
  });
}
