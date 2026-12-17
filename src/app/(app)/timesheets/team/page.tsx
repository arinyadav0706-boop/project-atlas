// Whose week is where changes all day — never serve it stale.
export const dynamic = "force-dynamic";

import { notFound, redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { TimesheetService } from "@/features/timesheets/services/timesheet.service";
import { TimesheetApprovalService } from "@/features/timesheets/services/timesheet-approval.service";
import { TimesheetTeamService } from "@/features/timesheets/services/timesheet-team.service";
import { TimesheetsHeader } from "@/features/timesheets/components/timesheets-tabs";
import { TeamWeekView, type TeamFilters } from "@/features/timesheets/components/team-week-view";
import { teamWeekQuerySchema } from "@/features/timesheets/validation/timesheet.schemas";
import { isIsoDate } from "@/features/timesheets/lib/period";
import { NotFoundError } from "@/shared/lib/errors";

// Team timesheets, Stitch 29d / 29h (38_timesheet_approvals BR-14–BR-19):
//   /timesheets/team?period=YYYY-MM-DD&team=<id>|none&status=…&q=…
// Any date opens the week that holds it. Without a time scope there is no
// page (BR-3: the tab is hidden too, but that is presentation only).
export default async function TeamTimesheetsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await getActor();
  if (!actor) redirect("/sign-in");
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

  const access = await TimesheetApprovalService.tabs(actor);
  if (!access.team) notFound();

  const current = await TimesheetService.currentPeriodStart(actor);
  const date = one(params.period);
  const periodStart =
    date && isIsoDate(date)
      ? await TimesheetService.periodStartContaining(actor, date).catch(() => current)
      : current;
  const parsed = teamWeekQuerySchema.safeParse({
    periodStart,
    teamId: one(params.team) || undefined,
    status: one(params.status) || undefined,
    q: one(params.q) || undefined,
  });
  // A malformed filter opens the plain week rather than an error page.
  const query = parsed.success ? parsed.data : teamWeekQuerySchema.parse({ periodStart });

  const week = await TimesheetTeamService.week(actor, query).catch((error: unknown) => {
    if (error instanceof NotFoundError) return null;
    throw error;
  });
  if (!week) notFound();

  const filters: TeamFilters = {
    period: periodStart,
    team: query.teamId ?? "",
    status: query.status,
    q: query.q ?? "",
  };
  return (
    <div className="-my-1 flex flex-col gap-4">
      <TimesheetsHeader active="team" access={access} />
      <TeamWeekView
        key={JSON.stringify(filters)}
        initial={week}
        filters={filters}
        currentPeriodStart={current}
      />
    </div>
  );
}
