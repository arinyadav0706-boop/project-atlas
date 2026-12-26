// People's time changes all day — never serve a report stale.
export const dynamic = "force-dynamic";

import { notFound, redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { TimesheetApprovalService } from "@/features/timesheets/services/timesheet-approval.service";
import { TimeReportService } from "@/features/timesheets/services/time-report.service";
import { TimeReportsView } from "@/features/timesheets/components/time-reports-view";
import { timeReportQuerySchema, type TimeReportQuery } from "@/features/timesheets/validation/time-report.schemas";
import { NotFoundError } from "@/shared/lib/errors";

// Time reports, Stitch 31–31f (36_time_reports v2 §5, ADR-0085):
//   /timesheets/reports?from=&to=&scope=me|team|everyone|person&teamId=&userId=
//     &counts=all|approved&groupBy=person|project|activity|client
//     &projectId=&activityId=&clientId=&page=&limit=&back=
// Everyone has this tab (their own time at least); anything outside the
// caller's scope is a 404 (BR-13). A range over 366 days is refused with the
// reason and the default period shown instead (BR-1).
export default async function TimeReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await getActor();
  if (!actor) redirect("/sign-in");
  const raw = await searchParams;
  const params: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    const one = Array.isArray(v) ? v[0] : v;
    if (one) params[k] = one;
  }
  const back = params.back ?? null;
  delete params.back;

  const parsed = timeReportQuerySchema.safeParse(params);
  let rangeError: string | null = null;
  let query: TimeReportQuery;
  if (parsed.success) {
    query = parsed.data;
  } else {
    const range = parsed.error.issues.find((i) => i.path[0] === "to" || i.path[0] === "from");
    rangeError = range ? range.message : null;
    const rest = Object.fromEntries(Object.entries(params).filter(([k]) => k !== "from" && k !== "to"));
    const fallback = timeReportQuerySchema.safeParse(range ? rest : {});
    query = fallback.success ? fallback.data : timeReportQuerySchema.parse({});
  }

  const notFoundToNull = (error: unknown) => {
    if (error instanceof NotFoundError) return null;
    throw error;
  };
  const [report, access] = await Promise.all([
    TimeReportService.report(actor, query).catch(notFoundToNull),
    TimesheetApprovalService.tabs(actor),
  ]);
  if (!report) notFound();

  const items =
    report.scope.kind === "person" && report.scope.userId
      ? await TimeReportService.items(actor, {
          userId: report.scope.userId,
          from: report.period.from,
          to: report.period.to,
          counts: report.counts,
          projectId: report.filters.project?.id,
          activityId: report.filters.activity?.id,
          clientId: report.filters.client?.id,
          limit: 25,
        })
      : null;

  return (
    <TimeReportsView
      key={JSON.stringify(query)}
      report={report}
      access={access}
      items={items}
      back={back && items ? back : null}
      backLabel={back && items ? await TimeReportService.backLabel(actor, back) : null}
      rangeError={rangeError}
    />
  );
}
