"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "@/shared/lib/toast";
import { ApiRequestError, apiRequest } from "@/shared/lib/api-client";
import { Button } from "@/shared/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";
import { MAX_VIEW_NAME_LENGTH } from "@/features/saved-views/types/saved-view.types";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type {
  SavedViewDto,
  SavedViewGroupDto,
  SavedViewSortDto,
  SavedViewVisibilityDto,
} from "@/features/saved-views/types/saved-view.types";

// Stitch 13b. One dialog for three jobs: save the current filter as a new
// view, rename a view, or change who can open it (ADR-0069 §7). A duplicate
// name is answered under the field, and the dialog stays open (BR-10).

export type SaveViewMode =
  | { kind: "create" }
  | { kind: "edit"; view: SavedViewDto };

export function SaveViewDialog({
  mode,
  onClose,
  filter,
  sort,
  group,
  summary,
  onSaved,
}: {
  /** Null when closed. */
  mode: SaveViewMode | null;
  onClose: () => void;
  filter: IssueFilter;
  sort: SavedViewSortDto;
  /** Saved with the view (ADR-0099). */
  group: SavedViewGroupDto | null;
  /** The chips of what will be saved, in the filter row's own words. */
  summary: string[];
  onSaved: (view: SavedViewDto, mode: SaveViewMode) => void;
}) {
  return (
    <Dialog open={mode !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeButton={false}
        // Stitch 13b hangs the dialog 160px from the top over a lighter scrim.
        overlayClassName="bg-[rgba(11,13,18,0.24)]"
        className="top-[160px] max-w-[480px] translate-y-0 overflow-hidden rounded-2xl p-0"
      >
        {mode && (
          <SaveViewForm
            // A fresh form each time the dialog opens on something new.
            key={mode.kind === "edit" ? mode.view.id : "create"}
            mode={mode}
            filter={filter}
            sort={sort}
            group={group}
            summary={summary}
            onSaved={onSaved}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SaveViewForm({
  mode,
  filter,
  sort,
  group,
  summary,
  onSaved,
  onClose,
}: {
  mode: SaveViewMode;
  filter: IssueFilter;
  sort: SavedViewSortDto;
  group: SavedViewGroupDto | null;
  summary: string[];
  onSaved: (view: SavedViewDto, mode: SaveViewMode) => void;
  onClose: () => void;
}) {
  const editing = mode.kind === "edit" ? mode.view : null;
  const [name, setName] = useState(editing?.name ?? "");
  const [visibility, setVisibility] = useState<SavedViewVisibilityDto>(editing?.visibility ?? "PRIVATE");
  const [nameError, setNameError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const trimmed = name.trim();
  const valid = trimmed.length > 0 && trimmed.length <= MAX_VIEW_NAME_LENGTH;
  const unchanged = editing !== null && trimmed === editing.name && visibility === editing.visibility;

  async function submit(event: React.SubmitEvent) {
    event.preventDefault();
    if (!valid || busy || unchanged) return;
    setBusy(true);
    try {
      // Editing changes the name and sharing only: the filter is saved with
      // Save, so this dialog never overwrites one by surprise.
      const view = editing
        ? await apiRequest<SavedViewDto>(`/api/saved-views/${editing.id}`, {
            method: "PATCH",
            body: { name: trimmed, visibility },
          })
        : await apiRequest<SavedViewDto>("/api/saved-views", {
            method: "POST",
            body: { name: trimmed, filter, sort, group, visibility },
          });
      onSaved(view, mode);
      onClose();
      toast.success(editing ? "View updated." : `Saved "${view.name}".`);
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409) {
        setNameError("You already have a view with this name");
      } else {
        toast.error(error instanceof Error ? error.message : "Couldn't save the view.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col">
      <div className="flex items-start justify-between border-b border-border px-6 pb-4 pt-6">
        <div className="pr-3">
          <DialogTitle className="text-lg font-semibold leading-6 tracking-normal">
            {editing ? "Edit view" : "Save as new view"}
          </DialogTitle>
          <DialogDescription className="mt-1 text-[13px] leading-[18px] text-muted-foreground">
            {editing
              ? "Rename it, or change who can open it. Your access still decides what each person sees."
              : "Saves the current filters, sort and grouping. Your access still decides what each person sees."}
          </DialogDescription>
        </div>
        <DialogClose
          type="button"
          aria-label="Close"
          className="flex size-7 shrink-0 items-center justify-center rounded-full text-hint transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <MaterialSymbol name={ms.close} size={18} />
        </DialogClose>
      </div>

      <div className="flex flex-col gap-[18px] p-6">
        <div className="flex flex-col">
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="view-name" className="text-[13px] font-medium text-foreground">
              Name <span className="text-danger-ink">*</span>
            </label>
            <span className="text-xs tabular-nums text-muted-foreground">
              {name.length}/{MAX_VIEW_NAME_LENGTH}
            </span>
          </div>
          <input
            id="view-name"
            value={name}
            autoFocus
            maxLength={MAX_VIEW_NAME_LENGTH}
            onChange={(event) => {
              setName(event.target.value);
              setNameError(null);
            }}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? "view-name-error" : undefined}
            className={cn(
              "w-full rounded-lg border bg-surface px-3 py-2 text-sm text-foreground outline-none",
              nameError
                ? "border-danger-ink shadow-[0_0_0_1px_hsl(var(--danger-ink))]"
                : "border-border focus:border-eagle focus:shadow-[0_0_0_1px_hsl(var(--eagle))]",
            )}
          />
          {nameError && (
            <div id="view-name-error" role="alert" className="mt-1.5 flex items-center gap-1.5 text-xs text-danger-ink">
              <MaterialSymbol name={ms.error} size={15} />
              <span>{nameError}</span>
            </div>
          )}
        </div>

        <fieldset className="flex flex-col">
          <legend className="mb-2 text-[13px] font-medium text-foreground">Visibility</legend>
          <div className="grid grid-cols-2 gap-3">
            <VisibilityCard
              value="PRIVATE"
              current={visibility}
              onPick={setVisibility}
              icon={ms.lock}
              title="Private"
              detail="Only you"
              detailClass="text-xs leading-[18px]"
            />
            <VisibilityCard
              value="SHARED"
              current={visibility}
              onPick={setVisibility}
              icon={ms.group}
              title="Shared"
              detail="Everyone in your organization can open it (read-only)"
              detailClass="text-[11px] leading-[1.35]"
            />
          </div>
        </fieldset>

        {!editing && (
          <div className="rounded-[10px] border border-border bg-surface-sunken p-3">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
              What gets saved
            </div>
            <div className="flex flex-wrap gap-2">
              {summary.map((item) => (
                <span
                  key={item}
                  className="rounded-badge border border-border bg-surface px-2.5 py-1 text-xs font-medium leading-[18px] text-foreground"
                >
                  {item}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-3 border-t border-border bg-surface-sunken px-6 py-4">
        <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        {/* Not <Button>: Stitch 13b keeps the gradient at 40% while the form
            can't be sent, where Button would swap in its grey "unavailable" look. */}
        <button
          type="submit"
          disabled={busy || !valid || unchanged || nameError !== null}
          aria-busy={busy || undefined}
          className="inline-flex items-center gap-1.5 rounded-full bg-action-stitch-diagonal px-[18px] py-2 text-[13px] font-semibold text-white transition-opacity hover:bg-action-stitch-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy && <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden />}
          {editing ? "Save changes" : "Save view"}
        </button>
      </div>
    </form>
  );
}

function VisibilityCard({
  value,
  current,
  onPick,
  icon,
  title,
  detail,
  detailClass,
}: {
  value: SavedViewVisibilityDto;
  current: SavedViewVisibilityDto;
  onPick: (value: SavedViewVisibilityDto) => void;
  icon: MaterialSymbolName;
  title: string;
  detail: string;
  /** Stitch 13b sets Private's line at 12px and Shared's longer one at 11px. */
  detailClass: string;
}) {
  const on = value === current;
  return (
    <label
      className={cn(
        "relative cursor-pointer rounded-xl border p-3 transition-colors focus-within:ring-2 focus-within:ring-focus",
        on ? "border-brand bg-accent-tint" : "border-border bg-surface hover:bg-surface-sunken",
      )}
    >
      <input
        type="radio"
        name="visibility"
        value={value}
        checked={on}
        onChange={() => onPick(value)}
        className="sr-only"
      />
      <span className="flex items-center justify-between">
        <MaterialSymbol name={icon} size={18} className={on ? "text-eagle" : "text-muted-foreground"} />
        {on && <MaterialSymbol name={ms.check_circle} size={18} className="text-eagle" />}
      </span>
      <span className="mt-2 block text-[13px] font-semibold text-foreground">{title}</span>
      <span className={cn("mt-0.5 block text-muted-foreground", detailClass)}>{detail}</span>
    </label>
  );
}
