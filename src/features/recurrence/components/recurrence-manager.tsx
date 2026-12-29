"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { Switch } from "@/shared/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";
import { useOrgTimeZone } from "@/shared/hooks/use-org-today";
import {
  CardHeader,
  CountPill,
  DIMMABLE,
  GHOST_BUTTON,
  ICON_BUTTON,
  INK,
  MUTED,
  PRIMARY_BUTTON,
  RISE,
  SettingsCard,
  SMALL_DIALOG,
  SWITCH_ON,
  TABLE_HEAD,
  TonePill,
  stagger,
} from "@/shared/components/settings/settings-parts";
import type { RecurrenceDto, RecurrencesDto } from "@/features/recurrence/types/recurrence.types";
import { MAX_RECURRENCES_PER_PROJECT } from "@/features/recurrence/validation/recurrence.schemas";
import { runDate } from "@/features/recurrence/lib/run-date";
import {
  blankRecurrence,
  fromDto,
  RecurrenceBuilder,
  type RecurrenceFormValue,
} from "@/features/recurrence/components/recurrence-builder";

// Recurring work in project settings (32_recurring.md §6), drawn as Stitch 23d.
//
// The list leads with the next run date, because the one failure mode this
// module has that nothing else does is silence: if the scheduler stops, a
// recurrence produces nothing and says nothing. A visibly stale "next run" is
// the only symptom, so it is the most prominent thing on the row (REC-4).

const GRID = "grid grid-cols-[minmax(0,1fr)_160px_180px_64px_72px] items-center gap-4";
// 23d's teal; 23g draws a slightly different one, and one is used for both.
const TILE = "bg-[#E6F7F5] text-[#0D9488] dark:bg-cat-cyan-tint dark:text-cat-cyan-ink";
/** How many of a schedule's latest issues the row names. */
const KEYS_SHOWN = 3;

export function RecurrenceManager({
  projectId,
  members,
  initial,
}: {
  projectId: string;
  members: { userId: string; name: string }[];
  initial: RecurrencesDto;
}) {
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState(false);
  // The settings nav counts these; a create or delete refreshes it (audit S-1).
  const router = useRouter();
  const [editing, setEditing] = useState<{ id: string | null; value: RecurrenceFormValue } | null>(
    null,
  );
  const [deleting, setDeleting] = useState<RecurrenceDto | null>(null);
  const [now] = useState(() => Date.now());
  const orgZone = useOrgTimeZone();

  const load = useCallback(async () => {
    setData(await apiRequest<RecurrencesDto>(`/api/projects/${projectId}/recurrences`));
  }, [projectId]);

  const mutate = useCallback(
    async (fn: () => Promise<unknown>, success: string) => {
      setBusy(true);
      try {
        await fn();
        await load();
        router.refresh();
        toast.success(success);
        return true;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "That didn't work.");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [load, router],
  );

  // Optimistic for the switch and the dim; the reload brings the fresh next run.
  const toggle = useCallback(
    async (r: RecurrenceDto, active: boolean) => {
      setData((d) => ({ ...d, items: d.items.map((x) => (x.id === r.id ? { ...x, active } : x)) }));
      const ok = await mutate(
        () =>
          apiRequest(`/api/projects/${projectId}/recurrences/${r.id}`, {
            method: "PATCH",
            body: { active },
          }),
        active ? "Schedule resumed." : "Schedule paused.",
      );
      if (!ok) {
        setData((d) => ({
          ...d,
          items: d.items.map((x) => (x.id === r.id ? { ...x, active: !active } : x)),
        }));
      }
    },
    [mutate, projectId],
  );

  const { items, canManage } = data;
  const zones = [...new Set(items.map((i) => i.timeZone))];

  return (
    <SettingsCard className={RISE}>
      <CardHeader
        icon={ms.event_repeat_fill1}
        tile={TILE}
        title="Recurring work"
        titleExtra={
          <CountPill>
            {items.length} of {MAX_RECURRENCES_PER_PROJECT} schedules
          </CountPill>
        }
        description="Creates a fresh issue on a schedule."
        className="mb-4"
        action={
          canManage && (
            <button
              type="button"
              className={cn(PRIMARY_BUTTON, "h-[34px]")}
              disabled={items.length >= MAX_RECURRENCES_PER_PROJECT}
              title={
                items.length >= MAX_RECURRENCES_PER_PROJECT
                  ? `A project can have ${MAX_RECURRENCES_PER_PROJECT} schedules.`
                  : undefined
              }
              onClick={() => setEditing({ id: null, value: blankRecurrence({}, orgZone) })}
            >
              + New schedule
            </button>
          )
        }
      />

      {items.length === 0 ? (
        <EmptySchedules />
      ) : (
        <>
          <div role="table" aria-label="Schedules">
            <div
              role="row"
              className={cn(GRID, "border-t border-[#E8EAED] py-2.5 dark:border-border", TABLE_HEAD)}
            >
              <span role="columnheader">Schedule</span>
              <span role="columnheader">Next run</span>
              <span role="columnheader">Created</span>
              <span role="columnheader">Active</span>
              <span role="columnheader" aria-label="Actions" />
            </div>
            {items.map((r, i) => (
              <div
                key={r.id}
                role="row"
                style={stagger(i, 30)}
                className={cn(
                  GRID,
                  "min-h-[72px] border-t border-[#E8EAED] py-3 dark:border-border",
                  RISE,
                  DIMMABLE,
                  !r.active && "opacity-60",
                )}
              >
                <div role="cell" className="min-w-0">
                  <div className="mb-0.5 flex items-center gap-2">
                    <span className={cn("truncate text-sm font-semibold", INK)}>{r.name}</span>
                    {r.lastError && (
                      <span
                        title={r.lastRunAt ? runDate(r.lastRunAt, r.timeZone, now) : undefined}
                        suppressHydrationWarning
                      >
                        <TonePill tone="coral">Last run failed</TonePill>
                      </span>
                    )}
                  </div>
                  <p className={cn("text-[13px]", MUTED)}>{r.summary}</p>
                  {r.lastError && (
                    <p className="mt-0.5 text-xs text-[#C2413F] dark:text-danger-text">
                      Couldn&apos;t create the issue — {r.lastError}
                    </p>
                  )}
                </div>
                <div
                  role="cell"
                  className="text-[13px] tabular-nums text-[#2E3440] dark:text-foreground-soft"
                  suppressHydrationWarning
                >
                  {!r.active ? (
                    <TonePill tone="grey">Paused</TonePill>
                  ) : r.nextRunAt ? (
                    runDate(r.nextRunAt, r.timeZone, now)
                  ) : (
                    <span className={MUTED}>When the last one is done</span>
                  )}
                </div>
                <div role="cell" className="flex flex-col gap-0.5">
                  <span className="text-[13px] tabular-nums text-[#2E3440] dark:text-foreground-soft">
                    {r.occurrences} {r.occurrences === 1 ? "issue" : "issues"}
                  </span>
                  {r.recentIssues.length > 0 && (
                    <span className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                      {r.recentIssues.slice(0, KEYS_SHOWN).map((issue) => (
                        <Link
                          key={issue.id}
                          href={`/projects/${projectId}/issues/${issue.id}`}
                          title={issue.title}
                          className="rounded text-[#1C6EC9] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink"
                        >
                          {issue.key}
                        </Link>
                      ))}
                    </span>
                  )}
                </div>
                <div role="cell">
                  <Switch
                    size="sm"
                    checked={r.active}
                    disabled={!canManage}
                    aria-label={`${r.name}: ${r.active ? "active" : "paused"}`}
                    className={cn(r.active && SWITCH_ON, !canManage && "disabled:cursor-default disabled:opacity-[.45]")}
                    onCheckedChange={(active) => void toggle(r, active)}
                  />
                </div>
                <div role="cell" className="flex items-center justify-end gap-2">
                  {canManage && (
                    <>
                      <button
                        type="button"
                        className={cn(ICON_BUTTON, "size-7")}
                        aria-label={`Edit ${r.name}`}
                        title="Edit"
                        onClick={() => setEditing({ id: r.id, value: fromDto(r) })}
                      >
                        <MaterialSymbol name={ms.edit} size={17} />
                      </button>
                      <button
                        type="button"
                        className={cn(ICON_BUTTON, "size-7")}
                        aria-label={`Delete ${r.name}`}
                        title="Delete"
                        onClick={() => setDeleting(r)}
                      >
                        <MaterialSymbol name={ms.delete} size={17} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
          <p
            className={cn(
              "mt-3 flex items-center gap-1.5 border-t border-[#E8EAED] pt-3 text-xs dark:border-border",
              MUTED,
            )}
          >
            <MaterialSymbol name={ms.info} size={15} />
            {zones.length === 1
              ? `Times are in ${zones[0]}.`
              : "Times are in each schedule's own time zone."}{" "}
            Missed runs are not created later.
          </p>
        </>
      )}

      {editing && (
        <RecurrenceBuilder
          key={editing.id ?? "new"}
          open
          isNew={editing.id === null}
          editing={editing.value}
          members={members}
          saving={busy}
          onClose={() => setEditing(null)}
          onSave={(value) => {
            const target = editing.id;
            void mutate(
              () =>
                target
                  ? apiRequest(`/api/projects/${projectId}/recurrences/${target}`, {
                      method: "PATCH",
                      body: value,
                    })
                  : apiRequest(`/api/projects/${projectId}/recurrences`, {
                      method: "POST",
                      body: value,
                    }),
              target ? "Schedule updated." : "Schedule created.",
            ).then((ok) => ok && setEditing(null));
          }}
        />
      )}

      <Dialog open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className={SMALL_DIALOG}>
          <DialogTitle>Delete “{deleting?.name}”?</DialogTitle>
          <DialogDescription>
            It stops immediately. The issues it already created are untouched. Pausing it
            instead keeps the schedule editable.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={GHOST_BUTTON} onClick={() => setDeleting(null)} disabled={busy}>
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              className="inline-flex h-9 items-center justify-center rounded-full bg-[#C2413F] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#A93533] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:opacity-60"
              onClick={() => {
                const target = deleting;
                if (!target) return;
                void mutate(
                  () =>
                    apiRequest(`/api/projects/${projectId}/recurrences/${target.id}`, {
                      method: "DELETE",
                    }),
                  "Schedule deleted.",
                ).then((ok) => ok && setDeleting(null));
              }}
            >
              Delete schedule
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </SettingsCard>
  );
}

/** Stitch 23g. */
function EmptySchedules() {
  return (
    <div className="flex h-[220px] flex-col items-center justify-center border-t border-[#E8EAED] px-4 py-6 text-center dark:border-border">
      <div className={cn("mb-3.5 flex size-14 items-center justify-center rounded-[14px]", TILE)}>
        <MaterialSymbol name={ms.event_repeat} size={26} />
      </div>
      <h3 className={cn("mb-1.5 text-[15px] font-semibold", INK)}>Stop re-typing the same ticket</h3>
      <p className={cn("max-w-[460px] text-[13px] leading-[1.45]", MUTED)}>
        Standups, weekly reports, the monthly access review. A schedule creates a fresh issue
        each time, so each one keeps its own history.
      </p>
    </div>
  );
}
