"use client";

import { ClientPicker, type ClientChoice } from "@/features/timesheets/components/client-picker";
import { useEffect, useState } from "react";
import { toast } from "@/shared/lib/toast";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";
import {
  DIALOG,
  DIALOG_BUTTON,
  DIALOG_TITLE,
  PRIMARY,
  type ProjectOption,
} from "@/features/timesheets/components/timesheet-parts";
import { timesheetApi } from "@/features/timesheets/api/timesheet-api";
import { dateTimeLabel } from "@/features/timesheets/lib/format";
import type {
  PinnedTimesheetRowDto,
  TimesheetApprovalDto,
  TimesheetRowDto,
} from "@/features/timesheets/types/timesheet.types";

// Not drawn in Stitch: these dialogs take 21g/21i's card, pills and type so
// the screen reads as one family.
const SELECT =
  "h-10 w-full rounded-full border border-line bg-background px-3 text-[13px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-brand";
const LABEL = "block text-[12px] font-semibold text-foreground-soft";
const OVERLAY = "bg-[rgba(16,24,40,0.24)]";
const ICON_BUTTON =
  "flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:pointer-events-none disabled:opacity-40";

function Header({ title }: { title: string }) {
  return (
    <div className="flex items-center justify-between">
      <DialogTitle className={DIALOG_TITLE}>{title}</DialogTitle>
      <DialogClose aria-label="Close" className={cn(ICON_BUTTON, "text-[20px] leading-none")}>
        ×
      </DialogClose>
    </div>
  );
}

const DESCRIPTION = "mt-0 text-[13px] leading-normal text-muted-foreground";

// Edit a row (BR-18): an activity's project tag, and the billable override
// when the organization allows it (BR-11). Changing which issue a row is for
// is "remove and add" — simpler to read in the audit trail than a swap.
export function EditRowDialog({
  row,
  projects,
  canOverrideBillable,
  onOpenChange,
  onSave,
}: {
  row: TimesheetRowDto | null;
  projects: ProjectOption[];
  canOverrideBillable: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (
    row: TimesheetRowDto,
    input: { projectId?: string | null; clientId?: string | null; billableOverride?: boolean | null },
  ) => Promise<boolean>;
}) {
  // The parent remounts this per row (key), so initial state is the row's.
  const [projectId, setProjectId] = useState(row?.project?.id ?? "");
  // An activity line's client was settable only when adding it (audit T-3);
  // the row API always took one.
  const [client, setClient] = useState<ClientChoice | null>(row?.client ?? null);
  const [billable, setBillable] = useState<"default" | "yes" | "no">(
    row?.billableOverridden ? (row.billable ? "yes" : "no") : "default",
  );
  const [busy, setBusy] = useState(false);

  if (!row) return null;
  const label = row.issue ? `${row.issue.key} ${row.issue.title}` : (row.activity?.name ?? "Activity");

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent closeButton={false} overlayClassName={OVERLAY} className={cn(DIALOG, "w-[480px]")}>
        <Header title="Edit line" />
        <DialogDescription className={DESCRIPTION}>{label}</DialogDescription>
        <div className="flex flex-col gap-4">
          {row.kind === "ACTIVITY" && (
            <div>
              <label htmlFor="ts-edit-project" className={LABEL}>
                Project{row.activity?.requiresProject ? "" : " (optional)"}
              </label>
              <select id="ts-edit-project" className={`${SELECT} mt-2`} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">No project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {row.kind === "ACTIVITY" && (
            <div>
              <label htmlFor="ts-edit-client" className={LABEL}>
                Client{row.activity?.requiresClient ? "" : " (optional)"}
              </label>
              <ClientPicker
                id="ts-edit-client"
                className="mt-2"
                value={client}
                onChange={setClient}
                allowNone={!row.activity?.requiresClient}
              />
            </div>
          )}
          {canOverrideBillable && (
            <div>
              <label htmlFor="ts-edit-billable" className={LABEL}>
                Billable
              </label>
              <select
                id="ts-edit-billable"
                className={`${SELECT} mt-2`}
                value={billable}
                onChange={(e) => setBillable(e.target.value as "default" | "yes" | "no")}
              >
                <option value="default">Use the default</option>
                <option value="yes">Billable</option>
                <option value="no">Non-billable</option>
              </select>
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={DIALOG_BUTTON} onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button
            type="button"
            className={PRIMARY}
            disabled={busy || (row.kind === "ACTIVITY" && Boolean(row.activity?.requiresProject) && !projectId)}
            onClick={async () => {
              setBusy(true);
              const ok = await onSave(row, {
                ...(row.kind === "ACTIVITY" ? { projectId: projectId || null, clientId: client?.id ?? null } : {}),
                ...(canOverrideBillable ? { billableOverride: billable === "default" ? null : billable === "yes" } : {}),
              });
              setBusy(false);
              if (ok) onOpenChange(false);
            }}
          >
            Save
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// "Manage recurring" (BR-19): the rows that appear in every new week.
export function ManageRecurringDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  // Remounted on each open (key), so it starts empty and loads once.
  const [pins, setPins] = useState<PinnedTimesheetRowDto[] | null>(null);

  useEffect(() => {
    if (!open) return;
    timesheetApi.listPinned().then(setPins).catch((e: Error) => toast.error(e.message));
  }, [open]);

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      setPins(await timesheetApi.listPinned());
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeButton={false} overlayClassName={OVERLAY} className={cn(DIALOG, "w-[520px]")}>
        <Header title="Recurring rows" />
        <DialogDescription className={DESCRIPTION}>
          These appear in every new week. Removing one keeps it in weeks that already have it.
        </DialogDescription>
        <div>
          {pins === null ? (
            <p className="py-6 text-center text-[13px] text-muted-foreground">Loading…</p>
          ) : pins.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-muted-foreground">
              No recurring rows yet. Use “Pin as recurring” in a row’s menu.
            </p>
          ) : (
            <ul className="flex flex-col gap-0.5">
              {pins.map((p, index) => (
                <li key={p.id} className="flex min-h-11 items-center gap-2 rounded-xl px-2.5 hover:bg-surface-sunken">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium text-foreground">{p.label}</div>
                    <div className="truncate text-[12px] text-muted-foreground">
                      {p.kind === "ISSUE" ? "Issue" : "Activity"}
                      {p.projectName ? ` · ${p.projectName}` : ""}
                      {p.clientName ? ` · ${p.clientName}` : ""}
                      {/* An archived activity stays pinned but stops being added (39 BR-7). */}
                      {p.archived ? " · Archived — not added to new weeks" : ""}
                    </div>
                  </div>
                  <button type="button" className={ICON_BUTTON} aria-label={`Move ${p.label} up`} disabled={index === 0} onClick={() => void run(() => timesheetApi.reorderPinned(p.id, index - 1))}>
                    <MaterialSymbol name={ms.keyboard_arrow_up} size={18} />
                  </button>
                  <button type="button" className={ICON_BUTTON} aria-label={`Move ${p.label} down`} disabled={index === pins.length - 1} onClick={() => void run(() => timesheetApi.reorderPinned(p.id, index + 1))}>
                    <MaterialSymbol name={ms.keyboard_arrow_down} size={18} />
                  </button>
                  <button type="button" className={ICON_BUTTON} aria-label={`Stop ${p.label} recurring`} onClick={() => void run(() => timesheetApi.removePinned(p.id))}>
                    <MaterialSymbol name={ms.delete} size={18} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// Stitch's decision colours (21c, 21d), at their passing shades (UI-48).
const STATUS_ICON = {
  APPROVED: <MaterialSymbol name={ms.check_circle_fill1} size={18} className="mt-px text-[#18A53D] dark:text-[#69DB7C]" />,
  RETURNED: <MaterialSymbol name={ms.error_fill1} size={18} className="mt-px text-danger-text dark:text-[#F4A3A1]" />,
  PENDING: <MaterialSymbol name={ms.hourglass_empty} size={18} className="mt-px text-muted-foreground" />,
  SKIPPED: <MaterialSymbol name={ms.block} size={18} className="mt-px text-muted-foreground" />,
} as const;

const STATUS_TEXT = { APPROVED: "Approved", RETURNED: "Returned", PENDING: "Waiting", SKIPPED: "Not needed" } as const;
const RELATION_TEXT = { REPORTING: "Reporting manager", FUNCTIONAL: "Functional manager", PROJECT: "Project lead" } as const;

// "View approval history" (BR-27): every round, oldest first.
export function ApprovalHistoryDialog({
  timesheetId,
  onOpenChange,
}: {
  timesheetId: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  // Remounted per timesheet (key), so it starts empty and loads once.
  const [items, setItems] = useState<TimesheetApprovalDto[] | null>(null);

  useEffect(() => {
    if (!timesheetId) return;
    timesheetApi.history(timesheetId).then(setItems).catch((e: Error) => toast.error(e.message));
  }, [timesheetId]);

  const rounds = [...new Set((items ?? []).map((i) => i.round))];
  return (
    <Dialog open={timesheetId !== null} onOpenChange={onOpenChange}>
      <DialogContent closeButton={false} overlayClassName={OVERLAY} className={cn(DIALOG, "w-[520px]")}>
        <Header title="Approval history" />
        <DialogDescription className={DESCRIPTION}>Every submission and each approver’s decision.</DialogDescription>
        <div className="max-h-96 space-y-4 overflow-y-auto">
          {items === null ? (
            <p className="py-6 text-center text-[13px] text-muted-foreground">Loading…</p>
          ) : items.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-muted-foreground">Not submitted yet.</p>
          ) : (
            rounds.map((round) => (
              <section key={round}>
                <h3 className="px-0.5 text-[12px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">Submission {round}</h3>
                <ul className="mt-2 space-y-2.5">
                  {items
                    .filter((i) => i.round === round)
                    .map((i, index) => (
                      <li key={`${round}-${index}`} className="flex items-start gap-2.5">
                        {STATUS_ICON[i.status]}
                        <div className="min-w-0 text-[13px]">
                          <div className="text-foreground">
                            <span className="font-medium">{i.approver.name}</span> · {STATUS_TEXT[i.status]}
                            {i.decidedAt ? ` · ${dateTimeLabel(i.decidedAt)}` : ""}
                          </div>
                          <div className="text-[12px] text-muted-foreground">
                            {RELATION_TEXT[i.relation]}
                            {i.project ? ` · ${i.project.name}` : ""}
                            {i.fallbackFrom ? " · standing in" : ""}
                          </div>
                          {i.comment && <p className="mt-0.5 text-[12px] text-foreground-soft">“{i.comment}”</p>}
                        </div>
                      </li>
                    ))}
                </ul>
              </section>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
