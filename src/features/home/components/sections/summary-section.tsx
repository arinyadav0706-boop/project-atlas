import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/shared/lib/utils";
import { addDays, toDayString } from "@/shared/lib/day";
import { HomeService, type HomeSprintRef } from "@/features/home/services/home.service";
import { periodWindows, type HomePeriod } from "@/features/home/lib/home-period";
import { sparkPath } from "@/features/home/lib/home-display";
import { CARD } from "@/features/home/components/home-panel";
import { KpiIcon, type KpiGlyph, type KpiTone } from "@/features/home/components/kpi-icons";
import type { Actor } from "@/shared/types/actor";

// Row 1 of Stitch 02: five Summary cards (BR-10, BR-18). Only Completed has
// history, so only it has a sparkline and a comparison (BR-12).
export async function SummarySection({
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
  const s = await HomeService.summary(actor, projectIds, period, sprint);
  const mine = `/issues?assigneeId=${encodeURIComponent(actor.userId)}`;
  const windows = periodWindows(period, new Date(), sprint);
  // The Issues filter has "this week" by name; the other periods are the same
  // question as "due on or before the window's last day", overdue included.
  const dueHref =
    period === "week"
      ? `${mine}&openOnly=true&due=THIS_WEEK`
      : `${mine}&openOnly=true&dueTo=${toDayString(addDays(windows.dueBefore, -1))}`;
  const diff = s.completed - s.completedBefore;
  const versus = period === "week" ? "last week" : period === "30d" ? "previous 30 days" : "the span before";

  return (
    // Below xl the five cards sit three over two on a six-track grid, so no row
    // ends in a hole.
    <section aria-label="Summary" className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 md:grid-cols-6 xl:grid-cols-5">
      <Kpi span={SPAN.third} label="Open issues" glyph="open" tone="blue" value={s.open} href={`${mine}&openOnly=true`}>
        <Sub>across {plural(s.projects, "project")}</Sub>
      </Kpi>
      <Kpi span={SPAN.third} label={DUE_LABEL[period]} glyph="due" tone="orange" value={s.due} href={dueHref}>
        <Sub tone={s.overdue > 0 ? "danger" : undefined}>{s.overdue > 0 ? `${s.overdue} overdue` : "none overdue"}</Sub>
      </Kpi>
      <Kpi
        span={SPAN.third}
        label="In progress"
        glyph="progress"
        tone="violet"
        value={s.inProgress}
        href={`${mine}&status=IN_PROGRESS`}
      >
        <Sub>+{s.inReview} in review</Sub>
      </Kpi>
      <Kpi span={SPAN.half} label="Blocked" glyph="blocked" tone="pink" value={s.blocked} href={`${mine}&openOnly=true&blocked=true`}>
        <Sub>{s.blocked > 0 ? "waiting on others" : "nothing blocked"}</Sub>
      </Kpi>
      <Kpi
        span={SPAN.last}
        label="Completed"
        glyph="completed"
        tone="green"
        value={s.completed}
        spark={sparkPath(s.completedByDay)}
      >
        <Sub tone={diff > 0 ? "success" : undefined}>
          {diff === 0 ? `same as ${versus}` : `${diff > 0 ? "+" : "−"}${Math.abs(diff)} vs ${versus}`}
        </Sub>
      </Kpi>
    </section>
  );
}

const SPAN = {
  third: "md:col-span-2 xl:col-span-1",
  half: "md:col-span-3 xl:col-span-1",
  last: "min-[480px]:col-span-2 md:col-span-3 xl:col-span-1",
} as const;

const DUE_LABEL: Record<HomePeriod, string> = {
  week: "Due this week",
  sprint: "Due this sprint",
  "30d": "Due in 30 days",
};

function plural(n: number, word: string) {
  return `${n} ${n === 1 ? word : `${word}s`}`;
}

function Sub({ tone, children }: { tone?: "danger" | "success"; children: ReactNode }) {
  return (
    <div
      className={cn(
        "mt-1 truncate text-[11.5px] font-medium tabular-nums",
        tone === "danger" ? "text-danger-ink" : tone === "success" ? "text-success-text" : "text-muted-foreground",
      )}
    >
      {children}
    </div>
  );
}

function Kpi({
  span,
  label,
  glyph,
  tone,
  value,
  href,
  spark,
  children,
}: {
  span: string;
  label: string;
  glyph: KpiGlyph;
  tone: KpiTone;
  value: number;
  href?: string;
  spark?: string | null;
  children: ReactNode;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[13px] font-medium text-foreground-soft">{label}</span>
        <KpiIcon glyph={glyph} tone={tone} />
      </div>
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[30px] font-semibold leading-none text-foreground tabular-nums">
            {value.toLocaleString("en-US")}
          </div>
          {children}
        </div>
        {spark && (
          <svg aria-hidden fill="none" height="18" viewBox="0 0 36 18" width="36" className="mb-0.5 shrink-0 text-cat-green">
            <path d={spark} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
          </svg>
        )}
      </div>
    </>
  );
  const shell = cn(CARD, span, "flex h-[112px] flex-col justify-between overflow-hidden p-[18px]");
  return href ? (
    <Link
      href={href}
      className={cn(
        shell,
        "transition-shadow hover:shadow-pop focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
      )}
    >
      {body}
    </Link>
  ) : (
    <div className={shell}>{body}</div>
  );
}
