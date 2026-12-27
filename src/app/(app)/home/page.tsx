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
import { orgTimeZone } from "@/shared/lib/org-day.server";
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
import { MyDaySection } from "@/features/home/components/sections/my-day-section";
import { TeamLoadSection } from "@/features/home/components/sections/team-load-section";
import type { Actor } from "@/shared/types/actor";
import type { HomeActivityTab, HomeWorkTab } from "@/features/home/types/home.types";
import type { HomePanelId, HomeRowId } from "@/features/home/lib/home-layout";
import { HomeLayoutService } from "@/features/home/services/home-layout.service";
import { CustomizeHome } from "@/features/home/components/customize-home-dialog";

export const metadata: Metadata = { title: "Home · EAGLES" };

// Home, Stitch 02 (ADR-0067, 02_home.md v4.0). Each panel is an async server
// component in its own <Suspense>, so fast panels paint while slow ones
// stream. My sprint and the period are resolved once and passed down.
//
// From lg up each row has Stitch's fixed height and a long list scrolls inside
// its panel; below lg the panels stack at their natural height.
const ROW = {
  // My Day: the plan and "Add to today" side by side, each scrolling inside.
  day: "lg:h-[360px]",
  // Team load: three bands of five names, scrolling inside past that.
  load: "lg:h-[300px]",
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

  // BR-26: the saved row order and hidden panels; a hidden panel is never
  // rendered, so it is never computed. Team panels still pass BR-22 below.
  const [layout, available] = await Promise.all([HomeLayoutService.get(actor), HomeService.availablePanels(actor)]);
  const ctx: RowContext = {
    actor,
    projectIds,
    period,
    sprint,
    tabs,
    shown: (panel) => available.includes(panel) && !layout.hidden.includes(panel),
  };
  const nothing = available.every((panel) => !ctx.shown(panel));

  return (
    // Stitch 02 pads 24/32/48/32; main already gives 24 on every side.
    <div className="mx-auto flex w-full max-w-[1392px] flex-col gap-4 px-2 pb-6">
      <HomeHeader
        name={firstName}
        period={period}
        sprint={sprint}
        timeZone={await orgTimeZone(actor.organizationId)}
        customize={<CustomizeHome layout={layout} available={available} />}
      />
      {nothing ? (
        <div className={cn(CARD, "px-6 py-12 text-center text-[13.5px] text-muted-foreground")}>
          Every panel is hidden. Use Customize to bring some back.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {layout.rows.map((row) => (
            <HomeRow key={row} row={row} ctx={ctx} />
          ))}
        </div>
      )}
    </div>
  );
}

type RowContext = {
  actor: Actor;
  projectIds: string[];
  period: HomePeriod;
  sprint: HomeSprintRef | null;
  tabs: Tabs;
  shown: (panel: HomePanelId) => boolean;
};

/** One row of the layout. A panel beside a hidden one takes the whole row. */
function HomeRow({ row, ctx }: { row: HomeRowId; ctx: RowContext }) {
  const { actor, projectIds, period, sprint, tabs, shown } = ctx;
  switch (row) {
    case "summary":
      return shown("summary") ? (
        <div className="min-w-0 lg:col-span-3">
          <Suspense fallback={<KpiSkeleton />}>
            <SummarySection actor={actor} projectIds={projectIds} period={period} sprint={sprint} />
          </Suspense>
        </div>
      ) : null;
    case "day":
      return shown("myDay") ? (
        <Cell className={cn("lg:col-span-3", ROW.day)}>
          <MyDaySection actor={actor} />
        </Cell>
      ) : null;
    case "load":
      // BR-28: only for the people who may open a team on Workload; `shown`
      // already asked, so for anyone else the row takes no room.
      return shown("teamLoad") ? (
        <Suspense fallback={<SkeletonCard className={cn("lg:col-span-3", ROW.load)} />}>
          <TeamLoadSection actor={actor} className={cn("min-w-0 lg:col-span-3", ROW.load)} />
        </Suspense>
      ) : null;
    case "sprint":
      return (
        <Pair
          height={ROW.a}
          wide={shown("burnUp") && <BurnUpSection actor={actor} sprint={sprint} />}
          narrow={shown("myWeek") && <MyWeekSection actor={actor} />}
        />
      );
    case "work":
      return (
        <Pair
          height={ROW.b}
          wideClassName="h-[400px]"
          wide={
            shown("myWork") && (
              <MyWorkSection actor={actor} projectIds={projectIds} tab={tabs.work} />
            )
          }
          narrow={shown("attention") && <AttentionSection actor={actor} projectIds={projectIds} />}
        />
      );
    case "team":
      return ["statusMix", "completedByAssignee", "teamTimesheets"].some((p) => shown(p as HomePanelId)) ? (
        <Suspense fallback={<SkeletonCard className={cn("lg:col-span-3", ROW.c)} />}>
          <TeamRow ctx={ctx} />
        </Suspense>
      ) : null;
    case "projects":
      return (
        <Pair
          height={ROW.d}
          wide={shown("projects") && <ProjectStripSection actor={actor} />}
          narrow={shown("upcoming") && <UpcomingSection actor={actor} projectIds={projectIds} />}
        />
      );
    case "activity":
      return shown("activity") || shown("approvals") ? (
        <Suspense fallback={<SkeletonCard className={cn("lg:col-span-3", ROW.e)} />}>
          <ActivityRow ctx={ctx} />
        </Suspense>
      ) : null;
  }
}

/** Stitch 02's wide-and-narrow pair; either one alone spans the row. */
function Pair({
  height,
  wide,
  narrow,
  wideClassName,
}: {
  height: string;
  wide: React.ReactNode;
  narrow: React.ReactNode;
  wideClassName?: string;
}) {
  const both = Boolean(wide) && Boolean(narrow);
  return (
    <>
      {wide && <Cell className={cn(both ? "lg:col-span-2" : "lg:col-span-3", wideClassName, height)}>{wide}</Cell>}
      {narrow && <Cell className={cn(!both && "lg:col-span-3", height)}>{narrow}</Cell>}
    </>
  );
}

/** Column spans for one to three panels sharing a row. */
const SPANS: Record<number, string[]> = {
  1: ["lg:col-span-3"],
  2: ["", "lg:col-span-2"],
  3: ["", "", ""],
};

function Cell({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("min-w-0", className)}>
      <Suspense fallback={<SkeletonCard className="h-full min-h-[240px]" />}>{children}</Suspense>
    </div>
  );
}

/**
 * The Workload and team row: the donut, then the team panels for the people
 * allowed them (BR-22). The service returns nothing for anyone else; a hidden
 * panel is not asked for at all (BR-26).
 */
async function TeamRow({ ctx }: { ctx: RowContext }) {
  const { actor, projectIds, period, sprint, shown } = ctx;
  const [byAssignee, team] = await Promise.all([
    shown("completedByAssignee") ? HomeService.completedByAssignee(actor, sprint) : undefined,
    shown("teamTimesheets") ? HomeService.teamTimesheets(actor) : undefined,
  ]);
  const panels = [
    shown("statusMix") && "statusMix",
    byAssignee && "completedByAssignee",
    team && "teamTimesheets",
  ].filter((p): p is HomePanelId => Boolean(p));
  const span = (panel: HomePanelId) => SPANS[panels.length]![panels.indexOf(panel)];
  return (
    <>
      {panels.includes("statusMix") && (
        <Cell className={cn(span("statusMix"), ROW.c)}>
          <StatusMixSection actor={actor} projectIds={projectIds} period={period} sprint={sprint} wide={panels.length === 1} />
        </Cell>
      )}
      {byAssignee && (
        <Cell className={cn(span("completedByAssignee"), ROW.c)}>
          <CompletedByAssigneePanel data={byAssignee} sprintName={sprint?.name ?? null} />
        </Cell>
      )}
      {team && (
        <Cell className={cn(span("teamTimesheets"), ROW.c)}>
          <TeamTimesheetsPanel data={team} />
        </Cell>
      )}
    </>
  );
}

/** Recent activity, with Approvals beside it when something waits for me (BR-25). */
async function ActivityRow({ ctx }: { ctx: RowContext }) {
  const { actor, projectIds, tabs, shown } = ctx;
  const approvals = shown("approvals") ? await HomeService.approvals(actor) : null;
  return (
    <Pair
      height={ROW.e}
      wide={
        shown("activity") && (
          <ActivitySection actor={actor} projectIds={projectIds} tab={tabs.activity} />
        )
      }
      narrow={approvals && <ApprovalsCard queue={approvals} />}
    />
  );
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
