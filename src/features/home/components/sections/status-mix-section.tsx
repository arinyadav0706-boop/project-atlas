import Link from "next/link";
import { cn } from "@/shared/lib/utils";
import { HomeService, type HomeSprintRef } from "@/features/home/services/home.service";
import { HomeEmpty, HomePanel } from "@/features/home/components/home-panel";
import { homeIssuesHref } from "@/features/home/lib/home-links";
import type { HomePeriod } from "@/features/home/lib/home-period";
import type { Actor } from "@/shared/types/actor";
import * as ms from "@/shared/components/icons/material-symbols.generated";

// Workload by status (BR-17): my open work only. Blocked cuts across the three
// statuses, so it is a note rather than a slice; Done is never in it. The
// colours are Stitch 02's own, To do in cyan.

const FOOT_LINK = "truncate rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";

const R = 38;
const CIRCUMFERENCE = 2 * Math.PI * R;

export async function StatusMixSection({
  actor,
  projectIds,
  period,
  sprint,
  className,
  wide = false,
}: {
  actor: Actor;
  projectIds: string[];
  period: HomePeriod;
  sprint: HomeSprintRef | null;
  className?: string;
  /** Alone in its row (no team panels): keep the donut and legend together. */
  wide?: boolean;
}) {
  const mix = await HomeService.statusMix(actor, projectIds, period, sprint);
  const sprintOnly = period === "sprint" && sprint !== null;
  const link = (params: Record<string, string>) =>
    homeIssuesHref(actor, projectIds, { assigneeId: actor.userId, ...(sprintOnly ? { sprintId: sprint.id } : {}), ...params });
  const rows = [
    { label: "To do", value: mix.todo, stroke: "stroke-cat-cyan", dot: "bg-cat-cyan", href: link({ status: "TODO" }) },
    { label: "In progress", value: mix.inProgress, stroke: "stroke-cat-blue", dot: "bg-cat-blue", href: link({ status: "IN_PROGRESS" }) },
    { label: "In review", value: mix.inReview, stroke: "stroke-cat-violet", dot: "bg-cat-violet", href: link({ status: "IN_REVIEW" }) },
  ];
  const total = rows.reduce((n, r) => n + r.value, 0);
  const arcs = rows.reduce<{ offset: number; list: { length: number; offset: number; stroke: string; label: string }[] }>(
    (acc, r) => {
      const length = total === 0 ? 0 : (r.value / total) * CIRCUMFERENCE;
      return { offset: acc.offset + length, list: [...acc.list, { length, offset: acc.offset, stroke: r.stroke, label: r.label }] };
    },
    { offset: 0, list: [] },
  ).list;

  return (
    <HomePanel
      id="home-status-mix"
      hide="statusMix"
      title="Workload by status"
      className={cn("h-full", className)}
      footer={
        // Both ends are the lists the donut counts (H-12).
        <>
          {mix.blocked > 0 ? (
            <Link href={link({ openOnly: "true", blocked: "true" })} className={cn(FOOT_LINK, "font-medium text-danger-ink")}>
              {mix.blocked} blocked
            </Link>
          ) : (
            <span>Nothing blocked</span>
          )}
          <Link href={link({ openOnly: "true" })} className={cn(FOOT_LINK, "font-semibold text-accent")}>
            {sprintOnly ? `Sprint: ${sprint.name}` : "All my open work"}
          </Link>
        </>
      }
    >
      {total === 0 ? (
        <HomeEmpty icon={ms.task_alt} tone="green" title="No open work">
          {sprintOnly ? "Nothing of yours is open in this sprint." : "Issues assigned to you that are still open show up here."}
        </HomeEmpty>
      ) : (
        <div className={cn("my-auto flex items-center gap-4 py-3", wide ? "justify-center sm:gap-16" : "justify-between")}>
          <div className="relative flex size-[120px] shrink-0 xl:size-[140px] items-center justify-center">
            <svg aria-hidden className="size-full -rotate-90" viewBox="0 0 100 100">
              {arcs.map((a) =>
                a.length > 0 ? (
                  <circle
                    key={a.label}
                    cx="50"
                    cy="50"
                    r={R}
                    fill="none"
                    className={a.stroke}
                    strokeWidth="14"
                    strokeDasharray={`${a.length} ${CIRCUMFERENCE}`}
                    strokeDashoffset={-a.offset}
                  />
                ) : null,
              )}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[20px] font-semibold leading-none text-foreground tabular-nums">{total}</span>
              <span className="mt-0.5 text-[11px] font-medium text-muted-foreground">open</span>
            </div>
          </div>
          <ul className={cn("flex min-w-0 flex-col gap-1.5 text-[12.5px]", wide ? "w-full max-w-[240px]" : "flex-1")}>
            {rows.map((r) => (
              <li key={r.label}>
                <Link
                  href={r.href}
                  className="flex items-center justify-between gap-2 rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <span className="flex items-center gap-1.5 whitespace-nowrap text-foreground-soft">
                    <span aria-hidden className={cn("size-2.5 rounded-full", r.dot)} />
                    {r.label}
                  </span>
                  <span className="font-semibold text-foreground tabular-nums">{r.value}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </HomePanel>
  );
}
