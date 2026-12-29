"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Switch } from "@/shared/components/ui/switch";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";
import { StatusSwatch, statusColorClass } from "@/features/workflow/components/status-swatch";
import {
  CATEGORY_HELP,
  CATEGORY_LABEL,
  STATUS_COLORS,
} from "@/features/workflow/lib/defaults";
import {
  STATUS_CATEGORIES,
  type StatusCategoryDto,
  type WorkflowDto,
  type WorkflowStatusWithCountDto,
} from "@/features/workflow/types/workflow.types";
import {
  CardHeader,
  ICON_BUTTON,
  INK,
  MUTED,
  PillSelect,
  PRIMARY_BUTTON,
  SettingsCard,
  TABLE_HEAD,
} from "@/shared/components/settings/settings-parts";

// The status editor (30_workflow.md §5), drawn as Stitch 22c: the Statuses
// table, then "Restrict status changes" as a card of its own.
//
// Reorder is drag-and-drop with a keyboard path beside it, for the reason the
// Calendar's panel has one: a drag-only control is unusable without a mouse,
// and "shipped a gesture, forgot the keyboard" is how a feature becomes an
// accessibility bug.

const DIALOG =
  "max-w-[480px] rounded-[28px] border-0 bg-surface p-6 shadow-[0_24px_48px_rgba(16,24,40,0.16)]";

// Stitch's star is #F59F00 (2.1:1); #CD8500 is the nearest a state icon can be
// seen at (3:1). Likewise #9AA0A6 → #90959B for the outline one, a button.
const STAR_ON = "text-[#CD8500] dark:text-warning";
const STAR_OFF = "text-[#90959B] dark:text-muted-foreground";

export function StatusManager({
  projectId,
  initial,
}: {
  projectId: string;
  /** Server-loaded, so the table draws with the page instead of after it. */
  initial?: WorkflowDto;
}) {
  const router = useRouter();
  const [data, setData] = useState<WorkflowDto | null>(initial ?? null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<WorkflowStatusWithCountDto | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await apiRequest<WorkflowDto>(`/api/projects/${projectId}/statuses`));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't load statuses.");
    }
  }, [projectId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches from the server when the page didn't; state is set from its response
    if (!initial) void load();
  }, [load, initial]);

  const mutate = useCallback(
    async (fn: () => Promise<unknown>, success: string) => {
      setBusy(true);
      try {
        await fn();
        await load();
        // The board and every status picker read this list, so they are stale
        // the moment it changes.
        router.refresh();
        toast.success(success);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "That didn't work.");
      } finally {
        setBusy(false);
      }
    },
    [load, router],
  );

  if (!data) {
    return (
      <SettingsCard>
        <p className={cn("text-[13px]", MUTED)}>Loading statuses…</p>
      </SettingsCard>
    );
  }

  const header = (
    <CardHeader
      icon={ms.account_tree}
      tile="bg-[#E6F5F4] text-[#1A9C95] dark:bg-cat-cyan-tint dark:text-cat-cyan-ink"
      title="Statuses"
      titleClassName="font-bold"
      description="The columns on the board, in order."
      action={
        data.canManage ? (
          <button type="button" className={PRIMARY_BUTTON} onClick={() => setAdding(true)} disabled={busy}>
            <MaterialSymbol name={ms.add} size={18} />
            Add status
          </button>
        ) : undefined
      }
    />
  );

  if (!data.canManage) {
    return (
      <SettingsCard>
        {header}
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className={cn("border-b border-[#E8EAED] dark:border-border", TABLE_HEAD)}>
              <th className="pb-2.5 pr-3 text-left">Name</th>
              <th className="w-[180px] px-3 pb-2.5 text-left">Category</th>
              <th className="w-20 px-3 pb-2.5 text-right">Issues</th>
              <th className="w-20 px-3 pb-2.5 text-center">Default</th>
            </tr>
          </thead>
          <tbody>
            {data.statuses.map((s) => (
              <tr key={s.id} className="h-[52px] border-b border-[#F1F3F5] dark:border-border/60">
                <td className="pr-3">
                  <span className="flex items-center gap-2.5">
                    <StatusSwatch color={s.color} className="size-3.5" />
                    <span className={cn("font-medium", INK)}>{s.name}</span>
                  </span>
                </td>
                <td className={cn("px-3 text-xs font-medium", "text-[#2E3440] dark:text-foreground-soft")}>
                  {CATEGORY_LABEL[s.category]}
                </td>
                <td className={cn("px-3 text-right tabular-nums", MUTED)}>
                  <StatusCount projectId={projectId} statusId={s.id} name={s.name} count={s.issueCount} />
                </td>
                <td className="px-3 text-center">
                  {s.isDefault && (
                    <span className="inline-flex" title="New issues start here">
                      <MaterialSymbol name={ms.star_fill1} size={18} className={STAR_ON} />
                      <span className="sr-only">Default</span>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className={cn("mt-3.5 text-xs", MUTED)}>Only a project lead can change these.</p>
      </SettingsCard>
    );
  }

  const reorder = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    const ids = data.statuses.map((s) => s.id);
    const from = ids.indexOf(fromId);
    const to = ids.indexOf(toId);
    ids.splice(to, 0, ids.splice(from, 1)[0]!);
    void mutate(
      () =>
        apiRequest(`/api/projects/${projectId}/statuses/order`, {
          method: "PUT",
          // The COMPLETE order, never just the moved id (BR-8).
          body: { statusIds: ids },
        }),
      "Order saved",
    );
  };

  const move = (index: number, delta: number) => {
    const target = data.statuses[index + delta];
    if (target) reorder(data.statuses[index]!.id, target.id);
  };

  // A category's last status can't go (BR-6), so its bin is off rather than a
  // dialog that only explains why not.
  const lastOfCategory = (status: WorkflowStatusWithCountDto) =>
    !data.statuses.some((s) => s.id !== status.id && s.category === status.category);

  const arrow =
    "flex size-[22px] items-center justify-center rounded-md text-[#5F6672] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:text-[#9AA0A6] disabled:hover:bg-transparent dark:text-muted-foreground dark:hover:bg-muted dark:disabled:text-muted-foreground/40";

  return (
    <div className="flex flex-col gap-5">
      <SettingsCard>
        {header}
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className={cn("border-b border-[#E8EAED] dark:border-border", TABLE_HEAD)}>
              <th className="w-[84px] pb-2.5 pr-2 text-left">
                <span className="sr-only">Order</span>
              </th>
              <th className="pb-2.5 pl-2 pr-3 text-left">Name</th>
              <th className="w-[180px] px-3 pb-2.5 text-left">Category</th>
              <th className="w-20 px-3 pb-2.5 text-right">Issues</th>
              <th className="w-20 px-3 pb-2.5 text-center">Default</th>
              <th className="w-12 pb-2.5 pl-2 text-right">
                <span className="sr-only">Delete</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data.statuses.map((status, i) => {
              const last = lastOfCategory(status);
              return (
                <tr
                  key={status.id}
                  draggable
                  onDragStart={() => setDragId(status.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragId) reorder(dragId, status.id);
                    setDragId(null);
                  }}
                  className={cn(
                    "h-[52px] border-b border-[#F1F3F5] dark:border-border/60",
                    dragId === status.id && "opacity-50",
                  )}
                  data-status-row={status.name}
                >
                  <td className="pr-2">
                    <div className="flex items-center gap-1 text-[#9AA0A6]">
                      <MaterialSymbol name={ms.drag_indicator} size={18} className="cursor-grab" />
                      {/* Keyboard equivalent of the drag, always present. */}
                      <button
                        type="button"
                        onClick={() => move(i, -1)}
                        disabled={i === 0 || busy}
                        aria-label={`Move ${status.name} up`}
                        className={arrow}
                      >
                        <MaterialSymbol name={ms.arrow_upward} size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={() => move(i, 1)}
                        disabled={i === data.statuses.length - 1 || busy}
                        aria-label={`Move ${status.name} down`}
                        className={arrow}
                      >
                        <MaterialSymbol name={ms.arrow_downward} size={16} />
                      </button>
                    </div>
                  </td>
                  <td className="pl-2 pr-3">
                    <div className="flex items-center gap-1.5">
                      <ColorPicker
                        value={status.color}
                        disabled={busy}
                        onChange={(color) =>
                          void mutate(
                            () =>
                              apiRequest(`/api/projects/${projectId}/statuses/${status.id}`, {
                                method: "PATCH",
                                body: { color },
                              }),
                            "Colour saved",
                          )
                        }
                      />
                      <InlineName
                        value={status.name}
                        disabled={busy}
                        onSave={(name) =>
                          mutate(
                            () =>
                              apiRequest(`/api/projects/${projectId}/statuses/${status.id}`, {
                                method: "PATCH",
                                body: { name },
                              }),
                            "Renamed",
                          )
                        }
                      />
                    </div>
                  </td>
                  <td className="px-3">
                    <CategorySelect
                      value={status.category}
                      disabled={busy}
                      onChange={(category) =>
                        void mutate(
                          () =>
                            apiRequest(`/api/projects/${projectId}/statuses/${status.id}`, {
                              method: "PATCH",
                              body: { category },
                            }),
                          "Category saved",
                        )
                      }
                    />
                  </td>
                  <td className={cn("px-3 text-right tabular-nums", MUTED)}>
                    <StatusCount projectId={projectId} statusId={status.id} name={status.name} count={status.issueCount} />
                  </td>
                  <td className="px-3 text-center">
                    <button
                      type="button"
                      disabled={busy || status.isDefault}
                      title={status.isDefault ? "New issues start here" : "Make this where new issues start"}
                      aria-label={`Make ${status.name} the default`}
                      aria-pressed={status.isDefault}
                      onClick={() =>
                        void mutate(
                          () =>
                            apiRequest(`/api/projects/${projectId}/statuses/${status.id}`, {
                              method: "PATCH",
                              body: { isDefault: true },
                            }),
                          `New issues now start in ${status.name}`,
                        )
                      }
                      className="inline-flex items-center justify-center rounded-full p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-default"
                    >
                      <MaterialSymbol
                        name={status.isDefault ? ms.star_fill1 : ms.star}
                        size={18}
                        className={status.isDefault ? STAR_ON : STAR_OFF}
                      />
                    </button>
                  </td>
                  <td className="pl-2 text-right">
                    <button
                      type="button"
                      disabled={busy || last}
                      aria-label={`Delete ${status.name}`}
                      title={last ? "The last status in a category can't be deleted" : "Delete status"}
                      onClick={() => setDeleting(status)}
                      className={cn(ICON_BUTTON, "size-7 rounded-lg")}
                    >
                      <MaterialSymbol name={ms.delete} size={18} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className={cn("mt-3.5 text-xs", MUTED)}>The last status in a category can&apos;t be deleted.</p>
      </SettingsCard>

      <TransitionSection projectId={projectId} data={data} busy={busy} onSaved={() => void load()} />

      {adding && (
        <AddStatusDialog
          projectId={projectId}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            void load();
            router.refresh();
          }}
        />
      )}

      {deleting && (
        <DeleteStatusDialog
          projectId={projectId}
          status={deleting}
          others={data.statuses.filter((s) => s.id !== deleting.id)}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            void load();
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

// Stitch draws the name as plain text; it stays editable in place, so it is an
// input that only shows its edge on hover and focus.
function InlineName({
  value,
  disabled,
  onSave,
}: {
  value: string;
  disabled: boolean;
  onSave: (name: string) => Promise<unknown>;
}) {
  const [draft, setDraft] = useState(value);
  // A rename saved (or refetched) replaces the draft, during render rather than
  // in an effect (UPG-1).
  const [seededFrom, setSeededFrom] = useState(value);
  if (seededFrom !== value) {
    setSeededFrom(value);
    setDraft(value);
  }

  return (
    <input
      value={draft}
      disabled={disabled}
      aria-label={`Name of ${value}`}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const next = draft.trim();
        if (!next || next === value) {
          setDraft(value);
          return;
        }
        void onSave(next);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setDraft(value);
      }}
      className={cn(
        "h-8 w-full min-w-0 max-w-[220px] rounded-full border border-transparent bg-transparent px-2 text-[13px] font-medium hover:border-[#E8EAED] focus-visible:border-[#2F7EDA] focus-visible:bg-surface focus-visible:outline-none disabled:opacity-100 dark:hover:border-border",
        INK,
      )}
    />
  );
}

function ColorPicker({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled: boolean;
  onChange: (color: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        aria-label={`Colour, currently ${value}`}
        className="flex size-6 items-center justify-center rounded-full hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:hover:bg-muted"
      >
        <StatusSwatch color={value} className="size-3.5" />
      </button>
      {open && (
        <div className="absolute left-0 top-8 z-20 flex gap-1.5 rounded-full border border-[#E8EAED] bg-surface p-2 shadow-pop dark:border-border">
          {STATUS_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              onClick={() => {
                onChange(c);
                setOpen(false);
              }}
              className={cn(
                "size-4 rounded-full ring-offset-2 ring-offset-surface transition-transform hover:scale-110",
                statusColorClass(c),
                c === value && "ring-2 ring-[#2F7EDA]",
              )}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function CategorySelect({
  value,
  disabled,
  onChange,
}: {
  value: StatusCategoryDto;
  disabled: boolean;
  onChange: (category: StatusCategoryDto) => void;
}) {
  return (
    <PillSelect
      value={value}
      disabled={disabled}
      aria-label="Category"
      onChange={(e) => onChange(e.target.value as StatusCategoryDto)}
      className="w-[120px]"
      selectClassName="h-8 border border-[#E8EAED] bg-surface pl-3 pr-7 text-xs font-medium text-[#2E3440] dark:border-border dark:text-foreground-soft"
      iconClassName={cn("right-2", MUTED)}
    >
      {STATUS_CATEGORIES.map((c) => (
        <option key={c} value={c}>
          {CATEGORY_LABEL[c]}
        </option>
      ))}
    </PillSelect>
  );
}

function AddStatusDialog({
  projectId,
  onClose,
  onAdded,
}: {
  projectId: string;
  onClose: () => void;
  onAdded: () => void;
}) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState<StatusCategoryDto>("IN_PROGRESS");
  const [color, setColor] = useState<string>("violet");
  const [saving, setSaving] = useState(false);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={DIALOG}>
        <DialogTitle>Add a status</DialogTitle>
        <DialogDescription>
          It becomes a column on the board, in the position you put it.
        </DialogDescription>
        <div className="mt-4 space-y-3">
          <Input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Blocked"
            aria-label="Status name"
          />
          <div className="flex items-center gap-2">
            <ColorPicker value={color} disabled={saving} onChange={setColor} />
            <CategorySelect value={category} disabled={saving} onChange={setCategory} />
          </div>
          {/* The one choice with consequences past the board — say what they are
              rather than listing four enum values and letting people guess. */}
          <p className="rounded-lg bg-muted/50 px-3 py-2 text-[12px] text-muted-foreground">
            {CATEGORY_HELP[category]}
          </p>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            disabled={!name.trim() || saving}
            onClick={async () => {
              setSaving(true);
              try {
                await apiRequest(`/api/projects/${projectId}/statuses`, {
                  method: "POST",
                  body: { name: name.trim(), category, color },
                });
                toast.success(`Added ${name.trim()}`);
                onAdded();
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Couldn't add it.");
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Add status
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DeleteStatusDialog({
  projectId,
  status,
  others,
  onClose,
  onDeleted,
}: {
  projectId: string;
  status: WorkflowStatusWithCountDto;
  others: WorkflowStatusWithCountDto[];
  onClose: () => void;
  onDeleted: () => void;
}) {
  // Only same-category replacements are offered: moving work to a different
  // kind of status would change whether it counts as finished (BR-6), and the
  // server refuses it anyway — better not to offer it than to explain it after.
  const candidates = others.filter((s) => s.category === status.category);
  const [replacementId, setReplacementId] = useState(candidates[0]?.id ?? "");
  const [saving, setSaving] = useState(false);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={DIALOG}>
        <DialogTitle>Delete “{status.name}”</DialogTitle>
        <DialogDescription>
          {status.issueCount > 0
            ? `${status.issueCount} ${status.issueCount === 1 ? "issue is" : "issues are"} in this status. Choose where they go.`
            : "Nothing is in this status."}
        </DialogDescription>

        {candidates.length === 0 ? (
          <p className="mt-4 rounded-lg border border-warning/40 bg-warning-tint px-3 py-2 text-[12px] text-warning-ink">
            This is the only <b>{CATEGORY_LABEL[status.category].toLowerCase()}</b> status.
            Add another one before deleting this.
          </p>
        ) : (
          <div className="mt-4">
            <Select value={replacementId} onValueChange={setReplacementId}>
              <SelectTrigger aria-label="Move its issues to">
                <SelectValue placeholder="Move its issues to…" />
              </SelectTrigger>
              <SelectContent>
                {candidates.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={!replacementId || saving || candidates.length === 0}
            onClick={async () => {
              setSaving(true);
              try {
                const res = await apiRequest<{ movedIssues: number }>(
                  `/api/projects/${projectId}/statuses/${status.id}`,
                  { method: "DELETE", body: { replacementId } },
                );
                toast.success(
                  res.movedIssues > 0
                    ? `Deleted — ${res.movedIssues} issue${res.movedIssues === 1 ? "" : "s"} moved`
                    : "Deleted",
                );
                onDeleted();
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Couldn't delete it.");
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Delete status
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function TransitionSection({
  projectId,
  data,
  busy,
  onSaved,
}: {
  projectId: string;
  data: WorkflowDto;
  busy: boolean;
  onSaved: () => void;
}) {
  const key = (from: string, to: string) => `${from}>${to}`;
  const [allowed, setAllowed] = useState<Set<string>>(
    () => new Set(data.transitions.map((t) => key(t.fromStatusId, t.toStatusId))),
  );
  const [enforce, setEnforce] = useState(data.enforceTransitions);
  const [saving, setSaving] = useState(false);

  // A refetched workflow replaces the grid, during render rather than in an
  // effect (UPG-1).
  const [seededFrom, setSeededFrom] = useState(data);
  if (seededFrom !== data) {
    setSeededFrom(data);
    setAllowed(new Set(data.transitions.map((t) => key(t.fromStatusId, t.toStatusId))));
    setEnforce(data.enforceTransitions);
  }

  /**
   * Persist the pair.
   *
   * Turning the switch on does NOT save on its own. The server refuses
   * enforcement with an empty rule set — correctly, since it would freeze every
   * issue where it stands — and saving eagerly made that a deadlock: the switch
   * flipped back before the matrix could render, so there was no way to tick the
   * first box. So the switch reveals the matrix locally, and enforcement is
   * saved the moment the first move is allowed.
   */
  const save = async (nextEnforce: boolean, nextAllowed: Set<string>) => {
    if (nextEnforce && nextAllowed.size === 0) return;
    setSaving(true);
    try {
      await apiRequest(`/api/projects/${projectId}/transitions`, {
        method: "PUT",
        body: {
          enforce: nextEnforce,
          transitions: [...nextAllowed].map((k) => {
            const [fromStatusId, toStatusId] = k.split(">");
            return { fromStatusId, toStatusId };
          }),
        },
      });
      toast.success("Transitions saved");
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save that.");
      setEnforce(data.enforceTransitions);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsCard label="Restrict status changes">
      <div className="mb-5 flex items-center justify-between gap-4">
        <div>
          <h2 className={cn("mb-0.5 text-base font-semibold", INK)}>Restrict status changes</h2>
          <p className={cn("text-[13px]", MUTED)}>Only ticked moves are allowed on the board.</p>
        </div>
        <Switch
          checked={enforce}
          disabled={busy || saving}
          aria-label="Restrict status changes"
          className={enforce ? "bg-[#2F7EDA] dark:bg-brand" : undefined}
          onCheckedChange={(v) => {
            setEnforce(v);
            // Off always persists; on waits for the first ticked move.
            void save(v, allowed);
          }}
        />
      </div>

      {!enforce && (
        <p className={cn("text-[13px]", MUTED)}>
          Off: anything can move anywhere, as in ClickUp and Asana. Turn it on to allow only the
          moves you tick, enforced for everyone.
        </p>
      )}

      {enforce && allowed.size === 0 && (
        <p className="mb-4 rounded-xl border border-warning/40 bg-warning-tint px-3 py-2 text-[12px] text-warning-ink">
          Tick at least one move below to turn this on. Until then nothing is restricted.
        </p>
      )}

      {enforce && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-[#E8EAED] dark:border-border">
                <th className={cn("pb-3 pr-3 pt-2.5 text-left text-xs font-medium", MUTED)}>
                  From ↓ / To →
                </th>
                {data.statuses.map((s) => (
                  <th key={s.id} className={cn("px-3 pb-3 pt-2.5 text-center font-medium", INK)}>
                    <span className="inline-flex items-center gap-1.5">
                      <StatusSwatch color={s.color} className="size-2.5" />
                      <span>{s.name}</span>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.statuses.map((from) => (
                <tr key={from.id} className="h-12 border-b border-[#F1F3F5] dark:border-border/60">
                  <td className="whitespace-nowrap pr-3">
                    <span className={cn("flex items-center gap-2 font-medium", INK)}>
                      <StatusSwatch color={from.color} className="size-3" />
                      <span>{from.name}</span>
                    </span>
                  </td>
                  {data.statuses.map((to) => (
                    <td key={to.id} className="text-center">
                      {from.id === to.id ? (
                        // Staying put is not a transition; a checkbox here would
                        // imply you could forbid an issue from being where it is.
                        <span className="text-[#9AA0A6] dark:text-muted-foreground/60">—</span>
                      ) : (
                        <label className="inline-flex cursor-pointer has-[:disabled]:cursor-not-allowed">
                          <input
                            type="checkbox"
                            className="peer sr-only"
                            aria-label={`Allow ${from.name} to ${to.name}`}
                            checked={allowed.has(key(from.id, to.id))}
                            disabled={saving}
                            onChange={(e) => {
                              const next = new Set(allowed);
                              if (e.target.checked) next.add(key(from.id, to.id));
                              else next.delete(key(from.id, to.id));
                              setAllowed(next);
                              void save(enforce, next);
                            }}
                          />
                          {/* Stitch's empty box edge is #D2D6DB (1.5:1); #91959A
                              is the nearest grey a control's edge shows at (3:1). */}
                          <span
                            aria-hidden
                            className={cn(
                              "flex size-5 items-center justify-center rounded-md peer-focus-visible:ring-2 peer-focus-visible:ring-focus peer-focus-visible:ring-offset-2",
                              allowed.has(key(from.id, to.id))
                                ? "bg-[#276ECA] text-white dark:bg-brand"
                                : "border-[1.5px] border-[#91959A] bg-surface dark:border-muted-foreground",
                            )}
                          >
                            {allowed.has(key(from.id, to.id)) && (
                              <MaterialSymbol name={ms.check_wght700_opsz24} size={15} />
                            )}
                          </span>
                        </label>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SettingsCard>
  );
}

// A status's count opens the Board narrowed to that column — the place that
// lists exactly the issues it counts (audit S-3).
function StatusCount({ projectId, statusId, name, count }: { projectId: string; statusId: string; name: string; count: number }) {
  const noun = count === 1 ? "issue" : "issues";
  if (count === 0) {
    return (
      <>
        0<span className="sr-only"> {noun}</span>
      </>
    );
  }
  return (
    <Link
      href={`/projects/${projectId}/board?${new URLSearchParams({ statusId }).toString()}`}
      title={`Open the ${count.toLocaleString("en-US")} ${noun} in ${name} on the board`}
      className="rounded hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      {count.toLocaleString("en-US")}
      <span className="sr-only"> {noun} in {name}</span>
    </Link>
  );
}
