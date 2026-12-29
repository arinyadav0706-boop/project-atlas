"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Chart } from "@/shared/components/charts/chart";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import { cn } from "@/shared/lib/utils";
import { CARD, Chip, HEAD, StatusChip } from "@/features/timesheets/components/approvals-parts";
import { PRIMARY } from "@/features/timesheets/components/timesheet-parts";
import { TimesheetsHeader, type TimesheetTabsAccess } from "@/features/timesheets/components/timesheets-tabs";
import { useCursorPages } from "@/features/timesheets/hooks/use-cursor-pages";
import { loggedByDayOption, loggedByDaySummary } from "@/features/timesheets/lib/logged-by-day-option";
import {
  DETAIL_COLUMNS,
  PRESET_LABEL,
  bigHoursLabel,
  percentLabel,
  periodButtonLabel,
  presetRange,
  rangeLabel,
  ratio,
  reportFileName,
  stepRange,
  summaryColumns,
  type Preset,
} from "@/features/timesheets/lib/time-report";
import type {
  ReportGroupKind,
  TimeReportDto,
  TimeReportGroup,
  TimeReportItem,
  TimeReportItemsPage,
} from "@/features/timesheets/types/time-report.types";

// Time reports, Stitch 31–31f (36_time_reports v2 §5, ADR-0085). Read-only
// (BR-10). Every choice lives in the URL and the server re-renders the page,
// so a link always means the same report; the old numbers stay, dimmed,
// until the new ones arrive (brief, Motion). Stitch's #2F7EDA words fall
// under 4.5:1, so labels use #2777D2 and controls keep #2F7EDA.

const CsvExportDialog = dynamic(
  () => import("@/features/timesheets/components/csv-export-dialog").then((m) => m.CsvExportDialog),
  { ssr: false },
);

type Next = Partial<Record<
  "from" | "to" | "scope" | "teamId" | "userId" | "counts" | "groupBy" | "projectId" | "activityId" | "clientId" | "page" | "limit" | "back",
  string | undefined
>>;

/** The page's query as the server resolved it, so every link is explicit. */
function queryOf(r: TimeReportDto, back: string | null): Record<string, string> {
  const q: Record<string, string> = { from: r.period.from, to: r.period.to, scope: r.scope.kind };
  if (r.scope.teamId) q.teamId = r.scope.teamId;
  if (r.scope.userId) q.userId = r.scope.userId;
  if (r.counts !== "all") q.counts = r.counts;
  q.groupBy = r.groupBy;
  if (r.filters.project) q.projectId = r.filters.project.id;
  if (r.filters.activity) q.activityId = r.filters.activity.id;
  if (r.filters.client) q.clientId = r.filters.client.id;
  if (r.groups.page > 1) q.page = String(r.groups.page);
  if (r.groupBy === "person" && r.groups.limit !== 25) q.limit = String(r.groups.limit);
  if (back) q.back = back;
  return q;
}

function qs(q: Record<string, string>, next: Next): string {
  const merged: Record<string, string | undefined> = { ...q, ...next };
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
  return sp.toString();
}

const PILL =
  "inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E8EAED] bg-surface px-3 text-[13px] font-medium text-[#2E3440] transition-colors hover:bg-[#F8F9FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50 dark:border-border dark:text-foreground-soft dark:hover:bg-muted";
const SEG_WRAP = "inline-flex h-9 shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full bg-[#F1F3F5] p-[3px] dark:bg-muted";
const SEG_BTN =
  "inline-flex h-[30px] shrink-0 items-center whitespace-nowrap rounded-full text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus motion-reduce:transition-none";
const SEG_ON = "bg-surface font-semibold text-[#2777D2] shadow-[0_1px_2px_rgba(16,24,40,0.06)] dark:text-primary-ink";
const SEG_OFF = "font-medium text-[#5F6672] hover:text-[#2E3440] dark:text-muted-foreground dark:hover:text-foreground";
const MUTED = "text-[#5F6672] dark:text-muted-foreground";
const INK = "text-[#0B0D12] dark:text-foreground";
const CORAL = "font-semibold text-[#C0392B] dark:text-[#F4A3A1]";
const CAVEAT = "Leave and holidays aren't synced from HR (HROne), so they aren't taken off.";

const GROUP_LABEL: Record<ReportGroupKind, string> = { person: "Person", project: "Project", activity: "Activity", client: "Client" };
const ALL_OF: Record<ReportGroupKind, string> = { person: "people", project: "projects", activity: "activities", client: "clients" };

export function TimeReportsView({
  report: r,
  access,
  items,
  back,
  backLabel,
  rangeError,
}: {
  report: TimeReportDto;
  access: TimesheetTabsAccess;
  /** The drill-down's first page of work items (scope=person). */
  items: TimeReportItemsPage | null;
  /** The query of the view a drill-down came from, for its breadcrumb. */
  back: string | null;
  backLabel: string | null;
  rangeError: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [exporting, setExporting] = useState(false);
  const q = queryOf(r, back);
  const href = (next: Next) => `/timesheets/reports?${qs(q, next)}`;
  const go = (next: Next) => startTransition(() => router.push(href(next)));
  const drill = r.scope.kind === "person";
  const nothing = r.totals.loggedMinutes === 0;
  const exportQs = qs(q, { page: undefined, limit: undefined, back: undefined });
  const filename = reportFileName(r.scope.label, r.period.from, r.period.to);
  const countsLabel = r.counts === "approved" ? "Approved only" : "All logged";

  const exportButton = (
    <button type="button" disabled={nothing} onClick={() => setExporting(true)} className={cn(PILL, "px-3.5")}>
      <MaterialSymbol name={ms.download} size={16} className={MUTED} />
      <span>Export CSV</span>
    </button>
  );

  return (
    <div className="-my-1 flex flex-col gap-4">
      <TimesheetsHeader active="reports" access={access} actions={drill ? undefined : exportButton} />

      {rangeError && (
        <p role="alert" className="rounded-[10px] bg-[#FDECEA] px-3.5 py-2.5 text-[13px] text-[#C0392B] dark:bg-danger-tint dark:text-[#F4A3A1]">
          {rangeError}
        </p>
      )}

      {drill ? (
        <PersonHeader r={r} back={back} backLabel={backLabel} go={go} href={href} countsLabel={countsLabel} exportButton={exportButton} />
      ) : (
        <Toolbar r={r} go={go} href={href} />
      )}

      <div className={cn("flex flex-col gap-4 transition-opacity duration-150 motion-reduce:transition-none", pending && "opacity-60")}>
        <Tiles r={r} />
        <LoggedByDayCard r={r} countsLabel={countsLabel} />
        {drill ? (
          <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
            {items && <WorkItemsCard key={exportQs} r={r} initial={items} />}
            <WeeksCard r={r} />
          </div>
        ) : nothing ? null : r.groupBy === "person" ? (
          <PeopleTable r={r} href={href} go={go} back={qs(q, {})} />
        ) : (
          <GroupTable r={r} href={href} />
        )}
      </div>

      {exporting && (
        <CsvExportDialog
          open={exporting}
          onOpenChange={setExporting}
          title="Export time report"
          summary={`${r.scope.label} · ${rangeLabel(r.period.from, r.period.to)} · ${countsLabel}`}
          choices={[
            {
              id: "summary",
              title: "Summary",
              body: `The table as on screen, all ${r.groups.total.toLocaleString("en-US")} row${r.groups.total === 1 ? "" : "s"} plus totals. Grouped by ${GROUP_LABEL[r.groupBy].toLowerCase()}.`,
              columns: summaryColumns(r.groupBy),
              href: `/api/timesheets/reports/export?${exportQs}&kind=summary`,
              filename,
            },
            {
              id: "detail",
              title: "Detailed",
              body: `One row per work log — ${r.totals.logCount.toLocaleString("en-US")} row${r.totals.logCount === 1 ? "" : "s"}.`,
              columns: DETAIL_COLUMNS,
              href: `/api/timesheets/reports/export?${exportQs}&kind=detail`,
              filename,
            },
          ]}
        />
      )}
    </div>
  );
}

// ── Toolbar (31, 31f) ───────────────────────────────────────────────────────

function FilterChips({ r, href }: { r: TimeReportDto; href: (next: Next) => string }) {
  const chips = (
    [
      ["projectId", r.filters.project],
      ["activityId", r.filters.activity],
      ["clientId", r.filters.client],
    ] as const
  ).flatMap(([key, ref]) => (ref ? [{ key, label: ref.name }] : []));
  return chips.map((c) => (
    <span
      key={c.key}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#EAF2FD] pl-3 pr-1 text-xs font-semibold text-[#1C64C8] dark:bg-accent-tint dark:text-primary-ink"
    >
      <span>{c.label}</span>
      <Link
        href={href({ [c.key]: undefined, page: undefined })}
        aria-label={`Remove filter ${c.label}`}
        className="flex size-6 items-center justify-center rounded-full hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:hover:bg-white/10"
      >
        ✕
      </Link>
    </span>
  ));
}

function Toolbar({ r, go, href }: { r: TimeReportDto; go: (next: Next) => void; href: (next: Next) => string }) {
  const onePerson = r.scope.kind === "me";
  const groupings: ReportGroupKind[] = onePerson ? ["project", "activity", "client"] : ["person", "project", "activity", "client"];
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {r.canSeeOthers ? (
          <ScopePicker r={r} go={go} />
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-[#2E3440] dark:text-foreground-soft">
            <MaterialSymbol name={ms.person} size={18} className={MUTED} />
            <span>Your time</span>
          </span>
        )}
        <Steppers r={r} go={go} />
        <PeriodPicker r={r} go={go} />
        <CountsToggle r={r} go={go} />
        <div role="group" aria-label="Group by" className={cn(SEG_WRAP, "pl-2.5")}>
          <span className={cn("mr-1 text-xs font-medium", MUTED)}>Group by:</span>
          {groupings.map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={r.groupBy === g}
              onClick={() => go({ groupBy: g, page: undefined })}
              className={cn(SEG_BTN, "px-2.5", r.groupBy === g ? SEG_ON : SEG_OFF)}
            >
              {GROUP_LABEL[g]}
            </button>
          ))}
        </div>
        <FilterChips r={r} href={href} />
      </div>
      {!r.canSeeOthers && (
        <p className={cn("flex items-center gap-1.5 pl-0.5 text-xs", MUTED)}>
          <MaterialSymbol name={ms.info} size={15} />
          <span>You can see your own time. Team managers, and people HR gives access to, see their teams.</span>
        </p>
      )}
    </div>
  );
}

function ScopePicker({ r, go }: { r: TimeReportDto; go: (next: Next) => void }) {
  const ids = new Set(r.teams.map((t) => t.id));
  const ordered: { id: string; name: string; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const t of r.teams.filter((x) => (parent === null ? !x.parentId || !ids.has(x.parentId) : x.parentId === parent))) {
      ordered.push({ id: t.id, name: t.name, depth });
      walk(t.id, depth + 1);
    }
  };
  walk(null, 0);
  const value = r.scope.kind === "team" ? `team:${r.scope.teamId}` : r.scope.kind;
  return (
    <span className="relative inline-flex">
      <span aria-hidden className={PILL}>
        <MaterialSymbol name={ms.group} size={16} className={MUTED} />
        <span>{r.scope.label}</span>
        <span className={cn("text-[11px]", MUTED)}>▾</span>
      </span>
      <select
        aria-label="Whose time"
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          if (v.startsWith("team:")) go({ scope: "team", teamId: v.slice(5), userId: undefined, groupBy: "person", page: undefined, back: undefined });
          else go({ scope: v, teamId: undefined, userId: undefined, groupBy: v === "me" ? "project" : "person", page: undefined, back: undefined });
        }}
        className="absolute inset-0 cursor-pointer appearance-none rounded-full opacity-0 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-focus"
      >
        <option value="me">Your time</option>
        {ordered.map((t) => (
          <option key={t.id} value={`team:${t.id}`}>
            {`${"  ".repeat(t.depth)}${t.name}`}
          </option>
        ))}
        {r.everyone && <option value="everyone">Everyone</option>}
      </select>
    </span>
  );
}

function Steppers({ r, go }: { r: TimeReportDto; go: (next: Next) => void }) {
  const step = (d: -1 | 1) => {
    const n = stepRange(r.period.from, r.period.to, d);
    go({ from: n.from, to: n.to, page: undefined });
  };
  const circle = cn(PILL, "w-8 justify-center px-0 text-[15px] h-8");
  return (
    <div className="flex items-center gap-1">
      <button type="button" aria-label="Previous period" onClick={() => step(-1)} className={circle}>
        ‹
      </button>
      <button type="button" aria-label="Next period" onClick={() => step(1)} className={circle}>
        ›
      </button>
    </div>
  );
}

function PeriodPicker({ r, go }: { r: TimeReportDto; go: (next: Next) => void }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(r.period.from);
  const [to, setTo] = useState(r.period.to);
  const label = periodButtonLabel(r.period.from, r.period.to, r.period.today, r.workingWeek.weekStartDay);
  const pick = (p: Preset) => {
    const range = presetRange(p, r.period.today, r.workingWeek.weekStartDay);
    setOpen(false);
    go({ from: range.from, to: range.to, page: undefined });
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={cn(PILL, "tabular-nums")} aria-label={`Period: ${label}`}>
        <MaterialSymbol name={ms.calendar_today} size={16} className={MUTED} />
        <span>{label}</span>
        <span className={cn("text-[11px]", MUTED)}>▾</span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-2">
        <ul className="flex flex-col">
          {(Object.keys(PRESET_LABEL) as Preset[]).map((p) => (
            <li key={p}>
              <button
                type="button"
                onClick={() => pick(p)}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[13px] hover:bg-[#F8F9FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:hover:bg-muted"
              >
                <span className="font-medium">{PRESET_LABEL[p]}</span>
                <span className={cn("tabular-nums text-xs", MUTED)}>
                  {(() => {
                    const range = presetRange(p, r.period.today, r.workingWeek.weekStartDay);
                    return rangeLabel(range.from, range.to);
                  })()}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <form
          className="mt-1 flex flex-col gap-2 border-t border-[#E8EAED] px-3 pb-1 pt-3 dark:border-border"
          onSubmit={(e) => {
            e.preventDefault();
            setOpen(false);
            go({ from, to, page: undefined });
          }}
        >
          <span className={cn("text-xs font-semibold uppercase tracking-[0.04em]", MUTED)}>Custom range</span>
          <div className="flex items-center gap-2">
            <input
              type="date"
              aria-label="From"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="h-8 min-w-0 flex-1 rounded-lg border border-[#E8EAED] bg-surface px-2 text-[13px] dark:border-border"
            />
            <span className={MUTED}>–</span>
            <input
              type="date"
              aria-label="To"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="h-8 min-w-0 flex-1 rounded-lg border border-[#E8EAED] bg-surface px-2 text-[13px] dark:border-border"
            />
          </div>
          <p className={cn("text-xs", MUTED)}>Up to 366 days.</p>
          <button type="submit" disabled={!from || !to} className={cn(PRIMARY, "h-8 self-end px-4 text-xs")}>
            Apply
          </button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

function CountsToggle({ r, go, size = "sm" }: { r: TimeReportDto; go: (next: Next) => void; size?: "sm" | "md" }) {
  return (
    <div role="group" aria-label="Counts" className={SEG_WRAP}>
      {(["all", "approved"] as const).map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={r.counts === c}
          onClick={() => go({ counts: c === "all" ? undefined : c, page: undefined })}
          className={cn(SEG_BTN, "px-3", size === "md" && "text-[13px]", r.counts === c ? SEG_ON : SEG_OFF)}
        >
          {c === "all" ? "All logged" : "Approved only"}
        </button>
      ))}
    </div>
  );
}

// ── Drill-down head (31c) ───────────────────────────────────────────────────

function PersonHeader({
  r,
  back,
  backLabel,
  go,
  href,
  countsLabel,
  exportButton,
}: {
  r: TimeReportDto;
  back: string | null;
  backLabel: string | null;
  go: (next: Next) => void;
  href: (next: Next) => string;
  countsLabel: string;
  exportButton: React.ReactNode;
}) {
  const p = r.person;
  return (
    <div className="flex flex-col gap-2.5">
      {back && backLabel && (
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 whitespace-nowrap text-[13px]">
          <Link href={`/timesheets/reports?${back}`} className="font-medium text-[#1F63B8] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink">
            ‹ {backLabel}
          </Link>
          <span className={MUTED}>›</span>
          <span className={cn("font-medium", INK)} aria-current="page">
            {p?.name ?? r.scope.label}
          </span>
        </nav>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <UserAvatar name={p?.name ?? r.scope.label} src={p?.avatarUrl} className="size-10 text-sm font-semibold" />
          <div className="flex flex-col gap-0.5">
            <h2 className={cn("text-xl font-semibold leading-[1.2]", INK)}>{p?.name ?? r.scope.label}</h2>
            <span className={cn("text-[13px]", MUTED)}>
              {[p?.team ?? "No team", p && !p.active ? "Deactivated" : null].filter(Boolean).join(" · ")}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Steppers r={r} go={go} />
          <PeriodPicker r={r} go={go} />
          <CountsToggle r={r} go={go} size="md" />
          {/* The filters the drill-down kept from the list (T-19). */}
          <FilterChips r={r} href={href} />
          {exportButton}
        </div>
      </div>
      <span className="sr-only">{countsLabel}</span>
    </div>
  );
}

// ── Tiles ───────────────────────────────────────────────────────────────────

function Tile({
  icon,
  tint,
  label,
  value,
  note,
  caveat,
}: {
  icon: MaterialSymbolName;
  tint: string;
  label: string;
  value: string;
  note: string;
  caveat?: string;
}) {
  return (
    <div className="flex items-start gap-3 rounded-[14px] border border-[#E8EAED] bg-surface px-4 py-3.5 dark:border-border">
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-[10px]", tint)}>
        <MaterialSymbol name={icon} size={20} />
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className={cn("text-[13px] font-medium", MUTED)}>{label}</span>
        <span className={cn("text-[26px] font-semibold leading-[1.15] tracking-[-0.015em] tabular-nums", INK)}>{value}</span>
        <span className={cn("text-xs tabular-nums", MUTED)}>{note}</span>
        {caveat && <span className={cn("text-[11px] leading-[1.3]", MUTED)}>{caveat}</span>}
      </div>
    </div>
  );
}

function Tiles({ r }: { r: TimeReportDto }) {
  const t = r.totals;
  const onePerson = r.scope.kind === "me" || r.scope.kind === "person";
  const partial = r.period.expectedThrough !== null && r.period.expectedThrough < r.period.to;
  const days = r.workingWeek.workingDays;
  const daysText = `${days.toLocaleString("en-US")} working day${days === 1 ? "" : "s"}`;
  const nonBillable = t.loggedMinutes - t.billableMinutes;
  const narrowed = Boolean(r.filters.project || r.filters.activity || r.filters.client);
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Tile
        icon={ms.schedule_fill1}
        tint="bg-[#EAF3FD] text-[#2F7EDA] dark:bg-accent-tint dark:text-primary-ink"
        label="Logged"
        value={bigHoursLabel(t.loggedMinutes)}
        note={
          onePerson
            ? t.loggedMinutes === 0
              ? "Nothing logged yet"
              : `on ${t.daysLogged.toLocaleString("en-US")} day${t.daysLogged === 1 ? "" : "s"}`
            : `${t.peopleWithTime.toLocaleString("en-US")} of ${t.peopleInScope.toLocaleString("en-US")} people ${r.counts === "approved" ? "have approved time" : "logged time"}`
        }
      />
      <Tile
        icon={ms.sell_fill1}
        tint="bg-[#EBF9EE] text-[#2F9E44] dark:bg-success-tint dark:text-success-ink"
        label="Billable"
        value={t.loggedMinutes === 0 ? "—" : bigHoursLabel(t.billableMinutes)}
        note={t.loggedMinutes === 0 ? "Nothing to split yet" : `${percentLabel(t.billableShare)} · non-billable ${bigHoursLabel(nonBillable)}`}
      />
      <Tile
        icon={ms.target_fill1}
        tint="bg-[#F3F0FF] text-[#7950F2] dark:bg-[color-mix(in_srgb,#7950F2_18%,transparent)] dark:text-[#B197FC]"
        label="Logged vs expected"
        value={narrowed || t.expectedMinutes === 0 ? "—" : percentLabel(ratio(t.loggedMinutes, t.expectedMinutes))}
        note={
          narrowed
            ? `Expected covers all work, not one ${r.filters.project ? "project" : r.filters.activity ? "activity" : "client"}`
            : t.expectedMinutes === 0
            ? "Nothing expected in this period yet"
            : partial
              ? `of ${bigHoursLabel(t.expectedMinutes)} expected to date · ${daysText}`
              : `of ${bigHoursLabel(t.expectedMinutes)} expected`
        }
        caveat={r.hrConnected ? undefined : CAVEAT}
      />
      {onePerson ? (
        <Tile
          icon={ms.event_available_fill1}
          tint="bg-[#FFF4E6] text-[#F76707] dark:bg-cat-orange-tint dark:text-cat-orange-ink"
          label="Days logged"
          value={t.daysLogged.toLocaleString("en-US")}
          note={`of ${daysText}${partial ? " so far" : ""}`}
        />
      ) : (
        <Tile
          icon={ms.group_fill1}
          tint="bg-[#FFF4E6] text-[#E8590C] dark:bg-cat-orange-tint dark:text-cat-orange-ink"
          label="People"
          value={t.peopleInScope.toLocaleString("en-US")}
          note={
            t.peopleInScope - t.peopleWithTime > 0
              ? `${(t.peopleInScope - t.peopleWithTime).toLocaleString("en-US")} ${r.counts === "approved" ? "without approved time" : "logged nothing"}`
              : "Everyone logged time"
          }
        />
      )}
    </div>
  );
}

// ── Chart (31, 31f) ─────────────────────────────────────────────────────────

function LoggedByDayCard({ r, countsLabel }: { r: TimeReportDto; countsLabel: string }) {
  const { bucket, points } = r.series;
  const title = bucket === "week" ? "Logged by week" : "Logged by day";
  if (r.totals.loggedMinutes === 0) {
    const own = r.scope.kind === "me";
    return (
      <section className="flex flex-col rounded-[14px] border border-[#E8EAED] bg-surface p-5 dark:border-border">
        <h2 className={cn("text-base font-semibold", INK)}>{title}</h2>
        <div className="flex h-[260px] flex-col items-center justify-center gap-2.5 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-[#E6F5F4] text-[#1A9C95] dark:bg-[color-mix(in_srgb,#1A9C95_18%,transparent)] dark:text-[#5CCFC8]">
            <MaterialSymbol name={ms.schedule} size={24} />
          </span>
          <div className="flex flex-col gap-1">
            <p className={cn("text-base font-semibold", INK)}>
              Nothing {r.counts === "approved" ? "approved" : "logged"} between {rangeLabel(r.period.from, r.period.to).replace(" – ", " and ")}
            </p>
            <p className={cn("text-sm", MUTED)}>
              {own ? "Time you log on My timesheet appears here." : "Time logged in this period appears here."}
            </p>
          </div>
          {own && (
            <Link href="/timesheets" className={cn(PRIMARY, "mt-1.5 h-9 px-[18px]")}>
              Go to My timesheet
            </Link>
          )}
        </div>
      </section>
    );
  }
  const people = r.scope.people;
  const caption = [
    r.scope.kind === "person" ? (r.person?.name ?? r.scope.label) : r.scope.kind === "me" ? "Your time" : `${people.toLocaleString("en-US")} ${people === 1 ? "person" : "people"}`,
    `${r.workingWeek.workingDays.toLocaleString("en-US")} working day${r.workingWeek.workingDays === 1 ? "" : "s"}`,
    countsLabel,
  ].join(" · ");
  return (
    <section className="flex flex-col gap-2.5 rounded-[14px] border border-[#E8EAED] bg-surface px-5 py-4 dark:border-border">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={cn("text-base font-semibold", INK)}>{title}</h2>
        <div className={cn("flex items-center gap-4 text-xs", MUTED)} aria-hidden>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-sm bg-[#2F7EDA] dark:bg-brand" />
            Billable
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-sm bg-[#15AABF] dark:bg-cat-cyan" />
            Non-billable
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-4 border-t-[1.5px] border-dashed border-[#5F6672] dark:border-muted-foreground" />
            Expected
          </span>
        </div>
      </div>
      <Chart
        buildOption={(theme) => loggedByDayOption(points, bucket, theme)}
        height={220}
        summary={loggedByDaySummary(points, bucket)}
      />
      <p className={cn("text-xs tabular-nums", MUTED)}>{caption}</p>
    </section>
  );
}

// ── Person grouping (31) ────────────────────────────────────────────────────

function PeopleTable({ r, href, go, back }: { r: TimeReportDto; href: (next: Next) => string; go: (next: Next) => void; back: string }) {
  const t = r.totals;
  const { page, limit, total, items } = r.groups;
  const pages = Math.max(1, Math.ceil(total / limit));
  const cell = "px-3 text-right";
  // The drill-down keeps the project, activity and client filters (T-19).
  const personHref = (g: TimeReportGroup) =>
    href({ scope: "person", userId: g.id ?? undefined, teamId: undefined, groupBy: undefined, page: undefined, limit: undefined, back });
  const narrowed = Boolean(r.filters.project || r.filters.activity || r.filters.client);
  return (
    <div className={CARD}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1080px] table-fixed border-collapse text-[13px] tabular-nums">
          <colgroup>
            <col className="w-[220px]" />
            <col className="w-[165px]" />
            <col className="w-[125px]" />
            <col className="w-[115px]" />
            <col className="w-[125px]" />
            <col className="w-[125px]" />
            <col className="w-[115px]" />
            <col className="w-[125px]" />
            <col className="w-11" />
          </colgroup>
          <thead>
            <tr className={HEAD}>
              <th scope="col" className="pl-4 pr-3">Person</th>
              <th scope="col" className="px-2.5">Team</th>
              <th scope="col" className={cell}>Logged</th>
              <th scope="col" className={cell}>Expected</th>
              <th scope="col" className={cell}>Vs expected</th>
              <th scope="col" className={cell}>Billable</th>
              <th scope="col" className={cell}>Billable %</th>
              <th scope="col" className={cell}>Days logged</th>
              <th scope="col"><span className="sr-only">Open</span></th>
            </tr>
          </thead>
          <tbody>
            <tr className={cn("h-12 border-b border-[#E8EAED] bg-[#F8F9FA] font-semibold dark:border-border dark:bg-surface-sunken", INK)}>
              <td className="pl-4 pr-3">All {t.peopleInScope.toLocaleString("en-US")} people</td>
              <td className="px-2.5" />
              <td className={cell}>{bigHoursLabel(t.loggedMinutes)}</td>
              <td className={cell}>{narrowed ? <NotMeaningful /> : bigHoursLabel(t.expectedMinutes)}</td>
              <td className={cell}>{narrowed ? <NotMeaningful /> : percentLabel(t.loggedVsExpected)}</td>
              <td className={cell}>{bigHoursLabel(t.billableMinutes)}</td>
              <td className={cell}>{percentLabel(t.billableShare)}</td>
              <td className={cell}>—</td>
              <td />
            </tr>
            {items.map((g) => {
              const vs = narrowed ? null : ratio(g.loggedMinutes, g.expectedMinutes ?? 0);
              const link = personHref(g);
              return (
                <tr
                  key={g.id}
                  onClick={() => go({ scope: "person", userId: g.id ?? undefined, teamId: undefined, groupBy: undefined, page: undefined, limit: undefined, back })}
                  className="h-12 cursor-pointer border-b border-[#E8EAED] transition-colors last:border-b-0 hover:bg-[#F8F9FA] dark:border-border dark:hover:bg-muted"
                >
                  <td className="pl-4 pr-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <UserAvatar name={g.label} src={g.avatarUrl} className="size-7 text-[11px] font-semibold" />
                      <Link
                        href={link}
                        onClick={(e) => e.stopPropagation()}
                        className={cn("truncate font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus", INK)}
                      >
                        {g.label}
                      </Link>
                    </div>
                  </td>
                  <td className={cn("truncate px-2.5", MUTED)}>{g.sublabel ?? "—"}</td>
                  <td className={cn(cell, "font-medium", INK)}>{bigHoursLabel(g.loggedMinutes)}</td>
                  <td className={cn(cell, MUTED)}>{narrowed ? <NotMeaningful /> : bigHoursLabel(g.expectedMinutes ?? 0)}</td>
                  <td className={cn(cell, vs !== null && vs > 1 ? CORAL : cn("font-medium", INK))}>{narrowed ? <NotMeaningful /> : percentLabel(vs)}</td>
                  <td className={cn(cell, INK)}>{bigHoursLabel(g.billableMinutes)}</td>
                  <td className={cn(cell, MUTED)}>{percentLabel(ratio(g.billableMinutes, g.loggedMinutes))}</td>
                  <td className={cn(cell, INK)}>{g.daysLogged.toLocaleString("en-US")}</td>
                  <td className={cn("pl-1 pr-3 text-center", MUTED)} aria-hidden>
                    ›
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <PillPagination
        label="Report pages"
        noun="People"
        page={page}
        pages={pages}
        from={total === 0 ? 0 : (page - 1) * limit + 1}
        to={Math.min(total, page * limit)}
        total={total}
        pageSize={limit}
        onPage={(n) => go({ page: n > 1 ? String(n) : undefined })}
        onPageSize={(n) => go({ limit: n === 25 ? undefined : String(n), page: undefined })}
        sizes={[10, 25, 50, 100]}
        caret="glyph"
        className="border-t border-[#E8EAED] px-4 dark:border-border"
      />
    </div>
  );
}

// ── Project / activity / client grouping (31b, 31d) ─────────────────────────

function ShareBar({ share }: { share: number | null }) {
  const pct = share === null ? 0 : share * 100;
  return (
    <div className="flex items-center justify-end gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[#F1F3F5] dark:bg-muted" aria-hidden>
        <div className="h-full rounded-full bg-[#2F7EDA] dark:bg-brand" style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <span className={cn("w-[46px] text-right", INK)}>{share === null ? "—" : `${pct.toFixed(1)}%`}</span>
    </div>
  );
}

function GroupTable({ r, href }: { r: TimeReportDto; href: (next: Next) => string }) {
  const t = r.totals;
  const kind = r.groupBy;
  const second = { project: "Client", activity: "Category", client: "Projects", person: "" }[kind];
  const filterKey = { project: "projectId", activity: "activityId", client: "clientId", person: "userId" }[kind] as "projectId" | "activityId" | "clientId";
  const cell = "px-3 text-right";

  // 36 §5: activity rows sit under their category, the categories by size.
  let rows: ({ type: "row"; g: TimeReportGroup } | { type: "category"; name: string; minutes: number })[] = r.groups.items.map((g) => ({ type: "row" as const, g }));
  if (kind === "activity") {
    const byCategory = new Map<string, TimeReportGroup[]>();
    const none: TimeReportGroup[] = [];
    for (const g of r.groups.items) {
      if (!g.id) none.push(g);
      else byCategory.set(g.sublabel ?? "", [...(byCategory.get(g.sublabel ?? "") ?? []), g]);
    }
    rows = [...byCategory.entries()]
      .map(([name, gs]) => ({ name, gs, minutes: gs.reduce((n, g) => n + g.loggedMinutes, 0) }))
      .sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name))
      .flatMap(({ name, gs, minutes }) => [{ type: "category" as const, name, minutes }, ...gs.map((g) => ({ type: "row" as const, g }))]);
    rows.push(...none.map((g) => ({ type: "row" as const, g })));
  }

  const note = {
    project: "Click a project to see who logged its time.",
    activity: "Click an activity to see who logged its time.",
    client: "Clients with no time in this period aren't listed. Click a client to see who logged its time.",
    person: "",
  }[kind];

  return (
    <div className="flex flex-col gap-2.5">
      <div className={CARD}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] table-fixed border-collapse text-[13px] tabular-nums">
            <colgroup>
              <col className="w-[260px]" />
              <col className="w-[180px]" />
              <col className="w-[130px]" />
              <col className="w-[180px]" />
              <col className="w-[130px]" />
              <col className="w-[110px]" />
              <col className="w-[90px]" />
              <col className="w-9" />
            </colgroup>
            <thead>
              <tr className={HEAD}>
                <th scope="col" className="pl-4 pr-3">{GROUP_LABEL[kind]}</th>
                <th scope="col" className="px-3">{second}</th>
                <th scope="col" className={cell}>Logged</th>
                <th scope="col" className={cell}>Share</th>
                <th scope="col" className={cell}>Billable</th>
                <th scope="col" className={cell}>Billable %</th>
                <th scope="col" className={cell}>People</th>
                <th scope="col"><span className="sr-only">Filter</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) =>
                row.type === "category" ? (
                  <tr key={`c-${row.name}`} className="h-9 border-b border-[#E8EAED] bg-[#FBFBFC] dark:border-border dark:bg-surface-sunken">
                    <th scope="rowgroup" colSpan={8} className={cn("pl-4 text-left text-xs font-semibold uppercase tracking-[0.04em]", MUTED)}>
                      {row.name} · {bigHoursLabel(row.minutes)}
                    </th>
                  </tr>
                ) : (
                  <GroupRow key={row.g.id ?? "none"} g={row.g} filterHref={row.g.id ? href({ [filterKey]: row.g.id, groupBy: "person", page: undefined }) : null} cell={cell} />
                ),
              )}
              <tr className={cn("h-12 border-[#E8EAED] bg-[#F8F9FA] font-semibold dark:bg-surface-sunken", INK)}>
                <td className="pl-4 pr-3">All {ALL_OF[kind]}</td>
                <td className="px-3" />
                <td className={cell}>{bigHoursLabel(t.loggedMinutes)}</td>
                <td className={cell}>{t.loggedMinutes > 0 ? "100%" : "—"}</td>
                <td className={cell}>{bigHoursLabel(t.billableMinutes)}</td>
                <td className={cell}>{percentLabel(t.billableShare)}</td>
                <td className={cell}>{t.peopleWithTime.toLocaleString("en-US")}</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
        <div className="flex h-11 items-center border-t border-[#E8EAED] px-4 dark:border-border">
          <span className={cn("text-[13px] tabular-nums", MUTED)}>
            Showing {r.groups.total.toLocaleString("en-US")} group{r.groups.total === 1 ? "" : "s"}
          </span>
        </div>
      </div>
      <p className={cn("pl-0.5 text-xs", MUTED)}>{note}</p>
    </div>
  );
}

function GroupRow({ g, filterHref, cell }: { g: TimeReportGroup; filterHref: string | null; cell: string }) {
  const router = useRouter();
  const name =
    g.id === null ? (
      <span className={cn("flex items-center gap-2 italic", MUTED)}>
        <MaterialSymbol name={ms.category} size={16} />
        <span>{g.kind === "project" ? "No project (activities)" : g.label}</span>
      </span>
    ) : (
      <span className="flex min-w-0 items-center gap-2">
        {g.code && (
          <span className="shrink-0 rounded-md bg-[#F1F3F5] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#2E3440] dark:bg-muted dark:text-foreground-soft">
            {g.code}
          </span>
        )}
        {filterHref ? (
          <Link
            href={filterHref}
            onClick={(e) => e.stopPropagation()}
            className={cn("truncate font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus", INK)}
          >
            {g.label}
          </Link>
        ) : (
          <span className={cn("truncate font-medium", INK)}>{g.label}</span>
        )}
        {g.archived && <Chip tone="grey">Archived</Chip>}
      </span>
    );
  return (
    <tr
      onClick={filterHref ? () => router.push(filterHref) : undefined}
      className={cn(
        "h-[52px] border-b border-[#E8EAED] dark:border-border",
        filterHref && "cursor-pointer transition-colors hover:bg-[#F8F9FA] dark:hover:bg-muted",
      )}
    >
      <td className="pl-4 pr-3">{name}</td>
      <td className={cn("truncate px-3", MUTED)} title={g.sublabel ?? undefined}>
        {g.kind === "activity" ? (g.id ? (g.sublabel ?? "—") : "Issue lines") : (g.sublabel ?? "—")}
      </td>
      <td className={cn(cell, "font-semibold", INK)}>{bigHoursLabel(g.loggedMinutes)}</td>
      <td className="px-3">
        <ShareBar share={g.share} />
      </td>
      <td className={cn(cell, INK)}>{bigHoursLabel(g.billableMinutes)}</td>
      <td className={cn(cell, INK)}>{percentLabel(ratio(g.billableMinutes, g.loggedMinutes))}</td>
      <td className={cn(cell, INK)}>{g.people.toLocaleString("en-US")}</td>
      <td className={cn("pr-3.5 text-right text-[15px]", MUTED)} aria-hidden>
        {filterHref ? "›" : ""}
      </td>
    </tr>
  );
}

// ── Drill-down cards (31c) ──────────────────────────────────────────────────

function billableChip(item: TimeReportItem) {
  if (item.billableMinutes === 0) return <Chip tone="grey">Non-billable</Chip>;
  if (item.billableMinutes >= item.loggedMinutes) return <Chip tone="green">Billable</Chip>;
  return <Chip tone="blue">{bigHoursLabel(item.billableMinutes)} billable</Chip>;
}

function WorkItemsCard({ r, initial }: { r: TimeReportDto; initial: TimeReportItemsPage }) {
  const userId = r.scope.userId ?? r.person?.id ?? "";
  const { data, page, busy, goTo } = useCursorPages({
    initial,
    initialSize: 25,
    load: async (cursor, limit) => {
      const sp = new URLSearchParams({ userId, from: r.period.from, to: r.period.to, limit: String(limit) });
      if (r.counts !== "all") sp.set("counts", r.counts);
      if (r.filters.project) sp.set("projectId", r.filters.project.id);
      if (r.filters.activity) sp.set("activityId", r.filters.activity.id);
      if (r.filters.client) sp.set("clientId", r.filters.client.id);
      if (cursor) sp.set("cursor", cursor);
      const res = await fetch(`/api/timesheets/reports/items?${sp.toString()}`);
      if (!res.ok) throw new Error("Could not load work items.");
      return (await res.json()) as TimeReportItemsPage;
    },
  });
  const total = initial.total;
  const pages = Math.max(1, Math.ceil(total / 25));
  return (
    <section className={cn(CARD, "xl:basis-[60%] xl:shrink-0", busy && "opacity-60")}>
      <h3 className={cn("px-4 pb-3 pt-4 text-base font-semibold", INK)}>Work items</h3>
      <table className="w-full table-fixed border-collapse text-[13px] tabular-nums">
        <colgroup>
          <col />
          <col className="w-[150px]" />
          <col className="w-[84px]" />
          <col className="w-[132px]" />
        </colgroup>
        <thead>
          <tr className={cn(HEAD, "border-t")}>
            <th scope="col" className="pl-4 pr-3">Issue or activity</th>
            <th scope="col" className="px-2.5">Project</th>
            <th scope="col" className="px-2.5 text-right">Logged</th>
            <th scope="col" className="pl-2.5 pr-4 text-right">Billable</th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((item, i) => (
            <tr key={`${item.issueId ?? item.title}-${i}`} className="h-[46px] border-b border-[#E8EAED] dark:border-border">
              <td className="pl-4 pr-3">
                <div className="flex min-w-0 items-center gap-2">
                  {item.issueKey ? (
                    <span className="shrink-0 whitespace-nowrap rounded-md bg-[#F1F3F5] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#2E3440] dark:bg-muted dark:text-foreground-soft">
                      {item.issueKey}
                    </span>
                  ) : null}
                  {item.issueId && item.issueProjectId ? (
                    <Link
                      href={`/projects/${item.issueProjectId}/issues/${item.issueId}`}
                      className={cn("truncate rounded font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus", INK)}
                    >
                      {item.title}
                    </Link>
                  ) : (
                    <span className={cn("truncate font-medium", INK)}>{item.title}</span>
                  )}
                  {item.kind === "activity" && <span className={cn("shrink-0", MUTED)}>· Activity</span>}
                </div>
              </td>
              <td className={cn("truncate px-2.5", MUTED)} title={item.project ?? undefined}>
                {item.project ?? ""}
              </td>
              <td className={cn("whitespace-nowrap px-2.5 text-right font-semibold", INK)}>{bigHoursLabel(item.loggedMinutes)}</td>
              <td className="whitespace-nowrap pl-2.5 pr-4 text-right">{billableChip(item)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {total > 25 ? (
        <PillPagination
          label="Work item pages"
          noun="Items"
          page={page}
          pages={pages}
          from={(page - 1) * 25 + 1}
          to={Math.min(total, (page - 1) * 25 + data.items.length)}
          total={total}
          pageSize={25}
          onPage={goTo}
          onPageSize={() => undefined}
          sizes={[]}
          caret="glyph"
          className="px-4"
        />
      ) : (
        <p className={cn("px-4 py-3 text-xs tabular-nums", MUTED)}>
          {total.toLocaleString("en-US")} item{total === 1 ? "" : "s"} · {bigHoursLabel(r.totals.loggedMinutes)}
        </p>
      )}
    </section>
  );
}

function WeeksCard({ r }: { r: TimeReportDto }) {
  return (
    <section className={cn(CARD, "flex-1")}>
      <h3 className={cn("px-4 pb-3 pt-4 text-base font-semibold", INK)}>Weeks in this period</h3>
      <table className="w-full border-collapse text-[13px] tabular-nums">
        <thead>
          <tr className={cn(HEAD, "border-t")}>
            <th scope="col" className="pl-4 pr-2.5">Week</th>
            <th scope="col" className="px-2.5">Status</th>
            <th scope="col" className="pl-2.5 pr-4 text-right">Logged</th>
          </tr>
        </thead>
        <tbody>
          {r.weeks.length === 0 && (
            <tr>
              <td colSpan={3} className={cn("px-4 py-6 text-center", MUTED)}>
                No weeks started in this period.
              </td>
            </tr>
          )}
          {r.weeks.map((w) => {
            const from = w.periodStart < r.period.from ? r.period.from : w.periodStart;
            const to = w.periodEnd > r.period.to ? r.period.to : w.periodEnd;
            const partial = from !== w.periodStart || to !== w.periodEnd;
            return (
              // The whole row opens the week (T-21): the name is a stretched link.
              <tr key={w.timesheetId} className="relative h-[46px] border-b border-[#E8EAED] transition-colors hover:bg-[#F8F9FA] dark:border-border dark:hover:bg-muted">
                <td className="py-2 pl-4 pr-2.5">
                  <Link
                    href={`/timesheets?timesheet=${w.timesheetId}`}
                    className={cn(
                      "flex flex-col gap-0.5 font-medium after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                      INK,
                    )}
                  >
                    <span>{rangeLabel(w.periodStart, w.periodEnd).replace(/ \d{4}$/, "")}</span>
                    {partial && (
                      <span className={cn("text-[11px] font-normal", MUTED)}>
                        {rangeLabel(from, to).replace(/ \d{4}$/, "")} in this period
                      </span>
                    )}
                  </Link>
                </td>
                <td className="px-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusChip status={w.status} />
                    {w.locked && <Chip tone="umber">Locked</Chip>}
                  </div>
                </td>
                <td className={cn("whitespace-nowrap pl-2.5 pr-4 text-right font-semibold", INK)}>
                  {bigHoursLabel(w.loggedMinutes)}
                  <span className={cn("ml-1.5 font-normal", MUTED)} aria-hidden>
                    ›
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

// Under a project, activity or client filter, expected hours don't apply (T-18).
function NotMeaningful() {
  return (
    <span title="Expected covers all work, not the filtered slice">
      —<span className="sr-only"> (expected covers all work, not the filtered slice)</span>
    </span>
  );
}
