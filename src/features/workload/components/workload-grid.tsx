import type { ReactNode } from "react";
import { formatDuration } from "@/features/time-tracking/lib/duration";
import { initialsOf, stableTinted } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";
import { formatCapacityPercent } from "@/features/workload/lib/capacity";
import { CARD, SprintBadge } from "@/features/workload/components/status-meta";
import { CellIssuesPopover } from "@/features/workload/components/cell-issues-popover";
import type {
  WorkingWeekDto,
  WorkloadCellWeek,
  WorkloadGridCellDto,
  WorkloadGridDto,
  WorkloadGridRowDto,
} from "@/features/workload/types/workload.types";

// The people × weeks grid (ADR-0035), restyled to Stitch 18b.
//
// A DOM table rather than a canvas, deliberately: the values must not live
// only in a tooltip, the first column must stick, and the whole thing has to
// survive a screen reader. ADR-0035 §7 records the exception to ADR-0036.

// One hue's opacity ramp, never a rainbow (03_Data_Visualisation.md §6): a
// rainbow invents categories a continuous quantity doesn't have. Literal class
// strings so Tailwind's scanner keeps them.
function ramp(percent: number): string {
  if (percent > 100) return "bg-cat-blue/[0.32]";
  if (percent > 75) return "bg-cat-blue/[0.28]";
  if (percent > 50) return "bg-cat-blue/[0.24]";
  if (percent > 25) return "bg-cat-blue/[0.18]";
  if (percent > 10) return "bg-cat-blue/[0.12]";
  return "bg-cat-blue/[0.08]";
}

function Dash({ label }: { label: string }) {
  return (
    <td className="text-center text-[13px] text-[#9AA0A6] dark:text-hint">
      <span className="sr-only">{label}: nothing planned</span>
      <span aria-hidden>—</span>
    </td>
  );
}

/** Which person and column a cell is, so it can open its issues (BR-22). */
interface CellTarget {
  userId: string;
  personName: string;
  week: WorkloadCellWeek;
  columnLabel: string;
  /** The grid's scope and filter, carried to the cell's read. */
  query: string;
  personHref: string;
}

/**
 * A non-zero cell is a button that lists the issues behind it (BR-22); a zero
 * cell stays a dash, with nothing to open.
 */
function OpenableCell({
  target,
  label,
  children,
}: {
  target: CellTarget;
  label: string;
  children: ReactNode;
}) {
  return (
    <td className="p-1.5">
      <CellIssuesPopover
        userId={target.userId}
        personName={target.personName}
        week={target.week}
        columnLabel={target.columnLabel}
        query={target.query}
        personHref={target.personHref}
        accessibleName={label}
      >
        {children}
      </CellIssuesPopover>
    </td>
  );
}

function Cell({
  cell,
  label,
  target,
  basis = "of a week",
}: {
  cell: WorkloadGridCellDto;
  label: string;
  target: CellTarget;
  /** What the percentage is of, for a screen reader. */
  basis?: string;
}) {
  if (cell.minutes === 0) return <Dash label={label} />;
  // The server decides "over" on minutes (BR-13a), so 8 h against a weekend's
  // zero capacity is flagged even though it has no percentage to compare.
  const over = cell.overCapacity;
  const percent = formatCapacityPercent(cell.minutes, cell.percentOfCapacity, over);
  const spoken =
    `${label}: ${formatDuration(cell.minutes)}, ` +
    (cell.percentOfCapacity === null ? "no working days left" : `${percent} ${basis}`) +
    (cell.inferred ? ", placed from sprint dates" : "") +
    (over ? ", over capacity" : "");
  return (
    <OpenableCell target={target} label={spoken}>
      <div
        className={cn(
          "relative flex h-11 flex-col items-center justify-center rounded-[10px]",
          ramp(cell.percentOfCapacity ?? 101),
          // The outline carries "over capacity" for a reader who can't
          // separate the hues; the red figures say it again in words.
          over && "border-2 border-[#E8706E]",
        )}
      >
        {/* Provenance, straight from Jira: a number placed from sprint dates
            rather than the issue's own is visibly a guess. */}
        {cell.inferred && <SprintBadge className="absolute right-1 top-1" />}
        <span
          aria-hidden
          className={cn("text-[13px] font-bold leading-[1.2]", over ? "text-danger-ink" : "text-foreground")}
        >
          {formatDuration(cell.minutes)}
        </span>
        <span
          aria-hidden
          className={cn("text-[11px]", over ? "font-semibold text-danger-ink" : "text-foreground-soft")}
        >
          {percent}
        </span>
      </div>
    </OpenableCell>
  );
}

function daysLeft(capacityMinutes: number, minutesPerDay: number): string {
  const days = minutesPerDay > 0 ? Math.round(capacityMinutes / minutesPerDay) : 0;
  return `${days} ${days === 1 ? "day" : "days"}`;
}

function hoursOrDash(minutes: number): string {
  return minutes === 0 ? "—" : formatDuration(minutes);
}

export function WorkloadGrid({
  grid,
  workingWeek,
  query,
  personHref,
}: {
  grid: WorkloadGridDto;
  workingWeek: WorkingWeekDto;
  /** The page's scope and filter, as every Workload link carries them. */
  query: string;
  personHref: (userId: string) => string;
}) {
  const sum = (pick: (row: WorkloadGridRowDto) => number) =>
    grid.rows.reduce((total, row) => total + pick(row), 0);
  const head = "px-1.5 text-center";

  return (
    <section aria-labelledby="demand-by-week" className={cn(CARD, "p-5")}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="demand-by-week" className="text-[15px] font-semibold text-foreground">
          Demand by week
        </h2>
        <div className="flex flex-wrap items-center gap-4 text-[12px] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-3 rounded border-2 border-[#E8706E] bg-[color-mix(in_srgb,#E8706E_8%,transparent)]" />
            over capacity ({formatDuration(workingWeek.weeklyMinutes)} a week, or the days left)
          </span>
          {grid.hasInferred && (
            <span className="flex items-center gap-1.5">
              <SprintBadge className="size-[15px] text-[10px]" />
              placed from sprint dates
            </span>
          )}
        </div>
      </div>

      {/* Wide content scrolls inside its own box, never the page (§4 rule 8).
          `relative` is load-bearing: the sr-only labels are absolutely
          positioned and would otherwise widen the document on a phone. */}
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[56rem] table-fixed border-collapse">
          <caption className="sr-only">
            Remaining work per person by week, placed by due date. Based on a {workingWeek.label}.
          </caption>
          <thead>
            <tr className="h-10 border-y border-border bg-surface-sunken text-[12px] font-semibold uppercase text-muted-foreground">
              <th scope="col" className="sticky left-0 z-10 w-[180px] bg-surface-sunken px-3 text-left">
                Person
              </th>
              {grid.hasOverdue && (
                <th scope="col" className={head}>
                  Overdue
                </th>
              )}
              {grid.weeks.map((w) => (
                <th key={w.start} scope="col" className={cn(head, "py-1")}>
                  <div>{w.label}</div>
                  {w.isCurrent && (
                    <div
                      title="This column's percentages are of the working days left this week, today included"
                      className="mt-0.5 inline-block rounded-full bg-accent-tint px-1.5 py-px text-[10px] font-semibold normal-case text-accent"
                    >
                      this week · {daysLeft(w.capacityMinutes, workingWeek.minutesPerDay)} left
                    </div>
                  )}
                </th>
              ))}
              {grid.hasLater && (
                <th scope="col" className={head}>
                  Later
                </th>
              )}
              <th scope="col" className={head} title="Open work with no due date and no sprint">
                Unscheduled
              </th>
              <th scope="col" className="w-[72px] px-3 text-right">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {grid.rows.map((row) => {
              const target = (week: WorkloadCellWeek, columnLabel: string): CellTarget => ({
                userId: row.userId,
                personName: row.name,
                week,
                columnLabel,
                query,
                personHref: personHref(row.userId),
              });
              return (
              <tr key={row.userId} className="h-16 border-b border-muted">
                <th scope="row" className="sticky left-0 z-10 bg-surface px-3 text-left font-normal">
                  <span className="flex items-center gap-2.5">
                    <span
                      aria-hidden
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold",
                        stableTinted(row.name),
                      )}
                    >
                      {initialsOf(row.name)}
                    </span>
                    <span className="truncate text-[13px] font-medium text-foreground">{row.name}</span>
                  </span>
                </th>
                {grid.hasOverdue && (
                  <Cell cell={row.overdue} label={`${row.name}, overdue`} target={target("overdue", "Overdue")} />
                )}
                {row.weeks.map((cell, i) => (
                  <Cell
                    key={grid.weeks[i]!.start}
                    cell={cell}
                    label={`${row.name}, ${grid.weeks[i]!.label}`}
                    target={target(grid.weeks[i]!.start.slice(0, 10), grid.weeks[i]!.label)}
                    basis={grid.weeks[i]!.isCurrent ? "of the working days left this week" : "of a week"}
                  />
                ))}
                {grid.hasLater && (
                  <Cell cell={row.later} label={`${row.name}, later`} target={target("later", "Later")} />
                )}
                {/* Undated work has no period to be a percentage of, so it
                    stays a plain number rather than implying a rate. */}
                {row.unscheduledMinutes === 0 ? (
                  <Dash label={`${row.name}, unscheduled`} />
                ) : (
                  <OpenableCell
                    target={target("unscheduled", "Unscheduled")}
                    label={`${row.name}, unscheduled: ${formatDuration(row.unscheduledMinutes)}`}
                  >
                    <div className="flex h-11 items-center justify-center rounded-[10px] bg-muted text-[13px] font-bold text-foreground">
                      {formatDuration(row.unscheduledMinutes)}
                    </div>
                  </OpenableCell>
                )}
                <td className="px-3 text-right text-[13px] font-bold text-foreground">
                  {hoursOrDash(row.totalMinutes)}
                </td>
              </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="h-11 bg-surface-sunken text-[13px] font-bold text-foreground">
              <th scope="row" className="sticky left-0 z-10 bg-surface-sunken px-3 text-left">
                Total
              </th>
              {grid.hasOverdue && <td className="text-center">{hoursOrDash(sum((r) => r.overdue.minutes))}</td>}
              {grid.weeks.map((w, i) => (
                <td key={w.start} className="text-center">
                  {hoursOrDash(sum((r) => r.weeks[i]?.minutes ?? 0))}
                </td>
              ))}
              {grid.hasLater && <td className="text-center">{hoursOrDash(sum((r) => r.later.minutes))}</td>}
              <td className="text-center">{hoursOrDash(sum((r) => r.unscheduledMinutes))}</td>
              <td className="px-3 text-right">{hoursOrDash(sum((r) => r.totalMinutes))}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="mt-3 text-[12px] text-muted-foreground">Demand by due date, not a plan.</p>
    </section>
  );
}
