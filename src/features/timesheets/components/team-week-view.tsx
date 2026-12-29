"use client";

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { reviewHref } from "@/features/timesheets/lib/review-href";
import { useState } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import { cn } from "@/shared/lib/utils";
import { SearchPill } from "@/features/admin/components/admin-parts";
import { timesheetApi } from "@/features/timesheets/api/timesheet-api";
import {
  CARD,
  EmptyBlock,
  HEAD,
  KpiTile,
  LoggedOverExpected,
  OutlineChip,
  PILL,
  StatusChip,
  Chip,
} from "@/features/timesheets/components/approvals-parts";
import { useCursorPages } from "@/features/timesheets/hooks/use-cursor-pages";
import { useIsClient } from "@/features/timesheets/hooks/use-is-client";
import { teamWeekColumns, teamWeekFileName } from "@/features/timesheets/lib/time-report";
import { clockLabel, dayColumnLabel, deadlineLabel, hoursLabel, periodLabel, weekRangeLabel } from "@/features/timesheets/lib/format";
import type { TimesheetTeamPersonDto, TimesheetTeamWeekDto } from "@/features/timesheets/types/timesheet.types";

// Team timesheets, Stitch 29d (a manager) and 29h (a VIEW_TIME_REPORTS
// holder), 38_timesheet_approvals BR-14–BR-19. Read-only by rule (BR-2): no
// Approve, Return or Remind on this page; Export CSV (31g, 36 v2 BR-16) writes
// nothing but its audit row. The week, team, status and search live in the
// URL; the page and its size are local.

type Status = "all" | "not_submitted" | "waiting" | "returned" | "approved";

const CsvExportDialog = dynamic(
  () => import("@/features/timesheets/components/csv-export-dialog").then((m) => m.CsvExportDialog),
  { ssr: false },
);

const STATUS_FILTER_LABEL: Record<Status, string> = {
  all: "All statuses",
  not_submitted: "Not submitted",
  waiting: "Waiting for approval",
  returned: "Returned",
  approved: "Approved",
};

export interface TeamFilters {
  period: string;
  team: string;
  status: Status;
  q: string;
}

export function TeamWeekView({
  initial,
  filters,
  currentPeriodStart,
}: {
  initial: TimesheetTeamWeekDto;
  filters: TeamFilters;
  currentPeriodStart: string;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const isClient = useIsClient();
  const { data, page, size, busy, goTo, resize } = useCursorPages({
    initial,
    initialSize: 25,
    load: (cursor, limit) =>
      timesheetApi.team({
        periodStart: initial.period.start,
        teamId: filters.team || undefined,
        status: filters.status,
        q: filters.q || undefined,
        cursor,
        limit: String(limit),
      }),
  });
  const { period, summary } = initial;
  const [exporting, setExporting] = useState(false);
  const scopeLabel = teamScopeLabel(initial, filters.team);

  function setParams(next: Partial<Record<keyof TeamFilters, string | undefined>>) {
    const sp = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(next)) {
      if (!value || (key === "status" && value === "all")) sp.delete(key);
      else sp.set(key, value);
    }
    const qs = sp.toString();
    router.push(qs ? `/timesheets/team?${qs}` : "/timesheets/team");
  }

  const tiles: {
    id: Status;
    label: string;
    icon: Parameters<typeof KpiTile>[0]["icon"];
    tint: string;
    value: number;
    note?: string;
  }[] = [
    { id: "all", label: "People", icon: ms.group_fill1, tint: "bg-[#EAF3FD] text-[#2F7EDA] dark:bg-accent-tint dark:text-primary-ink", value: summary.people },
    {
      id: "not_submitted",
      label: "Not submitted",
      icon: ms.edit_off_fill1,
      tint: "bg-[#FFF0F6] text-[#E64980] dark:bg-[color-mix(in_srgb,#E64980_18%,transparent)] dark:text-[#F783AC]",
      value: summary.notSubmitted,
      note: summary.overdue > 0 ? `${summary.overdue.toLocaleString("en-US")} overdue` : undefined,
    },
    { id: "waiting", label: "Waiting for approval", icon: ms.hourglass_empty_fill1, tint: "bg-[#E3FAFC] text-[#15AABF] dark:bg-[color-mix(in_srgb,#15AABF_18%,transparent)] dark:text-[#66D9E8]", value: summary.waiting },
    { id: "returned", label: "Returned", icon: ms.undo_fill1, tint: "bg-[#FFF4E6] text-[#F76707] dark:bg-cat-orange-tint dark:text-cat-orange-ink", value: summary.returned },
    { id: "approved", label: "Approved", icon: ms.check_fill1, tint: "bg-[#EBFBEE] text-[#40C057] dark:bg-success-tint dark:text-success-ink", value: summary.approved },
  ];

  const pages = Math.max(1, Math.ceil(initial.total / size));
  const from = initial.total === 0 ? 0 : (page - 1) * size + 1;
  const to = Math.min(initial.total, (page - 1) * size + data.items.length);
  const deadline = isClient ? deadlineLabel(period.deadline) : null;
  const filtered = filters.status !== "all" || filters.q !== "";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <TeamPicker initial={initial} value={filters.team} onChange={(team) => setParams({ team })} />
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous week"
                onClick={() => setParams({ period: period.previousStart })}
                className={cn(PILL, "w-[34px] justify-center px-0 text-[15px]")}
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="Next week"
                onClick={() => setParams({ period: period.nextStart })}
                className={cn(PILL, "w-[34px] justify-center px-0 text-[15px]")}
              >
                ›
              </button>
            </div>
            <label className={cn(PILL, "relative h-9 cursor-pointer px-3.5 tabular-nums focus-within:ring-2 focus-within:ring-focus")}>
              <span>{periodLabel(period.start, period.end)}</span>
              <span aria-hidden className="text-[11px] text-[#5F6672] dark:text-muted-foreground">
                ▾
              </span>
              <input
                type="date"
                aria-label="Pick a week"
                className="absolute inset-0 cursor-pointer opacity-0"
                value={period.start}
                onChange={(e) => e.target.value && setParams({ period: e.target.value })}
              />
            </label>
            <button
              type="button"
              disabled={period.start === currentPeriodStart}
              onClick={() => setParams({ period: undefined })}
              className={cn(PILL, "h-9 px-3.5")}
            >
              This week
            </button>
          </div>
          <div className="flex items-center gap-2">
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              setParams({ q: String(fd.get("q") ?? "").trim() || undefined });
            }}
          >
            <SearchPill
              name="q"
              aria-label="Search people"
              placeholder="Search people…"
              defaultValue={filters.q}
              key={filters.q}
              className="w-[220px]"
              inputClassName="h-9"
            />
          </form>
          <button
            type="button"
            disabled={initial.total === 0}
            onClick={() => setExporting(true)}
            className={cn(PILL, "h-9 px-3.5")}
          >
            <MaterialSymbol name={ms.download} size={16} />
            <span>Export CSV</span>
          </button>
          </div>
        </div>
        <p className="flex items-center gap-1.5 pl-0.5 text-xs text-[#5F6672] dark:text-muted-foreground">
          <MaterialSymbol name={ms.schedule} size={15} />
          <span className="tabular-nums">
            {deadline ? (deadline.overdue ? `Deadline was ${deadline.when}` : `Deadline ${deadline.when} (${deadline.relative})`) : " "}
          </span>
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {tiles.map((t) => (
          <KpiTile
            key={t.id}
            icon={t.icon}
            tint={t.tint}
            label={t.label}
            value={t.value.toLocaleString("en-US")}
            note={t.note}
            noteTone="coral"
            pressed={filters.status === t.id}
            onClick={() => setParams({ status: t.id })}
          />
        ))}
      </div>

      {data.items.length === 0 ? (
        filtered || summary.people > 0 ? (
          <EmptyBlock
            title="No one matches these filters"
            body="Try another status or search."
            action={{ label: "Clear filters", onClick: () => setParams({ status: undefined, q: undefined }) }}
          />
        ) : (
          <EmptyBlock title="No one to show for this week" body="Nobody active is in these teams yet." />
        )
      ) : (
        <div className={cn(CARD, "transition-opacity duration-150 motion-reduce:transition-none", busy && "opacity-60")}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] table-fixed border-collapse tabular-nums">
              <colgroup>
                <col className="w-[185px]" />
                <col className="w-[140px]" />
                <col className="w-[210px]" />
                {period.days.map((d) => (
                  <col key={d} className="w-16" />
                ))}
                <col />
              </colgroup>
              <thead>
                <tr className={HEAD}>
                  <th scope="col" className="pl-4 pr-3">Person</th>
                  <th scope="col" className="px-2.5">Team</th>
                  <th scope="col" className="px-2.5">Status</th>
                  {period.days.map((d, i) => (
                    <th
                      key={d}
                      scope="col"
                      className={cn("px-1 text-center", period.weekend[i] && "bg-[#F8F9FA] dark:bg-surface-sunken")}
                    >
                      {dayColumnLabel(d)}
                    </th>
                  ))}
                  <th scope="col" className="pl-2 pr-4 text-right">Logged / expected</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((p) => (
                  <PersonRow key={p.user.id} person={p} days={period.days} weekend={period.weekend} overtimeMinutes={period.overtimeMinutes} />
                ))}
              </tbody>
            </table>
          </div>
          <PillPagination
            label="Team pages"
            noun="People"
            page={page}
            pages={pages}
            from={from}
            to={to}
            total={initial.total}
            pageSize={size}
            onPage={goTo}
            onPageSize={resize}
            sizes={[10, 25, 50, 100]}
            caret="glyph"
            className="border-t border-[#E8EAED] px-4 dark:border-border"
          />
        </div>
      )}

      {exporting && (
        <CsvExportDialog
          open={exporting}
          onOpenChange={setExporting}
          title="Export team week"
          summary={`${scopeLabel} · ${weekRangeLabel(period.start, period.end)} · ${initial.total.toLocaleString("en-US")} ${initial.total === 1 ? "person" : "people"} · ${STATUS_FILTER_LABEL[filters.status]}${filters.q ? ` · “${filters.q}”` : ""}`}
          choices={[
            {
              id: "week",
              title: "Team week",
              body: "One row per person.",
              columns: teamWeekColumns(period.days).map((c) => c.replace(/ \d{4}-\d{2}-\d{2}/, "")),
              href: `/api/timesheets/team/export?${new URLSearchParams(
                Object.entries({
                  periodStart: period.start,
                  teamId: filters.team,
                  status: filters.status === "all" ? "" : filters.status,
                  q: filters.q,
                }).filter(([, v]) => v),
              ).toString()}`,
              filename: teamWeekFileName(scopeLabel, period.start),
            },
          ]}
        />
      )}
    </div>
  );
}

/** The Team picker's label (29d): one root team reads as itself. */
function teamScopeLabel(initial: TimesheetTeamWeekDto, value: string): string {
  const { teams, everyone } = initial;
  const ids = new Set(teams.map((t) => t.id));
  const named = (id: string) => {
    const team = teams.find((t) => t.id === id);
    if (!team) return "";
    const kids = teams.filter((t) => t.parentId === id);
    if (kids.length === 0) return team.name;
    return `${team.name} · includes ${kids.length === 1 ? kids[0]!.name : `${kids.length} teams`}`;
  };
  const roots = teams.filter((t) => !t.parentId || !ids.has(t.parentId));
  const allLabel = everyone ? "Everyone" : roots.length === 1 ? named(roots[0]!.id) : "All my teams";
  return value === "none" ? "No team" : value ? named(value) : allLabel;
}

function TeamPicker({ initial, value, onChange }: { initial: TimesheetTeamWeekDto; value: string; onChange: (team: string | undefined) => void }) {
  const { teams, everyone } = initial;
  const ids = new Set(teams.map((t) => t.id));
  const roots = teams.filter((t) => !t.parentId || !ids.has(t.parentId));
  const allLabel = teamScopeLabel(initial, "");
  const label = teamScopeLabel(initial, value);

  // Depth-first, so a sub-team sits under its parent in the list.
  const ordered: { id: string; name: string; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const t of teams.filter((x) => (parent === null ? !x.parentId || !ids.has(x.parentId) : x.parentId === parent))) {
      ordered.push({ id: t.id, name: t.name, depth });
      walk(t.id, depth + 1);
    }
  };
  walk(null, 0);

  return (
    <span className="relative inline-flex">
      <span aria-hidden className={cn(PILL, "h-9 px-3.5")}>
        <span>{label}</span>
        <span className="text-[11px] text-[#5F6672] dark:text-muted-foreground">▾</span>
      </span>
      <select
        aria-label="Team"
        value={value}
        onChange={(e) => onChange(e.target.value || undefined)}
        className="absolute inset-0 cursor-pointer appearance-none rounded-full opacity-0 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-focus"
      >
        <option value="">{allLabel}</option>
        {ordered
          .filter((t) => !(roots.length === 1 && !everyone && t.id === roots[0]!.id))
          .map((t) => (
            <option key={t.id} value={t.id}>
              {`${"  ".repeat(t.depth)}${t.name}`}
            </option>
          ))}
        {everyone && <option value="none">No team</option>}
      </select>
    </span>
  );
}

function PersonRow({
  person: p,
  days,
  weekend,
  overtimeMinutes,
}: {
  person: TimesheetTeamPersonDto;
  days: string[];
  /** By weekday, not position: a period may start on any day (T-17). */
  weekend: boolean[];
  /** The policy's overtime threshold, else the working day (T-15, 37 BR-19). */
  overtimeMinutes: number;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const qs = params.toString();
  const href = p.timesheetId ? reviewHref(p.timesheetId, qs ? `/timesheets/team?${qs}` : "/timesheets/team") : null;
  return (
    <tr
      title={href ? undefined : "No timesheet yet"}
      onClick={href ? () => router.push(href) : undefined}
      className={cn(
        "h-12 border-b border-[#E8EAED] last:border-b-0 dark:border-border",
        href && "cursor-pointer hover:bg-[#F8F9FA] dark:hover:bg-surface-sunken",
      )}
    >
      <td className="pl-4 pr-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <UserAvatar name={p.user.name} src={p.user.avatarUrl} className="size-7 text-[11px] font-semibold" />
          {href ? (
            <a
              href={href}
              onClick={(e) => {
                e.preventDefault();
                router.push(href);
              }}
              className="truncate text-[13px] font-medium text-[#0B0D12] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-foreground"
            >
              {p.user.name}
            </a>
          ) : (
            <span className="truncate text-[13px] font-medium text-[#0B0D12] dark:text-foreground">{p.user.name}</span>
          )}
        </div>
      </td>
      <td className="truncate whitespace-nowrap px-2.5 text-[13px] text-[#5F6672] dark:text-muted-foreground">{p.team ?? "—"}</td>
      <td className="px-2.5">
        <div className="flex items-center gap-1.5 overflow-hidden">
          <StatusChip status={p.status} autoApproved={p.autoApproved} />
          {p.locked && <Chip tone="umber">Locked</Chip>}
          {p.status === "SUBMITTED" && p.resubmitted && <OutlineChip tone="blue">Resubmitted</OutlineChip>}
          {p.status === "SUBMITTED" && p.submittedLate && <OutlineChip tone="coral">Late</OutlineChip>}
          {p.overdue && <OutlineChip tone="coral">Overdue</OutlineChip>}
        </div>
      </td>
      {days.map((d, i) => {
        const m = p.dayMinutes[i] ?? 0;
        const over = m > overtimeMinutes;
        return (
          <td
            key={d}
            className={cn(
              "px-1 text-center text-[13px]",
              weekend[i] && "bg-[#F8F9FA] dark:bg-surface-sunken",
              over
                ? "font-medium text-[#C0392B] dark:text-[#F4A3A1]"
                : m === 0
                  ? "text-[#5F6672] dark:text-muted-foreground"
                  : "text-[#0B0D12] dark:text-foreground",
            )}
          >
            {clockLabel(m)}
            {over && <span className="sr-only"> (overtime)</span>}
          </td>
        );
      })}
      <td className="pl-2 pr-4 text-right">
        <LoggedOverExpected
          logged={hoursLabel(p.loggedMinutes)}
          expected={hoursLabel(p.expectedMinutes)}
          over={p.loggedMinutes > p.expectedMinutes}
          variant="team"
        />
      </td>
    </tr>
  );
}
