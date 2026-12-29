"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { useIsClient } from "@/features/timesheets/hooks/use-is-client";
import { providerSetup } from "@/features/code-integration/lib/provider-catalog";
import { ago, lastRunTotal, until } from "@/features/code-integration/lib/when";
import type {
  BackfillRunDto,
  CodeConnectionDto,
  CodeRepositoryDto,
} from "@/features/code-integration/types/code-integration.types";

// Backfill, per connection (35 §6, Stitch 25f/25h, ADR-0081).
//
// The screen has one job beyond the obvious: make a PAUSED run legible. A
// rate-limited walk is healthy, and showing it as an error sends somebody to
// debug a working system (35/BR-11). So paused reads "resuming in 42m" in
// neutral grey, and only a genuine failure is coral.
//
// No provider names here either — everything provider-shaped comes from the
// catalog, same as the connection picker (34/BR-4).

const PHASE_LABEL: Record<BackfillRunDto["phase"], string> = {
  MERGE_REQUESTS: "merge requests",
  BRANCHES: "branches",
  COMMITS: "commits",
  DONE: "finishing",
};

const n = (value: number) => value.toLocaleString("en-US");

function LastRun({
  run,
  repository,
  now,
}: {
  run: BackfillRunDto | undefined;
  repository: CodeRepositoryDto;
  now: Date | null;
}) {
  const muted = "text-[#5F6672] dark:text-muted-foreground";
  if (!run) {
    return (
      <span className={muted}>
        {repository.lastBackfillAt && now ? `Scanned ${ago(repository.lastBackfillAt, now)}` : "Not scanned"}
      </span>
    );
  }
  switch (run.status) {
    case "SUCCEEDED":
      return (
        <span className="inline-flex items-center gap-1.5 tabular-nums text-[#2E3440] dark:text-foreground-soft">
          <MaterialSymbol name={ms.check_circle_fill1} size={15} className="text-[#40C057]" />
          Scanned {n(run.scanned)} · linked {n(run.linked)}
        </span>
      );
    case "PAUSED":
      // Not red. A rate limit is the provider working correctly and us being
      // polite about it (BR-11).
      return (
        <span className={cn("inline-flex items-center gap-1.5 tabular-nums", muted)}>
          <MaterialSymbol name={ms.schedule} size={15} className="motion-safe:animate-pulse" />
          Paused for rate limits — resuming {now ? until(run.resumeAfter, now) : "shortly"} · {n(run.linked)}{" "}
          linked so far
        </span>
      );
    case "FAILED":
      return (
        <span className="inline-flex items-center gap-1.5 text-[#C2413F] dark:text-danger-text">
          <MaterialSymbol name={ms.error} size={15} />
          {run.error ?? "Failed."}
        </span>
      );
    case "CANCELLED":
      return <span className={muted}>Cancelled</span>;
    default:
      return (
        <span className={cn("tabular-nums", muted)}>
          {run.status === "RUNNING" ? "Scanning" : "Queued"} {PHASE_LABEL[run.phase]} · {n(run.scanned)} scanned,{" "}
          {n(run.linked)} linked
        </span>
      );
  }
}

export function BackfillPanel({
  connection,
  onWindowSaved,
}: {
  connection: CodeConnectionDto;
  onWindowSaved: (backfillDays: number) => void;
}) {
  const setup = providerSetup(connection.provider);
  const isClient = useIsClient();
  const [repositories, setRepositories] = useState<CodeRepositoryDto[] | null>(null);
  const [runs, setRuns] = useState<BackfillRunDto[]>([]);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [windowDays, setWindowDays] = useState(String(connection.backfillDays));

  const load = useCallback(async () => {
    try {
      const data = await apiRequest<{ repositories: CodeRepositoryDto[]; runs: BackfillRunDto[] }>(
        `/api/admin/code-connections/${connection.id}/backfill`,
      );
      setRepositories(data.repositories);
      setRuns(data.runs);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't load backfill status.");
      setRepositories([]);
    }
  }, [connection.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches from the server; state is set from its response
    if (connection.authMode === "APP") void load();
  }, [connection.authMode, load]);

  // Poll only while something is actually moving. A finished screen that keeps
  // hitting the server every three seconds is a screen somebody leaves open all
  // day on a laptop.
  const moving = runs.some((run) => run.status === "QUEUED" || run.status === "RUNNING");
  const inFlight = moving || runs.some((run) => run.status === "PAUSED");
  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(() => void load(), 3000);
    return () => clearInterval(timer);
  }, [moving, load]);

  if (connection.authMode !== "APP") {
    return (
      <div>
        <a
          href={`/api/admin/code-connections/${connection.id}/authorize`}
          className="inline-flex h-[34px] items-center rounded-full border border-[#E8EAED] bg-surface px-4 text-[13px] font-semibold text-[#2E3440] transition-colors hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-border dark:text-foreground dark:hover:bg-muted"
        >
          Connect {setup.label}
        </a>
        <p className="mt-2 max-w-xl text-xs leading-relaxed text-[#5F6672] dark:text-muted-foreground">
          Webhooks link what happens from now on. Connect {setup.label} to scan the last{" "}
          {connection.backfillDays} days as well.
        </p>
      </div>
    );
  }

  async function saveWindow() {
    const days = Number(windowDays);
    if (days === connection.backfillDays) return;
    if (!Number.isInteger(days) || days < 1 || days > 1825) {
      toast.error("The window is 1 to 1,825 days.");
      setWindowDays(String(connection.backfillDays));
      return;
    }
    try {
      await apiRequest(`/api/admin/code-connections/${connection.id}`, {
        method: "PATCH",
        body: { backfillDays: days },
      });
      onWindowSaved(days);
      toast.success(`The next backfill reaches back ${days} days.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Didn't save.");
      setWindowDays(String(connection.backfillDays));
    }
  }

  const enabled = repositories?.filter((repository) => repository.enabled) ?? [];
  const runFor = (repositoryId: string) => runs.find((run) => run.repositoryId === repositoryId);
  const total = lastRunTotal(runs);
  const now = isClient ? new Date() : null;

  return (
    <div className="flex flex-col gap-3.5">
      <h3 className="text-sm font-semibold text-[#0B0D12] dark:text-foreground">Backfill</h3>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <span className="inline-flex items-center gap-2 text-[13px] font-medium text-[#2E3440] dark:text-foreground-soft">
          <MaterialSymbol name={ms.check_circle_fill1} size={18} className="text-[#40C057]" />
          {connection.connectedAccount ? `Connected as ${connection.connectedAccount}` : "Connected"}
        </span>
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 text-[13px] text-[#5F6672] dark:text-muted-foreground">
            Window
            <input
              type="number"
              min={1}
              max={1825}
              inputMode="numeric"
              aria-label="Backfill window in days"
              value={windowDays}
              onChange={(e) => setWindowDays(e.target.value)}
              onBlur={() => void saveWindow()}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              className="h-8 w-16 rounded-lg border border-[#E8EAED] bg-surface px-2.5 text-center text-[13px] tabular-nums text-[#0B0D12] focus-visible:border-[#2F7EDA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border dark:text-foreground"
            />
            days
          </label>
          {inFlight ? (
            <button
              type="button"
              disabled
              className="h-8 cursor-not-allowed rounded-full border border-[#E8EAED] bg-[#F1F3F5] px-4 text-xs font-semibold text-[#5F6672] dark:border-border dark:bg-muted dark:text-muted-foreground"
            >
              Backfill running…
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || enabled.length === 0}
              onClick={async () => {
                setBusy(true);
                try {
                  const result = await apiRequest<{ queued: number }>(
                    `/api/admin/code-connections/${connection.id}/backfill`,
                    { method: "POST" },
                  );
                  toast.success(
                    result.queued === 0
                      ? "Already running."
                      : `Scanning ${result.queued} ${result.queued === 1 ? "repository" : "repositories"}.`,
                  );
                  await load();
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "Couldn't start.");
                } finally {
                  setBusy(false);
                }
              }}
              className="h-8 rounded-full bg-[#2373CF] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1F63B8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Backfill now
            </button>
          )}
        </div>
      </div>

      {repositories === null ? (
        <p className="text-xs text-[#5F6672] dark:text-muted-foreground">Loading repositories…</p>
      ) : repositories.length === 0 ? (
        <p className="text-xs text-[#5F6672] dark:text-muted-foreground">
          No repositories yet. Refresh the list to see what this install can reach — if it is empty, the
          app was installed without access to any.
        </p>
      ) : (
        <div className="overflow-hidden rounded-[10px] border border-[#E8EAED] dark:border-border">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="h-9 border-b border-[#E8EAED] bg-[#F8F9FA] text-[11px] font-semibold uppercase tracking-[0.03em] text-[#5F6672] dark:border-border dark:bg-surface-sunken dark:text-muted-foreground">
                <th scope="col" className="px-3.5 font-semibold">Repository</th>
                <th scope="col" className="px-3.5 text-right font-semibold">Last run</th>
              </tr>
            </thead>
            <tbody className="text-[13px] text-[#0B0D12] dark:text-foreground">
              {repositories.map((repository) => (
                <tr key={repository.id} className="h-10 border-b border-[#E8EAED] last:border-b-0 dark:border-border">
                  <td className="px-3.5">
                    <label className="inline-flex cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={repository.enabled}
                        aria-label={`Scan ${repository.path}`}
                        className="size-[15px] accent-[#2F7EDA] dark:[color-scheme:dark]"
                        onChange={async (e) => {
                          const checked = e.target.checked;
                          // Optimistic: the checkbox is the whole interaction, and
                          // a round-trip before it moves feels broken.
                          setRepositories((current) =>
                            (current ?? []).map((row) =>
                              row.id === repository.id ? { ...row, enabled: checked } : row,
                            ),
                          );
                          try {
                            await apiRequest(`/api/admin/code-connections/${connection.id}/repositories`, {
                              method: "PATCH",
                              body: { ids: [repository.id], enabled: checked },
                            });
                          } catch (error) {
                            toast.error(error instanceof Error ? error.message : "Didn't save.");
                            await load();
                          }
                        }}
                      />
                      <span className="font-mono text-xs">{repository.path}</span>
                    </label>
                  </td>
                  <td className="px-3.5 text-right text-xs">
                    <LastRun run={runFor(repository.id)} repository={repository} now={now} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5F6672] dark:text-muted-foreground">
        <span className="tabular-nums">
          {total && now
            ? `Last run: scanned ${n(total.scanned)}, linked ${n(total.linked)} · ${ago(total.at, now)}`
            : ""}
        </span>
        <span className="flex items-center gap-3">
          <button
            type="button"
            disabled={refreshing}
            className="rounded hover:text-[#0B0D12] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60 dark:hover:text-foreground"
            onClick={async () => {
              setRefreshing(true);
              try {
                setRepositories(
                  await apiRequest<CodeRepositoryDto[]>(
                    `/api/admin/code-connections/${connection.id}/repositories?refresh=1`,
                  ),
                );
                toast.success("Repository list refreshed.");
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Couldn't reach the host.");
              } finally {
                setRefreshing(false);
              }
            }}
          >
            {refreshing ? "Refreshing…" : "Refresh list"}
          </button>
          <button
            type="button"
            className="rounded hover:text-[#0B0D12] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:hover:text-foreground"
            onClick={async () => {
              if (!confirm(`Disconnect ${setup.label}? Existing links stay; no new history is read.`)) return;
              try {
                await apiRequest(`/api/admin/code-connections/${connection.id}/credential`, {
                  method: "DELETE",
                });
                toast.success(`Disconnected. Remove the app in ${setup.label} too if you want the access gone.`);
                window.location.reload();
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Couldn't disconnect.");
              }
            }}
          >
            Disconnect
          </button>
        </span>
      </div>
    </div>
  );
}
