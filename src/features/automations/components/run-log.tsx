"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";
import {
  INK,
  MUTED,
  PillSelect,
  RISE,
  SettingsCard,
  TABLE_HEAD,
  TonePill,
  stagger,
} from "@/shared/components/settings/settings-parts";
import { runTime } from "@/features/automations/lib/run-time";
import type {
  AutomationRuleDto,
  AutomationRunDto,
} from "@/features/automations/types/automation.types";
import { OUTCOME } from "@/features/automations/components/rule-sentence";

// Stitch 23c: the run log in the Automations card's place. The API returns at
// most the latest 100 runs (31_automations §4), so that is read once per rule
// filter and paged here, 25 at a time.

const LATEST = 100;
const PAGE_SIZES = [25, 50, 100] as const;
const GRID = "grid grid-cols-[92px_minmax(0,210px)_84px_minmax(0,1fr)_124px_28px] items-center gap-3";

export function RunLog({
  projectId,
  rules,
  canManage,
  now,
  onBack,
  onEditRule,
  initialRuleId = "",
}: {
  projectId: string;
  /** Opened from a rule's last-run pill: the log starts on that rule (audit S-6). */
  initialRuleId?: string;
  rules: AutomationRuleDto[];
  canManage: boolean;
  now: number;
  onBack: () => void;
  onEditRule: (ruleId: string) => void;
}) {
  const [ruleId, setRuleId] = useState(initialRuleId);
  const [runs, setRuns] = useState<AutomationRunDto[] | null>(null);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState<number>(25);
  const [open, setOpen] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let live = true;
    const query = new URLSearchParams({ take: String(LATEST) });
    if (ruleId) query.set("ruleId", ruleId);
    apiRequest<AutomationRunDto[]>(`/api/projects/${projectId}/automations/runs?${query}`)
      .then((rows) => {
        if (live) setRuns(rows);
      })
      .catch((error: unknown) => {
        if (live) toast.error(error instanceof Error ? error.message : "Couldn't load the run log.");
      });
    return () => {
      live = false;
    };
  }, [projectId, ruleId]);

  const items = runs ?? [];
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(page, pages - 1);
  const shown = items.slice(current * pageSize, current * pageSize + pageSize);
  const ruleIds = new Set(rules.map((r) => r.id));

  return (
    <SettingsCard className={RISE}>
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="mb-1.5 inline-flex items-center gap-1 rounded text-[13px] font-medium text-[#1C6EC9] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink"
          >
            <span aria-hidden>‹</span>
            Automations
          </button>
          <h2 className={cn("text-lg font-semibold", INK)}>Run log</h2>
          <p className={cn("mt-0.5 text-[13px]", MUTED)}>The latest {LATEST} runs, newest first.</p>
        </div>
        <PillSelect
          aria-label="Filter by rule"
          value={ruleId}
          onChange={(e) => {
            setRuleId(e.target.value);
            setPage(0);
            setOpen(new Set());
          }}
          className="shrink-0"
          selectClassName="h-[34px] max-w-[260px] truncate border [field-sizing:content] border-[#E8EAED] bg-surface pl-3 pr-8 text-[13px] font-medium text-[#2E3440] dark:border-border dark:text-foreground"
          iconClassName={cn("right-2.5", MUTED)}
        >
          <option value="">All rules</option>
          {rules.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </PillSelect>
      </div>

      <div role="table" aria-label="Runs">
        <div role="row" className={cn(GRID, "border-b border-[#E8EAED] py-2.5 dark:border-border", TABLE_HEAD)}>
          <span role="columnheader">Outcome</span>
          <span role="columnheader">Rule</span>
          <span role="columnheader">Issue</span>
          <span role="columnheader">What happened</span>
          <span role="columnheader" className="text-right">When</span>
          <span role="columnheader" aria-label="Details" />
        </div>

        {runs === null ? (
          <p className={cn("py-10 text-center text-[13px]", MUTED)}>Loading runs…</p>
        ) : items.length === 0 ? (
          <p className={cn("py-10 text-center text-[13px]", MUTED)}>
            {ruleId ? "This rule hasn't run yet." : "Nothing has run yet."}
          </p>
        ) : (
          shown.map((run, i) => {
            const expanded = open.has(run.id);
            const failed = run.outcome === "FAILED";
            const style = OUTCOME[run.outcome];
            return (
              <div
                key={run.id}
                role="rowgroup"
                style={stagger(i, 30)}
                className={cn("border-b border-[#E8EAED] py-2.5 last:border-b-0 dark:border-border", RISE)}
              >
                <div role="row" className={cn(GRID, "min-h-8 text-[13px] text-[#2E3440] dark:text-foreground-soft")}>
                  <span role="cell">
                    <TonePill tone={style.tone}>{style.label}</TonePill>
                  </span>
                  <span role="cell" className={cn("truncate font-medium", INK)}>
                    {run.ruleName}
                  </span>
                  <span role="cell" className="font-mono text-xs font-medium">
                    {run.issueKey && run.issueId ? (
                      <Link
                        href={`/projects/${projectId}/issues/${run.issueId}`}
                        className="rounded text-[#1C6EC9] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink"
                      >
                        {run.issueKey}
                      </Link>
                    ) : (
                      // Deleted since: the key is history, not a link.
                      <span className={MUTED}>{run.issueKey ?? "—"}</span>
                    )}
                  </span>
                  <span role="cell" className="truncate" title={run.detail}>
                    {run.detail}
                  </span>
                  <span
                    role="cell"
                    className={cn("whitespace-nowrap text-right text-xs tabular-nums", MUTED)}
                    suppressHydrationWarning
                  >
                    {runTime(run.createdAt, now, "log")}
                  </span>
                  <span role="cell" className="flex justify-end">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      aria-label={`${expanded ? "Hide" : "Show"} details of this run`}
                      onClick={() =>
                        setOpen((prev) => {
                          const next = new Set(prev);
                          if (next.has(run.id)) next.delete(run.id);
                          else next.add(run.id);
                          return next;
                        })
                      }
                      className="flex size-7 items-center justify-center rounded-full text-[#5F6672] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-muted-foreground dark:hover:bg-muted"
                    >
                      <MaterialSymbol
                        name={expanded ? ms.expand_more : ms.chevron_right}
                        size={18}
                      />
                    </button>
                  </span>
                </div>
                {expanded && (
                  <div
                    role="row"
                    className={cn(
                      "mt-2.5 flex items-center justify-between gap-3 rounded-lg px-3.5 py-3 text-[13px] text-[#2E3440] dark:text-foreground-soft",
                      "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-[180ms]",
                      failed ? "bg-[#FDF1F1] dark:bg-danger-tint" : "bg-[#F8F9FA] dark:bg-surface-sunken",
                    )}
                  >
                    <span role="cell">
                      {run.detail}
                      <span className={cn("ml-2 text-xs", MUTED)}>Took {run.durationMs} ms.</span>
                    </span>
                    {failed && canManage && ruleIds.has(run.ruleId) && (
                      <button
                        type="button"
                        onClick={() => onEditRule(run.ruleId)}
                        className="whitespace-nowrap rounded font-medium text-[#1C6EC9] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink"
                      >
                        Edit rule
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {items.length > 0 && (
        <div className={cn("flex items-center justify-between border-t border-[#E8EAED] pt-3.5 text-xs dark:border-border", MUTED)}>
          <span>
            Showing {current * pageSize + 1}–{Math.min(items.length, (current + 1) * pageSize)} of{" "}
            {items.length}
          </span>
          <div className="flex items-center gap-4">
            <nav aria-label="Pages" className="flex items-center gap-1">
              <PageButton label="Previous page" disabled={current === 0} onClick={() => setPage(current - 1)}>
                ‹
              </PageButton>
              {Array.from({ length: pages }, (_, n) => (
                <PageButton
                  key={n}
                  label={`Page ${n + 1}`}
                  active={n === current}
                  onClick={() => setPage(n)}
                >
                  {n + 1}
                </PageButton>
              ))}
              <PageButton label="Next page" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
                ›
              </PageButton>
            </nav>
            <PillSelect
              aria-label="Runs per page"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(0);
              }}
              selectClassName="h-[30px] border border-[#E8EAED] bg-surface pl-2.5 pr-7 text-xs [field-sizing:content] font-medium text-[#2E3440] dark:border-border dark:text-foreground"
              iconClassName={cn("right-2", MUTED)}
              iconSize={15}
            >
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n} per page
                </option>
              ))}
            </PillSelect>
          </div>
        </div>
      )}
    </SettingsCard>
  );
}

function PageButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={active ? "page" : undefined}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex size-[26px] items-center justify-center rounded-md text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-40",
        active
          ? "bg-[#EAF3FD] font-semibold text-[#1C6EC9] dark:bg-accent-tint dark:text-primary-ink"
          : "text-[#2E3440] hover:bg-[#F1F3F5] dark:text-foreground dark:hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}
