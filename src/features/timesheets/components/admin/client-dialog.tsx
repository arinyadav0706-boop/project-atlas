"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { ICON_BUTTON, PillSelect } from "@/shared/components/settings/settings-parts";
import { AdminSwitch, FieldError } from "@/features/admin/components/admin-parts";
import { TimesheetAdminApiError, timesheetAdminApi, type ArchivedClash } from "@/features/timesheets/api/timesheet-admin-api";
import { CURRENCIES, type AdminClientDto } from "@/features/timesheets/types/timesheet-admin.types";
import {
  ADMIN_DIALOG,
  HELP,
  PANEL_INPUT,
  PANEL_LABEL,
  SECONDARY_PILL,
  SOLID_PILL,
  TEXT_ACTION,
} from "@/features/timesheets/components/admin/timesheet-admin-parts";

// 30d: a client is a name, a currency code and a billable default — no rates
// or amounts anywhere (37 BR-12, TS-11).
export function ClientDialog({
  client,
  onClose,
  onSaved,
  onArchive,
}: {
  /** null = a new client. */
  client: AdminClientDto | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onArchive: (c: AdminClientDto) => void;
}) {
  const [name, setName] = useState(client?.name ?? "");
  const [currency, setCurrency] = useState(client?.currency ?? CURRENCIES[0].code);
  const [billable, setBillable] = useState(client?.defaultBillable ?? true);
  const [error, setError] = useState<string | null>(null);
  const [clash, setClash] = useState<ArchivedClash | null>(null);
  const [busy, setBusy] = useState(false);
  const ids = useId();

  async function save() {
    if (!name.trim()) return setError("Name is required");
    setBusy(true);
    setError(null);
    setClash(null);
    const input = { name: name.trim(), currency, defaultBillable: billable };
    try {
      if (client) await timesheetAdminApi.updateClient(client.id, input);
      else await timesheetAdminApi.createClient(input);
      await onSaved();
      toast.success(client ? "Client saved" : `${input.name} added`);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save it.");
      if (e instanceof TimesheetAdminApiError) setClash(e.archived);
      setBusy(false);
    }
  }

  async function restoreClash() {
    if (!clash) return;
    setBusy(true);
    try {
      await timesheetAdminApi.updateClient(clash.id, { archived: false });
      await onSaved();
      toast.success(`${clash.name} restored`);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't restore it.");
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        closeButton={false}
        overlayClassName="bg-[rgba(11,13,18,0.4)]"
        className={cn(ADMIN_DIALOG, "flex w-[min(520px,94vw)] flex-col gap-5")}
      >
        <div className="flex items-center justify-between">
          <DialogTitle className="text-xl font-semibold text-[#0B0D12] dark:text-foreground">
            {client ? "Edit client" : "New client"}
          </DialogTitle>
          <DialogDescription className="sr-only">Name, currency and whether its time is billable by default.</DialogDescription>
          <DialogClose aria-label="Close" className={cn(ICON_BUTTON, "size-8")}>
            <MaterialSymbol name={ms.close} size={20} />
          </DialogClose>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${ids}-name`} className={PANEL_LABEL}>
            Name
          </label>
          <input
            id={`${ids}-name`}
            value={name}
            maxLength={100}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${ids}-error` : undefined}
            className={cn(PANEL_INPUT, "h-10 text-sm")}
          />
          <FieldError id={`${ids}-error`} message={error ?? undefined} />
          {clash && (
            <button
              type="button"
              onClick={restoreClash}
              disabled={busy}
              className={cn(TEXT_ACTION, "self-start text-[#1C6EC9] dark:text-primary-ink")}
            >
              <MaterialSymbol name={ms.unarchive} size={16} />
              Restore {clash.name}
            </button>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${ids}-currency`} className={PANEL_LABEL}>
            Currency
          </label>
          <PillSelect
            id={`${ids}-currency`}
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            icon={ms.expand_more}
            iconSize={18}
            className="w-full"
            iconClassName="right-3 text-[#5F6672] dark:text-muted-foreground"
            selectClassName={cn(PANEL_INPUT, "h-10 rounded-[10px] pr-9 text-sm")}
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} — {c.name}
              </option>
            ))}
          </PillSelect>
          <p className={HELP}>Stored for invoicing later. EAGLES shows no rates or amounts.</p>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col gap-0.5">
            <span className={PANEL_LABEL}>Billable by default</span>
            <span className={HELP}>Used when the project or activity doesn&apos;t decide.</span>
          </div>
          <AdminSwitch checked={billable} onCheckedChange={setBillable} label="Billable by default" />
        </div>

        {client && client.projectCount > 0 && (
          <div className="flex flex-col gap-2">
            <span className={PANEL_LABEL}>Used by</span>
            <ul className="flex flex-wrap gap-x-4 gap-y-2">
              {client.projects.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/projects/${p.id}/settings/general`}
                    className="flex items-center gap-2 rounded text-sm font-medium text-[#1C6EC9] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink"
                  >
                    <span className="rounded-md bg-[#EAF3FD] px-2 py-0.5 text-[11px] font-semibold text-[#1C6EC9] dark:bg-accent-tint dark:text-primary-ink">
                      {p.key}
                    </span>
                    {p.name}
                  </Link>
                </li>
              ))}
              {client.projectCount > client.projects.length && (
                <li className="text-sm text-[#5F6672] dark:text-muted-foreground">
                  and {client.projectCount - client.projects.length} more
                </li>
              )}
            </ul>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-[#E8EAED] pt-4 dark:border-border">
          {client && !client.archived ? (
            <button type="button" className={TEXT_ACTION} onClick={() => onArchive(client)}>
              <MaterialSymbol name={ms.inventory_2} size={18} />
              Archive client
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2.5">
            <DialogClose className={cn(SECONDARY_PILL, "font-medium")}>Cancel</DialogClose>
            <button type="button" className={SOLID_PILL} onClick={save} disabled={busy}>
              {client ? "Save changes" : "Create client"}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
