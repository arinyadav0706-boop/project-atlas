import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/shared/lib/utils";
import { addDays, toDayString } from "@/shared/lib/day";
import { HomeService, type HomeSprintRef } from "@/features/home/services/home.service";
import { periodWindows, type HomePeriod } from "@/features/home/lib/home-period";
import { orgTimeZone } from "@/shared/lib/org-day.server";
import { sparkPath } from "@/features/home/lib/home-display";
import { homeIssuesHref } from "@/features/home/lib/home-links";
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
  const link = (params: Record<string, string>) => homeIssuesHref(actor, projectIds, { assigneeId: actor.userId, ...params });
  const windows = periodWindows(period, new Date(), sprint, await orgTimeZone(actor.organizationId));
  // The Issues filter has "this week" by name; the other periods are the same
  // window as exact days. Overdue is its own list (12_Metrics).
  const dueHref =
    period === "week"
      ? link({ openOnly: "true", due: "THIS_WEEK", sort: "DUE_DATE_ASC" })
      : link({
          openOnly: "true",
          dueFrom: toDayString(windows.dueFrom),
          dueTo: toDayString(addDays(windows.dueBefore, -1)),
          sort: "DUE_DATE_ASC",
        });
  const overdueHref = link({ openOnly: "true", due: "OVERDUE", sort: "DUE_DATE_ASC" });
  const diff = s.completed - s.completedBefore;
  const versus = period === "week" ? "last week" : period === "30d" ? "previous 30 days" : "the span before";

  return (
    // Below xl the five cards sit three over two on a six-track grid, so no row
    // ends in a hole.
    <section aria-label="Summary" className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 md:grid-cols-6 xl:grid-cols-5">
      <Kpi span={SPAN.third} label="Open issues" glyph="open" tone="blue" value={s.open} href={link({ openOnly: "true" })}>
        <Sub>across {plural(s.projects, "project")}</Sub>
      </Kpi>
      <Kpi
        span={SPAN.third}
        label={DUE_LABEL[period]}
        glyph="due"
        tone="orange"
        value={s.due}
        href={dueHref}
        // A second question on the same card, with its own list (A-5).
        sub={s.overdue > 0 ? { href: overdueHref, label: `+${s.overdue.toLocaleString("en-US")} overdue` } : undefined}
      >
        {s.overdue === 0 && <Sub>none overdue</Sub>}
      </Kpi>
      <Kpi
        span={SPAN.third}
        label="In progress"
        glyph="progress"
        tone="violet"
        value={s.inProgress}
        href={link({ status: "IN_PROGRESS" })}
      >
        <Sub>+{s.inReview} in review</Sub>
      </Kpi>
      <Kpi span={SPAN.half} label="Blocked" glyph="blocked" tone="pink" value={s.blocked} href={link({ openOnly: "true", blocked: "true" })}>
        <Sub>{s.blocked > 0 ? "waiting on others" : "nothing blocked"}</Sub>
      </Kpi>
      <Kpi
        span={SPAN.last}
        label="Completed"
        glyph="completed"
        tone="green"
        value={s.completed}
        // The days the count covers, as the service counted them (H-14).
        href={link({ completedFrom: s.completedFrom, completedTo: s.completedTo })}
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
  sub,
  children,
}: {
  span: string;
  label: string;
  glyph: KpiGlyph;
  tone: KpiTone;
  value: number;
  href?: string;
  spark?: string | null;
  /** A link of its own on the second line, above the card's link. */
  sub?: { href: string; label: string };
  children: ReactNode;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        {href ? (
          // The card's link, stretched over the card; a div is a reliable
          // containing block for it, unlike a table row (H-1).
          <Link
            href={href}
            className="truncate text-[13px] font-medium text-foreground-soft after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-focus"
          >
            {label}
          </Link>
        ) : (
          <span className="truncate text-[13px] font-medium text-foreground-soft">{label}</span>
        )}
        <KpiIcon glyph={glyph} tone={tone} />
      </div>
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[30px] font-semibold leading-none text-foreground tabular-nums">
            {value.toLocaleString("en-US")}
          </div>
          {sub && (
            <Link
              href={sub.href}
              className="relative z-10 mt-1 block truncate rounded-sm text-[11.5px] font-semibold text-danger-ink tabular-nums hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {sub.label}
            </Link>
          )}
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
  return (
    <div
      className={cn(
        CARD,
        span,
        "relative flex h-[112px] flex-col justify-between overflow-hidden p-[18px]",
        href && "transition-shadow hover:shadow-pop",
      )}
    >
      {body}
    </div>
  );
}
