import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { ReportService } from "@/features/reports/services/report.service";
import { loadPageData } from "@/shared/lib/load-page-data";
import { sprintChip } from "@/features/reports/lib/report-kpis";
import { orgToday } from "@/shared/lib/org-day.server";
import { CycleTimeCard, KpiStrip } from "@/features/reports/components/report-parts";
import { BurndownCard, StatusCard, VelocityCard } from "@/features/reports/components/report-charts";
import { WorkFlowCard } from "@/features/reports/components/work-flow-card";
import { Bleed } from "@/shared/components/layout/app-frame";
import type {
  BurndownData,
  CycleTimeData,
  StatusBreakdownData,
  VelocityData,
  WorkFlowData,
} from "@/features/reports/types/report.types";

// Reports tab (11_reports v3.0, Stitch 16, ADR-0066). Every report runs on the
// server; the KPI strip and header chip read from those results (BR-7), so a
// tile can never disagree with its card.
export default async function ProjectReportsPage(props: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ projectId }, query] = await Promise.all([props.params, props.searchParams]);
  // Home's "View report" names its sprint (02_home BR-19). An unknown or
  // foreign id falls back to the default sprint inside the report.
  const sprintId = typeof query.sprintId === "string" && query.sprintId ? query.sprintId : undefined;
  const actor = await getActor();
  if (!actor) redirect("/sign-in");

  const run = <T,>(id: string, params: Record<string, string> = {}) =>
    ReportService.runReport(actor, projectId, id, params).then((r) => r.data as T);

  const [burndown, velocity, status, cycleTime, workFlow] = await loadPageData(() =>
    Promise.all([
      run<BurndownData>("burndown", sprintId ? { sprintId } : {}),
      run<VelocityData>("velocity"),
      run<StatusBreakdownData>("status-breakdown"),
      run<CycleTimeData>("cycle-time"),
      run<WorkFlowData>("work-flow"),
    ]),
  );
  // A sprint with no points still has progress: the tile counts issues instead.
  const burndownIssues =
    burndown.series && burndown.series.scope === 0 && burndown.selectedSprintId
      ? await run<BurndownData>("burndown", { unit: "issues", sprintId: burndown.selectedSprintId })
      : undefined;
  const chip = sprintChip(burndown, await orgToday(actor.organizationId));

  // Bleed: the content lines up with the project header's inset (Stitch 16
  // starts tabs and cards on the same edge), not the layout's p-5.
  return (
    <Bleed fill={false} className="flex flex-col gap-4 px-4 pb-5 pt-3 md:px-8">
      <div className="-mb-0.5 flex flex-wrap items-center gap-2.5">
        <span className="text-[13px] text-muted-foreground">Live from this project&apos;s issues and sprints</span>
        {chip && (
          <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground-soft tabular-nums">
            {chip}
          </span>
        )}
      </div>
      <KpiStrip
        burndown={burndown}
        burndownIssues={burndownIssues}
        velocity={velocity}
        cycleTime={cycleTime}
        status={status}
      />
      <WorkFlowCard initial={workFlow} projectId={projectId} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <BurndownCard key={burndown.selectedSprintId ?? "none"} initial={burndown} projectId={projectId} className="lg:col-span-8 lg:min-h-[440px]" />
        <StatusCard data={status} projectId={projectId} className="lg:col-span-4 lg:min-h-[440px]" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <VelocityCard data={velocity} projectId={projectId} className="lg:col-span-8 lg:min-h-[380px]" />
        <CycleTimeCard data={cycleTime} projectId={projectId} className="lg:col-span-4 lg:min-h-[380px]" />
      </div>
    </Bleed>
  );
}
