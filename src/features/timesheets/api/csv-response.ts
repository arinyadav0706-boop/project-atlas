import { NextResponse } from "next/server";
import type { CsvFile } from "@/features/timesheets/services/time-report.service";

// A CSV download (36_time_reports v2 BR-18). The body is a stream the service
// built after every check passed, so errors never arrive half-way through a
// file; `no-store` keeps people's time out of shared caches.
export function csvResponse(file: CsvFile): NextResponse {
  return new NextResponse(file.body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file.filename}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
