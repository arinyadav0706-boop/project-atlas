"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "@/shared/lib/utils";
import { toast } from "@/shared/lib/toast";
import { timesheetApi, TimesheetApiError } from "@/features/timesheets/api/timesheet-api";
import { hoursText } from "@/features/home/lib/home-display";
import { HomePanel } from "@/features/home/components/home-panel";
import type { HomeWeekDto } from "@/features/home/types/home.types";

// Row 2, right of the burn-up: my timesheet's current period (BR-20). Submit
// is the timesheet's own submit, with the week's version; anything that
// blocks it is listed on the timesheet, so the toast sends you there.

const LETTER = ["S", "M", "T", "W", "T", "F", "S"];
const DAY_NAME = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const BAR_PX = 96;

function weekday(iso: string) {
  return new Date(`${iso.slice(0, 10)}T00:00:00Z`).getUTCDay();
}

function badge(week: HomeWeekDto): { text: string; tone: string } {
  const due = `due ${DAY_NAME[weekday(week.dueAt)]}`;
  switch (week.status) {
    case "DRAFT":
      return { text: `Draft · ${due}`, tone: "bg-warning-tint text-warning-ink" };
    case "RETURNED":
      return { text: `Returned · ${due}`, tone: "bg-danger-tint text-danger-ink" };
    case "SUBMITTED":
      return { text: "Submitted", tone: "bg-cat-blue-tint text-cat-blue-ink" };
    case "APPROVED":
      return { text: "Approved", tone: "bg-success-tint text-success-text" };
  }
}

export function MyWeekCard({ week }: { week: HomeWeekDto }) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const today = week.today;
  const logged = week.days.reduce((n, d) => n + d.minutes, 0);
  // A full bar is the org's working day (audit A-7), taller only when a day ran over.
  const max = Math.max(week.workingMinutesPerDay || 480, ...week.days.map((d) => d.minutes));
  const pastPeriod = week.expectedToDateMinutes === week.expectedMinutes;
  const status = badge(week);
  const sheetHref = `/timesheets?date=${week.periodStart}`;

  async function submit() {
    setSubmitting(true);
    try {
      await timesheetApi.submit(week.periodStart, week.version);
      toast.success("Submitted for approval");
      router.refresh();
    } catch (e) {
      const problems = e instanceof TimesheetApiError ? e.problems.length : 0;
      toast.error(problems > 0 ? `Fix ${problems} ${problems === 1 ? "thing" : "things"} before submitting` : (e as Error).message, {
        action: { label: "Open timesheet", onClick: () => router.push(sheetHref) },
      });
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <HomePanel
      id="home-my-week"
      title={
        <Link href={sheetHref} className="rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
          My week
        </Link>
      }
      aside={
        <span className={cn("inline-flex h-[22px] items-center rounded-badge px-2 text-[11px] font-semibold", status.tone)}>
          {status.text}
        </span>
      }
      className="h-full"
      footer={
        <>
          <span className="font-medium">
            Billable <b className="text-foreground tabular-nums">{hoursText(week.billableMinutes)}</b> · Non-billable{" "}
            <b className="text-foreground tabular-nums">{hoursText(week.nonBillableMinutes)}</b>
          </span>
          {week.canSubmit && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void submit()}
              className="h-7 shrink-0 rounded-full bg-action-stitch-diagonal px-3 text-[12px] font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
            >
              {submitting ? "Submitting…" : "Submit"}
            </button>
          )}
        </>
      }
    >
      <div className="mt-2 flex items-baseline gap-1.5">
        <span className="text-[26px] font-semibold leading-none text-foreground tabular-nums">{hoursText(logged)}</span>
        <span className="text-[13.5px] font-medium text-muted-foreground">
          of {hoursText(week.expectedMinutes)} this week
          {/* Mid-week the fair comparison is what was due by today (36 BR-8). */}
          {!pastPeriod && ` · ${hoursText(week.expectedToDateMinutes)} to date`}
        </span>
      </div>

      <ol aria-label="Hours per day" className="flex min-h-[160px] flex-1 items-end justify-between gap-1 px-1.5 pb-2 pt-4">
        {week.days.map((d) => {
          const isToday = d.date.slice(0, 10) === today;
          const day = weekday(d.date);
          const height = d.minutes > 0 ? Math.max(6, Math.round((d.minutes / max) * BAR_PX)) : 4;
          return (
            <li key={d.date} className="flex min-w-0 flex-col items-center gap-1.5">
              {d.minutes > 0 ? (
                isToday ? (
                  <span className="whitespace-nowrap rounded-full bg-cat-blue-ink px-1.5 py-0.5 text-[10.5px] font-semibold text-white tabular-nums">
                    {hoursText(d.minutes)}
                  </span>
                ) : (
                  <span className="whitespace-nowrap text-[11px] font-semibold text-muted-foreground tabular-nums">
                    {hoursText(d.minutes)}
                  </span>
                )
              ) : (
                <span className="text-[11px] text-quiet" aria-hidden>
                  -
                </span>
              )}
              <span
                aria-hidden
                className={cn(
                  "w-[26px] max-w-full",
                  d.minutes === 0
                    ? "rounded-t-sm bg-border-subtle"
                    : isToday
                      ? "rounded-t-lg bg-cat-blue"
                      : "rounded-t-lg bg-[color-mix(in_srgb,hsl(var(--cat-blue))_24%,hsl(var(--surface)))]",
                )}
                style={{ height }}
              />
              <span className={cn("text-[11.5px]", isToday ? "font-semibold text-cat-blue-ink" : "font-medium text-muted-foreground")}>
                <span aria-hidden>{LETTER[day]}</span>
                <span className="sr-only">
                  {DAY_NAME[day]}
                  {isToday ? " (today)" : ""}: {d.minutes > 0 ? hoursText(d.minutes) : "nothing logged"}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </HomePanel>
  );
}
