import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cn } from "@/shared/lib/utils";
import { getActor, getSession } from "@/features/authentication/services/actor.service";
import { HomeService, parseActivityTab, parseWorkTab, type HomeSprintRef } from "@/features/home/services/home.service";
import { parsePeriod, type HomePeriod } from "@/features/home/lib/home-period";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { CARD } from "@/features/home/components/home-panel";
import { HomeHeader } from "@/features/home/components/home-header";
import { SummarySection } from "@/features/home/components/sections/summary-section";
import { BurnUpSection } from "@/features/home/components/sections/burn-up-section";
import { MyWeekSection } from "@/features/home/components/sections/my-week-section";
import { MyWorkSection } from "@/features/home/components/sections/my-work-section";
import { AttentionSection } from "@/features/home/components/sections/attention-section";
import { StatusMixSection } from "@/features/home/components/sections/status-mix-section";
import { CompletedByAssigneePanel } from "@/features/home/components/sections/completed-by-assignee-section";
import { TeamTimesheetsPanel } from "@/features/home/components/sections/team-timesheets-section";
import { ProjectStripSection } from "@/features/home/components/sections/project-strip-section";
import { UpcomingSection } from "@/features/home/components/sections/upcoming-section";
import { ActivitySection } from "@/features/home/components/sections/activity-section";
import { ApprovalsCard } from "@/features/home/components/approvals-card";
import type { Actor } from "@/shared/types/actor";
import type { HomeActivityTab, HomeWorkTab } from "@/features/home/types/home.types";

export const metadata: Metadata = { title: "Home · EAGLES" };

// Home, Stitch 02 (ADR-0067, 02_home.md v4.0). Each panel is an async server
// component in its own <Suspense>, so fast panels paint while slow ones
// stream. My sprint and the period are resolved once and passed down.
//
// From lg up each row has Stitch's fixed height and a long list scrolls inside
// its panel; below lg the panels stack at their natural height.
const ROW = {
  a: "lg:h-[340px]",
  b: "lg:h-[400px]",
  c: "lg:h-[320px]",
  d: "lg:h-[300px]",
  e: "lg:h-[300px]",
} as const;

type Tabs = { period: HomePeriod; work: HomeWorkTab; activity: HomeActivityTab };

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [actor, session, params] = await Promise.all([getActor(), getSession(), searchParams]);
  if (!actor) redirect("/sign-in");
  const firstName = (session?.user?.name ?? "there").split(" ")[0] ?? "there";
  // One membership query and one sprint pick for the whole page (BR-7, BR-19).
  const projectIds = await HomeService.memberProjectIds(actor);
  const sprint = await HomeService.mySprint(actor, projectIds);
  const asked = parsePeriod(params.period);
  // "Sprint" without a sprint is a hand-typed URL: show the week.
  const period: HomePeriod = asked === "sprint" && !sprint ? "week" : asked;
  // Each control changes its own parameter and keeps the others (BR-13, BR-14).
  const tabs: Tabs = { period, work: parseWorkTab(params.work), activity: parseActivityTab(params.activity) };

  return (
    <div className="mx-auto flex w-full max-w-[1376px] flex-col gap-4 pb-6">
      <HomeHeader name={firstName} period={period} sprint={sprint} hrefFor={(p) => homeHref({ ...tabs, period: p })} />

      <Suspense fallback={<KpiSkeleton />}>
        <SummarySection actor={actor} projectIds={projectIds} period={period} sprint={sprint} />
      </Suspense>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Cell className={cn("lg:col-span-2", ROW.a)}>
          <BurnUpSection actor={actor} sprint={sprint} />
        </Cell>
        <Cell className={ROW.a}>
          <MyWeekSection actor={actor} />
        </Cell>

        <Cell className={cn("h-[400px] lg:col-span-2", ROW.b)}>
          <MyWorkSection actor={actor} projectIds={projectIds} tab={tabs.work} hrefFor={(work) => homeHref({ ...tabs, work })} />
        </Cell>
        <Cell className={ROW.b}>
          <AttentionSection actor={actor} projectIds={projectIds} />
        </Cell>

        <Suspense fallback={<SkeletonCard className={cn("lg:col-span-3", ROW.c)} />}>
          <TeamRow actor={actor} projectIds={projectIds} period={period} sprint={sprint} />
        </Suspense>

        <Cell className={cn("lg:col-span-2", ROW.d)}>
          <ProjectStripSection actor={actor} />
        </Cell>
        <Cell className={ROW.d}>
          <UpcomingSection actor={actor} projectIds={projectIds} />
        </Cell>

        <Suspense fallback={<SkeletonCard className={cn("lg:col-span-3", ROW.e)} />}>
          <ActivityRow actor={actor} projectIds={projectIds} tabs={tabs} />
        </Suspense>
      </div>
    </div>
  );
}

function Cell({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("min-w-0", className)}>
      <Suspense fallback={<SkeletonCard className="h-full min-h-[240px]" />}>{children}</Suspense>
    </div>
  );
}

/**
 * Row 4: the donut, then the team panels for the people allowed them (BR-22).
 * The service returns nothing for anyone else, and the donut takes the room.
 */
async function TeamRow({
  actor,
  projectIds,
  period,
  sprint,
}: {
  actor: Actor;
  projectIds: string[];
  period: HomePeriod;
  sprint: HomeSprintRef | null;
}) {
  const [byAssignee, team] = await Promise.all([
    HomeService.completedByAssignee(actor, sprint),
    HomeService.teamTimesheets(actor),
  ]);
  const panels = Number(Boolean(byAssignee)) + Number(Boolean(team));
  return (
    <>
      <Cell className={cn(panels === 0 ? "lg:col-span-3" : "", ROW.c)}>
        <StatusMixSection actor={actor} projectIds={projectIds} period={period} sprint={sprint} wide={panels === 0} />
      </Cell>
      {byAssignee && (
        <Cell className={cn(panels === 1 && "lg:col-span-2", ROW.c)}>
          <CompletedByAssigneePanel data={byAssignee} sprintName={sprint?.name ?? null} />
        </Cell>
      )}
      {team && (
        <Cell className={cn(panels === 1 && "lg:col-span-2", ROW.c)}>
          <TeamTimesheetsPanel data={team} />
        </Cell>
      )}
    </>
  );
}

/** Row 6: Recent activity, with Approvals beside it when something waits for me (BR-25). */
async function ActivityRow({ actor, projectIds, tabs }: { actor: Actor; projectIds: string[]; tabs: Tabs }) {
  const approvals = await HomeService.approvals(actor);
  return (
    <>
      <Cell className={cn(approvals ? "lg:col-span-2" : "lg:col-span-3", ROW.e)}>
        <ActivitySection
          actor={actor}
          projectIds={projectIds}
          tab={tabs.activity}
          hrefFor={(activity) => homeHref({ ...tabs, activity })}
        />
      </Cell>
      {approvals && (
        <Cell className={ROW.e}>
          <ApprovalsCard queue={approvals} />
        </Cell>
      )}
    </>
  );
}

/** `/home` with only the non-default choices in the query, so the plain URL stays plain. */
function homeHref(tabs: Tabs): string {
  const query = new URLSearchParams();
  if (tabs.period !== "week") query.set("period", tabs.period);
  if (tabs.work !== "assigned") query.set("work", tabs.work);
  if (tabs.activity !== "all") query.set("activity", tabs.activity);
  const qs = query.toString();
  return qs ? `/home?${qs}` : "/home";
}

// Same grid and card height as SummarySection, so streaming in shifts nothing.
function KpiSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 md:grid-cols-6 xl:grid-cols-5">
      {Array.from({ length: 5 }).map((_, i) => (
        <Skeleton
          key={i}
          className={cn("h-[112px] rounded-card", i < 3 ? "md:col-span-2" : "md:col-span-3", i === 4 && "min-[480px]:col-span-2", "xl:col-span-1")}
        />
      ))}
    </div>
  );
}

function SkeletonCard({ className }: { className?: string }) {
  return (
    <div className={cn(CARD, "flex flex-col gap-3 p-5", className)}>
      <Skeleton className="h-4 w-32" />
      <Skeleton className="w-full flex-1 rounded-lg" />
    </div>
  );
}
