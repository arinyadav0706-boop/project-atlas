"use client";

import { useState } from "react";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogClose } from "@/shared/components/ui/dialog";
import { ICON_BUTTON } from "@/shared/components/settings/settings-parts";
import { FieldError } from "@/features/admin/components/admin-parts";
import { TimesheetAdminApiError, timesheetAdminApi } from "@/features/timesheets/api/timesheet-admin-api";
import type { AdminActivityCategoryDto } from "@/features/timesheets/types/timesheet-admin.types";
import { ADMIN_DIALOG, PANEL_INPUT, SOLID_PILL } from "@/features/timesheets/components/admin/timesheet-admin-parts";

// 30i: categories are managed here, never from a group header (Stitch 30's
// locked rule). Archive waits until a category has no active activities
// (39 BR-4).
export function CategoriesDialog({
  categories,
  onClose,
  onChanged,
}: {
  categories: AdminActivityCategoryDto[];
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const live = categories.filter((c) => !c.archived);
  const archived = categories.filter((c) => c.archived);
  const [renaming, setRenaming] = useState<{ id: string | null; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<unknown>, done?: string) {
    setBusy(true);
    setError(null);
    try {
      await work();
      await onChanged();
      if (done) toast.success(done);
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : "Couldn't save it.";
      if (e instanceof TimesheetAdminApiError && e.archived) {
        const clash = e.archived;
        setError(message);
        toast.error(message, {
          action: {
            label: "Restore",
            onClick: () => void run(() => timesheetAdminApi.updateCategory(clash.id, { archived: false }), `${clash.name} restored`),
          },
        });
      } else setError(message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function commitName() {
    if (!renaming) return;
    const name = renaming.name.trim();
    if (!name) return setError("Name is required");
    const ok = await run(() =>
      renaming.id
        ? timesheetAdminApi.updateCategory(renaming.id, { name })
        : timesheetAdminApi.createCategory(name),
    );
    if (ok) setRenaming(null);
  }

  const action = (
    icon: MaterialSymbolName,
    label: string,
    onClick: () => void,
    disabled = false,
  ) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled || busy}
      className={cn(ICON_BUTTON, "size-8")}
    >
      <MaterialSymbol name={icon} size={18} />
    </button>
  );

  const nameField = (
    <span className="flex flex-1 items-center gap-2">
      <input
        aria-label="Category name"
        value={renaming?.name ?? ""}
        maxLength={60}
        autoFocus
        onChange={(e) => setRenaming((r) => (r ? { ...r, name: e.target.value } : r))}
        onKeyDown={(e) => {
          if (e.key === "Enter") void commitName();
          if (e.key === "Escape") {
            e.stopPropagation();
            setRenaming(null);
          }
        }}
        className={cn(PANEL_INPUT, "h-8 max-w-[260px]")}
      />
      {action(ms.check, "Save name", () => void commitName())}
      {action(ms.close, "Cancel rename", () => setRenaming(null))}
    </span>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        closeButton={false}
        overlayClassName="bg-[rgba(11,13,18,0.4)]"
        className={cn(ADMIN_DIALOG, "max-h-[90vh] w-[min(560px,94vw)] overflow-y-auto")}
      >
        <div className="mb-5 flex items-center justify-between">
          <DialogTitle className="text-xl font-semibold text-[#0B0D12] dark:text-foreground">Manage categories</DialogTitle>
          <DialogDescription className="sr-only">Rename, reorder, add and archive activity categories.</DialogDescription>
          <DialogClose aria-label="Close" className={cn(ICON_BUTTON, "size-8")}>
            <MaterialSymbol name={ms.close} size={20} />
          </DialogClose>
        </div>

        <ul className="mb-3 overflow-hidden rounded-[14px] border border-[#E8EAED] dark:border-border">
          {live.map((c, i) => (
            <li
              key={c.id}
              className="flex h-14 items-center justify-between border-b border-[#E8EAED] px-4 last:border-b-0 dark:border-border"
            >
              {renaming?.id === c.id ? (
                nameField
              ) : (
                <>
                  <span className="flex items-baseline gap-2">
                    <span className="text-sm font-medium text-[#0B0D12] dark:text-foreground">{c.name}</span>
                    <span className="text-[13px] text-[#5F6672] dark:text-muted-foreground">
                      {c.activeCount} {c.activeCount === 1 ? "activity" : "activities"}
                    </span>
                  </span>
                  <span className="flex gap-1">
                    {action(ms.edit, `Rename ${c.name}`, () => setRenaming({ id: c.id, name: c.name }))}
                    {action(ms.arrow_upward, `Move ${c.name} up`, () => void run(() => timesheetAdminApi.updateCategory(c.id, { move: "up" })), i === 0)}
                    {action(
                      ms.arrow_downward,
                      `Move ${c.name} down`,
                      () => void run(() => timesheetAdminApi.updateCategory(c.id, { move: "down" })),
                      i === live.length - 1,
                    )}
                    {action(
                      ms.inventory_2,
                      `Archive ${c.name}`,
                      () => void run(() => timesheetAdminApi.updateCategory(c.id, { archived: true }), `${c.name} archived`),
                      c.activeCount > 0,
                    )}
                  </span>
                </>
              )}
            </li>
          ))}
          {renaming?.id === null && <li className="flex h-14 items-center px-4">{nameField}</li>}
        </ul>

        <p className="mb-4 flex items-center gap-1.5 text-xs text-[#5F6672] dark:text-muted-foreground">
          <MaterialSymbol name={ms.info} size={16} />
          A category can be archived once it has no active activities.
        </p>
        <FieldError message={error ?? undefined} />

        {archived.length > 0 && (
          <div className="mb-4">
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.04em] text-[#5F6672] dark:text-muted-foreground">
              Archived
            </p>
            <ul className="flex flex-col gap-1">
              {archived.map((c) => (
                <li key={c.id} className="flex items-center justify-between text-[13px] text-[#5F6672] dark:text-muted-foreground">
                  {c.name}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void run(() => timesheetAdminApi.updateCategory(c.id, { archived: false }), `${c.name} restored`)}
                    className="rounded text-[13px] font-semibold text-[#1C6EC9] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink"
                  >
                    Restore
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <button
          type="button"
          disabled={busy || renaming !== null}
          onClick={() => setRenaming({ id: null, name: "" })}
          className="mb-6 mt-2 rounded text-sm font-medium text-[#1C6EC9] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60 dark:text-primary-ink"
        >
          + Add category
        </button>
        <div className="flex justify-end">
          <DialogClose className={cn(SOLID_PILL, "px-5")}>Done</DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
