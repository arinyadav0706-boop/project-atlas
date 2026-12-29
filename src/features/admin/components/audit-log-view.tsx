"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import { useIsClient } from "@/features/timesheets/hooks/use-is-client";
import { FilterPill, LIST_CARD } from "@/features/admin/components/admin-parts";
import {
  AUDIT_ACTION_OPTIONS,
  AUDIT_ENTITY_OPTIONS,
  auditActionLabel,
  auditEntityLabel,
} from "@/features/admin/audit/audit-actions";
import { auditDiff, auditWhen, rangeLabel } from "@/features/admin/lib/audit-view";
import type { AuditLogEntryDto, AuditLogPageDto } from "@/features/admin/types/admin.types";

// Admin → Audit log (Stitch 25d/25e, ADR-0081, 13_admin BR-2). Append-only and
// read-only: rows open to their before/after, nothing here writes.

type Filters = { action: string; entityType: string; actorId: string; from: string; to: string };

const GRID = "grid grid-cols-[112px_190px_minmax(0,1fr)_130px_40px] items-center gap-4 px-5";

/** With an unknown value still offered, so a URL from an old row keeps working. */
function withCurrent(options: { value: string; label: string }[], value: string, label: (v: string) => string) {
  return value && !options.some((o) => o.value === value) ? [...options, { value, label: label(value) }] : options;
}

export function AuditLogView({ page, filters }: { page: AuditLogPageDto; filters: Filters }) {
  const router = useRouter();
  const params = useSearchParams();
  const isClient = useIsClient();
  const [open, setOpen] = useState<string | null>(null);
  const { data, pagination } = page;

  function setParams(next: Record<string, string | number | undefined>) {
    const sp = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(next)) {
      if (value === undefined || value === "") sp.delete(key);
      else sp.set(key, String(value));
    }
    const qs = sp.toString();
    router.push(qs ? `/admin/audit-log?${qs}` : "/admin/audit-log");
  }

  const pages = Math.max(1, Math.ceil(pagination.total / pagination.pageSize));
  const from = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.pageSize + 1;
  const to = Math.min(pagination.total, pagination.page * pagination.pageSize);
  const now = new Date();
  // The actor filter's chip names them from any row they appear on (S-10).
  const actorName = filters.actorId ? (data.find((e) => e.actor.id === filters.actorId)?.actor.name ?? "One actor") : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <FilterPill
            clearable
            label="Action"
            value={filters.action}
            options={withCurrent(AUDIT_ACTION_OPTIONS, filters.action, auditActionLabel)}
            onChange={(v) => setParams({ action: v, page: undefined })}
          />
          <FilterPill
            clearable
            label="Entity"
            value={filters.entityType}
            options={withCurrent(AUDIT_ENTITY_OPTIONS, filters.entityType, auditEntityLabel)}
            onChange={(v) => setParams({ entityType: v, page: undefined })}
          />
          {actorName && (
            <span className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#EAF2FD] pl-3 pr-1 text-xs font-semibold text-[#1C64C8] dark:bg-accent-tint dark:text-primary-ink">
              <span>Who: {actorName}</span>
              <button
                type="button"
                aria-label={`Remove filter Who: ${actorName}`}
                onClick={() => setParams({ actorId: undefined, page: undefined })}
                className="flex size-6 items-center justify-center rounded-full hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:hover:bg-white/10"
              >
                ✕
              </button>
            </span>
          )}
          <DateRangePill
            from={filters.from}
            to={filters.to}
            onApply={(range) =>
              setParams({
                from: range.from,
                to: range.to,
                // The days are the viewer's days (ADR-0081 §4).
                tz: range.from || range.to ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined,
                page: undefined,
              })
            }
          />
        </div>
        <div className="flex items-center gap-3">
          <span className="rounded-full bg-[#F1F3F5] px-3 py-1 text-xs font-semibold tabular-nums text-[#2E3440] dark:bg-muted dark:text-foreground-soft">
            {pagination.total.toLocaleString("en-US")} {pagination.total === 1 ? "entry" : "entries"}
          </span>
          <span className="flex items-center gap-1.5 text-xs font-medium text-[#5F6672] dark:text-muted-foreground">
            <MaterialSymbol name={ms.lock} size={15} />
            Read-only
          </span>
        </div>
      </div>

      <div className={LIST_CARD}>
        <div className="overflow-x-auto">
          <div className="min-w-[760px]">
            {/* The rows are buttons in a list; the head is for the eye. */}
            <div
              aria-hidden="true"
              className={cn(
                GRID,
                "h-10 border-b border-[#E8EAED] bg-[#F8F9FA] text-xs font-semibold uppercase tracking-[0.02em] text-[#5F6672] dark:border-border dark:bg-surface-sunken dark:text-muted-foreground",
              )}
            >
              <div>When</div>
              <div>Who</div>
              <div>What happened</div>
              <div>Entity</div>
              <div />
            </div>
            <ul aria-label="Audit entries" className="transition-opacity duration-200 motion-reduce:transition-none">
              {data.length === 0 ? (
                <li className="flex h-28 items-center justify-center text-[13px] text-[#5F6672] dark:text-muted-foreground">
                  No audit entries match these filters.
                </li>
              ) : (
                data.map((entry) => (
                  <AuditRow
                    key={entry.id}
                    entry={entry}
                    when={isClient ? auditWhen(entry.createdAt, now) : ""}
                    open={open === entry.id}
                    onToggle={() => setOpen((cur) => (cur === entry.id ? null : entry.id))}
                    onActor={
                      entry.actor.id && entry.actor.id !== filters.actorId
                        ? () => setParams({ actorId: entry.actor.id ?? undefined, page: undefined })
                        : undefined
                    }
                  />
                ))
              )}
            </ul>
          </div>
        </div>
        <PillPagination
          label="Audit log pages"
          noun="Entries"
          page={pagination.page}
          pages={pages}
          from={from}
          to={to}
          total={pagination.total}
          pageSize={pagination.pageSize}
          onPage={(p) => setParams({ page: p })}
          onPageSize={(s) => setParams({ pageSize: s, page: undefined })}
          sizes={[10, 25, 50, 100]}
          caret="glyph"
          className="border-t border-[#E8EAED] px-5 dark:border-border"
        />
      </div>
    </div>
  );
}

function Who({ actor }: { actor: AuditLogEntryDto["actor"] }) {
  if (actor.kind === "USER") {
    return (
      <div className="flex min-w-0 items-center gap-2">
        <UserAvatar name={actor.name} src={actor.avatarUrl} className="size-7 text-[11px] font-semibold" />
        <span className="truncate font-medium">{actor.name}</span>
      </div>
    );
  }
  const tile =
    actor.kind === "AUTOMATION"
      ? { icon: ms.bolt_fill1, cls: "bg-[#FFF4E6] text-[#F76707] dark:bg-cat-orange-tint dark:text-cat-orange-ink", top: "Automation" }
      : actor.kind === "CONNECTION"
        ? { icon: ms.code, cls: "bg-[#F1F3F5] text-[#2E3440] dark:bg-muted dark:text-foreground-soft", top: "Code connection" }
        : { icon: ms.settings, cls: "bg-[#F1F3F5] text-[#5F6672] dark:bg-muted dark:text-muted-foreground", top: null };
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full", tile.cls)}>
        <MaterialSymbol name={tile.icon} size={16} />
      </span>
      {tile.top ? (
        <span className="flex min-w-0 flex-col leading-[1.25]">
          <span className="truncate font-medium">{tile.top}</span>
          <span className="truncate text-xs text-[#5F6672] dark:text-muted-foreground">{actor.name}</span>
        </span>
      ) : (
        <span className="truncate font-medium">{actor.name}</span>
      )}
    </div>
  );
}

const TO_TONE = {
  // #2F7EDA on #EAF3FD is 4.06:1 → #1C6EC9; #7950F2 on #F3F0FF 4.41:1 → #784EF0.
  blue: "bg-[#EAF3FD] text-[#1C6EC9] dark:bg-accent-tint dark:text-primary-ink",
  violet: "bg-[#F3F0FF] text-[#784EF0] dark:bg-cat-violet-tint dark:text-cat-violet-ink",
  grey: "bg-[#F1F3F5] text-[#5F6672] dark:bg-muted dark:text-muted-foreground",
} as const;

function What({ summary }: { summary: AuditLogEntryDto["summary"] }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <span className="truncate">
        {summary.parts.map((part, i) => (
          <span key={i}>
            {i > 0 && " "}
            {part.mono ? (
              <span className="font-mono text-xs text-[#2E3440] dark:text-foreground-soft">{part.text}</span>
            ) : (
              part.text
            )}
          </span>
        ))}
      </span>
      {(summary.from !== null || summary.to !== null) && (
        <>
          <span className="shrink-0 rounded-full bg-[#F1F3F5] px-1.5 py-0.5 text-[11px] font-semibold text-[#5F6672] dark:bg-muted dark:text-muted-foreground">
            {summary.from ?? "None"}
          </span>
          <span aria-label="to" className="shrink-0 text-[#5F6672] dark:text-muted-foreground">
            →
          </span>
          <span className={cn("shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-semibold", TO_TONE[summary.toTone])}>
            {summary.to ?? "None"}
          </span>
        </>
      )}
    </div>
  );
}

// The row toggles its before/after; the actor filters by them (S-10) and the
// entity opens what the row is about (S-9). The toggle is stretched over the
// row, and the two controls sit above it, so none is nested in another.
const ABOVE = "relative z-[1]";

function AuditRow({
  entry,
  when,
  open,
  onToggle,
  onActor,
}: {
  entry: AuditLogEntryDto;
  when: string;
  open: boolean;
  onToggle: () => void;
  onActor?: () => void;
}) {
  const diff = auditDiff(entry.beforeData, entry.afterData);
  const detailsId = `audit-${entry.id}`;
  const pill =
    "inline-block max-w-full truncate rounded-full bg-[#F1F3F5] px-2.5 py-0.5 text-[11px] font-semibold text-[#5F6672] dark:bg-muted dark:text-muted-foreground";
  return (
    <li className="border-b border-[#F1F3F5] last:border-b-0 dark:border-border">
      <div
        className={cn(
          GRID,
          "relative h-[52px] w-full text-left text-[13px] text-[#0B0D12] transition-colors hover:bg-[#F8F9FA] dark:text-foreground dark:hover:bg-muted/50",
        )}
      >
        <time dateTime={entry.createdAt} className="text-xs tabular-nums text-[#5F6672] dark:text-muted-foreground">
          {when}
        </time>
        {onActor ? (
          <button
            type="button"
            onClick={onActor}
            title={`Show only ${entry.actor.name}'s entries`}
            aria-label={`Show only entries by ${entry.actor.name}`}
            className={cn(ABOVE, "min-w-0 rounded-lg text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus")}
          >
            <Who actor={entry.actor} />
          </button>
        ) : (
          <Who actor={entry.actor} />
        )}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={detailsId}
          onClick={onToggle}
          className="min-w-0 text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-focus"
        >
          <What summary={entry.summary} />
        </button>
        <span className="flex min-w-0 items-center">
          {entry.entity.href ? (
            <Link
              href={entry.entity.href}
              title={entry.entity.name ? `Open ${entry.entity.name}` : `Open this ${entry.entity.label.toLowerCase()}`}
              className={cn(ABOVE, pill, "hover:bg-[#E8EAED] hover:text-[#0B0D12] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:hover:text-foreground")}
            >
              {entry.entity.label}
              {entry.entity.name && <span className="sr-only">: {entry.entity.name}</span>}
            </Link>
          ) : (
            <span title={entry.entity.name ?? undefined} className={pill}>
              {entry.entity.label}
            </span>
          )}
        </span>
        <span aria-hidden className="flex justify-end text-[#5F6672] dark:text-muted-foreground">
          <MaterialSymbol name={open ? ms.expand_less : ms.chevron_right} size={18} />
        </span>
      </div>
      {open && (
        <div
          id={detailsId}
          className="px-5 pb-5 pt-4 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200"
        >
          <div className="grid grid-cols-2 gap-4 rounded-2xl border border-[#E8EAED] bg-[#F8F9FA] p-4 dark:border-border dark:bg-surface-sunken">
            <DiffSide title="Before" lines={diff.before} sign="-" />
            <DiffSide title="After" lines={diff.after} sign="+" />
          </div>
        </div>
      )}
    </li>
  );
}

function DiffSide({ title, lines, sign }: { title: string; lines: string[]; sign: "-" | "+" }) {
  const tone =
    sign === "-"
      ? "border-[#FFE3E3] bg-[#FFF5F5] text-[#C92A2A] dark:border-danger/30 dark:bg-danger-tint dark:text-danger-text"
      : // #2B8A3E on #EBFBEE is 4.07:1 → #218237.
        "border-[#D3F9D8] bg-[#EBFBEE] text-[#218237] dark:border-success/30 dark:bg-success-tint dark:text-success-ink";
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="text-xs font-semibold text-[#5F6672] dark:text-muted-foreground">{title}</div>
      {lines.length === 0 ? (
        <div className="rounded-[10px] border border-[#E8EAED] bg-surface px-3 py-2.5 text-xs text-[#5F6672] dark:border-border dark:text-muted-foreground">
          Nothing recorded
        </div>
      ) : (
        <div className={cn("flex flex-col rounded-[10px] border px-3 py-2.5 font-mono text-xs leading-[1.5]", tone)}>
          {lines.map((line, i) => (
            <span
              key={line}
              className="break-all motion-safe:animate-in motion-safe:fade-in-0 motion-safe:fill-mode-backwards"
              style={{ animationDelay: `${i * 20}ms` }}
            >
              {sign} {line}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function DateRangePill({
  from,
  to,
  onApply,
}: {
  from: string;
  to: string;
  onApply: (range: { from?: string; to?: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ from, to });
  const on = Boolean(from || to);
  const invalid = Boolean(draft.from && draft.to && draft.from > draft.to);
  const DATE =
    "h-9 w-full rounded-lg border border-[#E8EAED] bg-surface px-2.5 text-[13px] text-[#0B0D12] focus-visible:border-[#2F7EDA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border dark:text-foreground";

  return (
    <span className="relative inline-flex items-center">
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (next) setDraft({ from, to });
          setOpen(next);
        }}
      >
        <PopoverTrigger
          className={cn(
            "flex h-[34px] items-center gap-1.5 rounded-full border px-3.5 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
            on
              ? "border-[#BBD8FB] bg-[#EAF3FD] pr-8 font-semibold text-[#1C6EC9] dark:border-primary/40 dark:bg-accent-tint dark:text-primary-ink"
              : "border-[#E8EAED] bg-surface font-medium text-[#2E3440] hover:bg-[#F8F9FA] dark:border-border dark:text-foreground-soft dark:hover:bg-muted",
          )}
        >
          <MaterialSymbol
            name={ms.calendar_today}
            size={15}
            className={on ? "text-[#1C6EC9] dark:text-primary-ink" : "text-[#5F6672] dark:text-muted-foreground"}
          />
          {rangeLabel(from, to)}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[280px] rounded-2xl p-4">
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (invalid) return;
              onApply({ from: draft.from || undefined, to: draft.to || undefined });
              setOpen(false);
            }}
          >
            <label className="flex flex-col gap-1 text-xs font-medium text-[#2E3440] dark:text-foreground-soft">
              From
              <input
                type="date"
                className={DATE}
                value={draft.from}
                max={draft.to || undefined}
                onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-[#2E3440] dark:text-foreground-soft">
              To (included)
              <input
                type="date"
                className={DATE}
                value={draft.to}
                min={draft.from || undefined}
                onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
              />
            </label>
            {invalid && (
              <p role="alert" className="text-xs text-[#C2413F] dark:text-danger-text">
                The start is after the end.
              </p>
            )}
            <div className="mt-1 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  onApply({});
                  setOpen(false);
                }}
                className="h-8 rounded-full px-3 text-xs font-medium text-[#2E3440] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-foreground dark:hover:bg-muted"
              >
                Clear
              </button>
              <button
                type="submit"
                disabled={invalid}
                className="h-8 rounded-full bg-[#2373CF] px-3.5 text-xs font-semibold text-white hover:bg-[#1F63B8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:opacity-60"
              >
                Apply
              </button>
            </div>
          </form>
        </PopoverContent>
      </Popover>
      {on && (
        <button
          type="button"
          aria-label="Clear date filter"
          onClick={() => onApply({})}
          className="absolute right-2 flex size-5 items-center justify-center rounded-full text-[#1C6EC9] hover:bg-[#D6E7FB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink dark:hover:bg-muted"
        >
          <MaterialSymbol name={ms.close} size={16} />
        </button>
      )}
    </span>
  );
}
