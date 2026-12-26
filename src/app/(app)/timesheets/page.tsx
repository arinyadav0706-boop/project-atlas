// Hours change with every save — never serve the week stale.
export const dynamic = "force-dynamic";

import { notFound, redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { ProjectService } from "@/features/projects/services/project.service";
import { TimesheetService } from "@/features/timesheets/services/timesheet.service";
import { TimesheetApprovalService } from "@/features/timesheets/services/timesheet-approval.service";
import { MyTimesheet } from "@/features/timesheets/components/my-timesheet";
import { TimesheetReview } from "@/features/timesheets/components/timesheet-review";
import { TimesheetsTabRow } from "@/features/timesheets/components/timesheets-tabs";
import { isIsoDate } from "@/features/timesheets/lib/period";
import { reviewBack } from "@/features/timesheets/lib/review-href";
import { NotFoundError } from "@/shared/lib/errors";

// Timesheets, Screen 1 (docs/02_Modules/37_timesheets.md §5).
//   /timesheets                 → my current week
//   /timesheets?date=YYYY-MM-DD → my week containing that date
//   /timesheets?timesheet=<id>  → a notification link: my own week, or the
//                                 approver / admin view of someone else's
export default async function TimesheetsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await getActor();
  if (!actor) redirect("/sign-in");
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

  const timesheetId = one(params.timesheet);
  if (timesheetId) {
    const own = await TimesheetService.ownPeriodStartOf(actor, timesheetId);
    if (own) redirect(`/timesheets?date=${own}`);
    const view = await TimesheetApprovalService.viewWeek(actor, timesheetId).catch((error: unknown) => {
      if (error instanceof NotFoundError) return null;
      throw error;
    });
    if (!view) notFound();
    // A notification link has no list to return to: the breadcrumb then
    // offers the viewer's own list — Approvals if they approve, else Team.
    let back = reviewBack(one(params.back));
    if (!back) {
      const access = await TimesheetApprovalService.tabs(actor);
      back =
        access.approvals !== null
          ? { label: "Approvals", href: "/timesheets/approvals" }
          : access.team
            ? { label: "Team", href: `/timesheets/team?period=${view.week.periodStart}` }
            : null;
    }
    return <TimesheetReview initialWeek={view.week} ownerName={view.ownerName} back={back} />;
  }

  const current = await TimesheetService.currentPeriodStart(actor);
  const date = one(params.date);
  // A malformed or out-of-policy date opens the current week rather than an
  // error page — a stale bookmark should still land somewhere useful.
  const periodStart =
    date && isIsoDate(date)
      ? await TimesheetService.periodStartContaining(actor, date).catch(() => current)
      : current;

  const [week, projects, access] = await Promise.all([
    TimesheetService.getWeek(actor, periodStart),
    ProjectService.list(actor),
    TimesheetApprovalService.tabs(actor),
  ]);
  const page = (
    <MyTimesheet
      key={periodStart}
      initialWeek={week}
      currentPeriodStart={current}
      projects={projects.filter((p) => p.status !== "ARCHIVED").map((p) => ({ id: p.id, key: p.key, name: p.name }))}
    />
  );
  // The tab row is always there now that Reports shows to everyone (36 v2
  // §5). Above Stitch 21's own header, which keeps its title and week
  // controls (UI-77).
  return (
    <div className="flex flex-col gap-4">
      <TimesheetsTabRow active="mine" access={access} />
      {page}
    </div>
  );
}
