// A decision elsewhere changes this list — never serve it stale.
export const dynamic = "force-dynamic";

import { notFound, redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { TimesheetApprovalService } from "@/features/timesheets/services/timesheet-approval.service";
import { TimesheetsHeader } from "@/features/timesheets/components/timesheets-tabs";
import { ApprovalsInbox, type InboxFilters } from "@/features/timesheets/components/approvals-inbox";
import { approvalQueueQuerySchema } from "@/features/timesheets/validation/timesheet.schemas";

// The approvals inbox, Stitch 29 / 29e / 29f (38_timesheet_approvals BR-9–BR-13):
//   /timesheets/approvals                      → waiting for my decision
//   /timesheets/approvals?view=decided         → what I decided
//   …&week=YYYY-MM-DD&person=<userId>          → narrowed
//   …&flag=late|resubmitted                    → a KPI tile's filter (waiting)
// For org admins and anyone who holds or held an approval slot (BR-21).
export default async function ApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await getActor();
  if (!actor) redirect("/sign-in");
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

  const access = await TimesheetApprovalService.tabs(actor);
  if (access.approvals === null) notFound();

  const view = one(params.view) === "decided" ? "decided" : "waiting";
  const parsed = approvalQueueQuerySchema.safeParse({
    view,
    periodStart: one(params.week) || undefined,
    userId: one(params.person) || undefined,
    flag: view === "waiting" ? one(params.flag) || undefined : undefined,
    // Waiting reads a page wide enough for most inboxes; Decided pages by 25.
    limit: view === "waiting" ? 50 : 25,
  });
  // A malformed filter opens the plain list rather than an error page.
  const query = parsed.success ? parsed.data : approvalQueueQuerySchema.parse({ view, limit: view === "waiting" ? 50 : 25 });
  const data = await TimesheetApprovalService.queue(actor, query.limit, query);

  const filters: InboxFilters = { view, week: query.periodStart ?? "", person: query.userId ?? "", flag: query.flag ?? "" };
  return (
    <div className="-my-1 flex flex-col gap-4">
      <TimesheetsHeader active="approvals" access={access} />
      <ApprovalsInbox data={data} filters={filters} waiting={access.approvals} />
    </div>
  );
}
