"use client";

import { useState } from "react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import {
  ICON_BUTTON,
  PRIMARY_BUTTON,
  RISE,
  SMALL_DIALOG,
  stagger,
} from "@/shared/components/settings/settings-parts";
import {
  AdminSwitch,
  BODY_ROW,
  GreyChip,
  HEAD_ROW,
  LIST_CARD,
  StatTile,
} from "@/features/admin/components/admin-parts";
import {
  CUSTOM_FIELD_TYPES,
  hasOptions,
  type CustomFieldDefinitionDto,
  type CustomFieldTypeDto,
} from "@/features/custom-fields/types/custom-field.types";

// Admin → Custom fields (Stitch 25 / 25b, ADR-0081, 24_custom_fields §5).
// Colours are Stitch's; text under 4.5:1 sits at the nearest passing shade
// of the same hue (UI-74 a).

const TYPE: Record<CustomFieldTypeDto, { label: string; icon: MaterialSymbolName; ink: string }> = {
  TEXT: { label: "Text", icon: ms.short_text, ink: "text-[#2F7EDA]" },
  NUMBER: { label: "Number", icon: ms.tag, ink: "text-[#40C057]" },
  DATE: { label: "Date", icon: ms.calendar_today, ink: "text-[#2F7EDA]" },
  CHECKBOX: { label: "Checkbox", icon: ms.check_box, ink: "text-[#40C057]" },
  SELECT: { label: "Select", icon: ms.arrow_drop_down_circle, ink: "text-[#F76707]" },
  MULTI_SELECT: { label: "Multi-select", icon: ms.checklist, ink: "text-[#7950F2]" },
  USER: { label: "User", icon: ms.person, ink: "text-[#E64980]" },
  URL: { label: "URL", icon: ms.link, ink: "text-[#15AABF]" },
};

const FIELD_INPUT =
  "h-10 w-full rounded-xl border border-[#E3E5E9] bg-surface px-3.5 text-sm text-[#16181D] outline-none placeholder:text-[#5F6672] focus-visible:border-[#2F7EDA] focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border dark:text-foreground dark:placeholder:text-muted-foreground";
const LABEL = "text-[13px] font-medium text-[#16181D] dark:text-foreground";
const HELP = "text-xs leading-[1.4] text-[#5F6672] dark:text-muted-foreground";

interface DraftOption {
  /** Stable while dragging; never sent. */
  key: string;
  id?: string;
  label: string;
}

interface Draft {
  id?: string;
  name: string;
  type: CustomFieldTypeDto;
  description: string;
  required: boolean;
  options: DraftOption[];
  projectCount: number;
}

let nextKey = 0;
const newKey = () => `opt-${++nextKey}`;

function usedIn(count: number): string {
  if (count === 0) return "Not enabled on any projects";
  return `${count} ${count === 1 ? "project" : "projects"}`;
}

export function CustomFieldsAdmin({ initial }: { initial: CustomFieldDefinitionDto[] }) {
  const [fields, setFields] = useState(initial);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<{ id: string; name: string; projectCount: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  // The Required and Not-enabled tiles filter by what they count, and a
  // search narrows by name (audit S-12).
  const [tile, setTile] = useState<"all" | "required" | "unused">("all");
  const [query, setQuery] = useState("");

  const q = query.trim().toLowerCase();
  const matching = fields.filter(
    (f) =>
      (tile === "all" || (tile === "required" ? f.required : f.projectCount === 0)) &&
      (!q || f.name.toLowerCase().includes(q)),
  );
  const pages = Math.max(1, Math.ceil(matching.length / pageSize));
  const current = Math.min(page, pages);
  const shown = matching.slice((current - 1) * pageSize, current * pageSize);
  const from = matching.length === 0 ? 0 : (current - 1) * pageSize + 1;
  const to = Math.min(matching.length, current * pageSize);

  const open = (field: CustomFieldDefinitionDto) =>
    setDraft({
      id: field.id,
      name: field.name,
      type: field.type,
      description: field.description ?? "",
      required: field.required,
      options: field.options.map((o) => ({ key: newKey(), id: o.id, label: o.label })),
      projectCount: field.projectCount,
    });

  async function save() {
    if (!draft || busy) return;
    setBusy(true);
    try {
      const body = {
        name: draft.name,
        description: draft.description.trim() || null,
        required: draft.required,
        ...(hasOptions(draft.type)
          ? { options: draft.options.map((o) => ({ ...(o.id ? { id: o.id } : {}), label: o.label })) }
          : {}),
      };
      const saved = draft.id
        ? await apiRequest<CustomFieldDefinitionDto>(`/api/admin/custom-fields/${draft.id}`, {
            method: "PATCH",
            body,
          })
        : await apiRequest<CustomFieldDefinitionDto>("/api/admin/custom-fields", {
            method: "POST",
            body: { ...body, type: draft.type },
          });
      setFields((prev) => {
        const next = draft.id ? prev.map((f) => (f.id === draft.id ? saved : f)) : [...prev, saved];
        return next.sort((a, b) => a.name.localeCompare(b.name));
      });
      toast.success(draft.id ? "Field updated" : "Field created");
      setDraft(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save the field.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!deleting || busy) return;
    setBusy(true);
    try {
      await apiRequest(`/api/admin/custom-fields/${deleting.id}`, { method: "DELETE" });
      setFields((prev) => prev.filter((f) => f.id !== deleting.id));
      toast.success(`Deleted “${deleting.name}”.`);
      setDeleting(null);
      setDraft(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't delete the field.");
    } finally {
      setBusy(false);
    }
  }

  const required = fields.filter((f) => f.required).length;
  const unused = fields.filter((f) => f.projectCount === 0).length;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {(
          [
            { id: "all", label: "Fields", value: fields.length, icon: ms.tune_fill1, tint: "bg-[#EAF3FD] text-[#2F7EDA] dark:bg-accent-tint dark:text-primary-ink" },
            { id: "required", label: "Required", value: required, icon: ms.error_fill1, tint: "bg-[#FFF4E6] text-[#F76707] dark:bg-cat-orange-tint dark:text-cat-orange-ink" },
            { id: "unused", label: "Not enabled anywhere", value: unused, icon: ms.visibility_off_fill1, tint: "bg-[#F1F3F5] text-[#5F6672] dark:bg-muted dark:text-muted-foreground" },
          ] as const
        ).map(({ id, ...t }, i) => (
          <StatTile
            key={t.label}
            {...t}
            pressed={tile === id}
            onClick={() => {
              setTile(tile === id ? "all" : id);
              setPage(1);
            }}
            className={RISE}
            style={stagger(i, 60)}
          />
        ))}
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="relative w-full max-w-xs">
          <MaterialSymbol
            name={ms.search}
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#5F6672] dark:text-muted-foreground"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search fields"
            aria-label="Search fields"
            className="h-9 w-full rounded-full border border-[#E8EAED] bg-surface pl-9 pr-3 text-[13px] text-[#0B0D12] outline-none placeholder:text-[#5F6672] focus-visible:ring-2 focus-visible:ring-focus dark:border-border dark:text-foreground dark:placeholder:text-muted-foreground"
          />
        </div>
        <button
          type="button"
          className={PRIMARY_BUTTON}
          onClick={() =>
            setDraft({ name: "", type: "TEXT", description: "", required: false, options: [], projectCount: 0 })
          }
        >
          + New field
        </button>
      </div>

      <div className={LIST_CARD}>
        <table className="w-full table-fixed border-collapse">
          <colgroup>
            <col className="w-[20%]" />
            <col className="w-[14%]" />
            <col className="w-[26%]" />
            <col className="w-[12%]" />
            <col />
            <col className="w-12" />
          </colgroup>
          <thead>
            <tr className={HEAD_ROW}>
              <th scope="col" className="px-4 font-semibold">Name</th>
              <th scope="col" className="px-4 font-semibold">Type</th>
              <th scope="col" className="px-4 font-semibold">Options</th>
              <th scope="col" className="px-4 font-semibold">Required</th>
              <th scope="col" className="px-4 font-semibold">Used in</th>
              <th scope="col" className="px-4">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="text-[13px] text-[#0B0D12] dark:text-foreground">
            {fields.length === 0 ? (
              <tr>
                <td colSpan={6} className="h-28 px-4 text-center text-[#5F6672] dark:text-muted-foreground">
                  No custom fields yet. Add one to capture what your issues need — risk, customer, target
                  version.
                </td>
              </tr>
            ) : shown.length === 0 ? (
              <tr>
                <td colSpan={6} className="h-28 px-4 text-center text-[#5F6672] dark:text-muted-foreground">
                  No field matches.{" "}
                  <button
                    type="button"
                    className="font-medium text-[#1F63B8] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink"
                    onClick={() => {
                      setTile("all");
                      setQuery("");
                    }}
                  >
                    Show all fields
                  </button>
                </td>
              </tr>
            ) : (
              shown.map((field) => {
                const type = TYPE[field.type];
                const extra = field.options.length - 3;
                return (
                  <tr key={field.id} className={cn(BODY_ROW, "h-[52px]")}>
                    <td className="truncate px-4 font-medium">
                      {/* The name opens the editor, as Edit in the menu does (S-12). */}
                      <button
                        type="button"
                        onClick={() => open(field)}
                        className="max-w-full truncate rounded text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                      >
                        {field.name}
                      </button>
                    </td>
                    <td className="px-4">
                      <span className="inline-flex items-center gap-2 text-[#2E3440] dark:text-foreground-soft">
                        <MaterialSymbol name={type.icon} size={16} className={type.ink} />
                        {type.label}
                      </span>
                    </td>
                    <td className="px-4">
                      {hasOptions(field.type) && field.options.length > 0 ? (
                        <span className="flex items-center gap-1.5 overflow-hidden">
                          {field.options.slice(0, 3).map((o) => (
                            <GreyChip key={o.id} className="max-w-[120px] truncate">
                              {o.label}
                            </GreyChip>
                          ))}
                          {extra > 0 && (
                            // #2F7EDA on #EAF3FD is 4.06:1 → #1C6EC9.
                            <span className="rounded-full bg-[#EAF3FD] px-2 py-0.5 text-xs font-semibold text-[#1C6EC9] dark:bg-accent-tint dark:text-primary-ink">
                              +{extra}
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-[#5F6672] dark:text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4">
                      {field.required ? (
                        // #F76707 on #FFF4E6 is 2.9:1 → #BF4D00.
                        <span className="rounded-full bg-[#FFF4E6] px-2.5 py-0.5 text-xs font-semibold text-[#BF4D00] dark:bg-cat-orange-tint dark:text-cat-orange-ink">
                          Required
                        </span>
                      ) : (
                        <span className="text-[#5F6672] dark:text-muted-foreground">—</span>
                      )}
                    </td>
                    <td
                      className={cn(
                        "truncate px-4 tabular-nums",
                        field.projectCount === 0
                          ? "text-[#5F6672] dark:text-muted-foreground"
                          : "text-[#2E3440] dark:text-foreground-soft",
                      )}
                    >
                      {usedIn(field.projectCount)}
                    </td>
                    <td className="px-4 text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          aria-label={`Actions for ${field.name}`}
                          className={cn(ICON_BUTTON, "size-7")}
                        >
                          <MaterialSymbol name={ms.more_horiz} size={18} />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => open(field)}>Edit</DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-[#C2413F] focus:text-[#C2413F] dark:text-danger-text"
                            onSelect={() =>
                              setDeleting({ id: field.id, name: field.name, projectCount: field.projectCount })
                            }
                          >
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        <PillPagination
          label="Custom field pages"
          noun="Fields"
          page={current}
          pages={pages}
          from={from}
          to={to}
          total={matching.length}
          pageSize={pageSize}
          onPage={setPage}
          onPageSize={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          sizes={[10, 25, 50, 100]}
          caret="glyph"
          className="border-t border-[#E8EAED] px-4 dark:border-border"
        />
      </div>

      {draft && (
        <FieldDialog
          draft={draft}
          busy={busy}
          onChange={setDraft}
          onClose={() => setDraft(null)}
          onSave={save}
          onDelete={() =>
            draft.id && setDeleting({ id: draft.id, name: draft.name, projectCount: draft.projectCount })
          }
        />
      )}

      <Dialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent closeButton={false} overlayClassName="bg-[rgba(16,24,40,0.24)]" className={SMALL_DIALOG}>
          <DialogTitle className="text-lg font-semibold text-[#16181D] dark:text-foreground">
            Delete “{deleting?.name}”?
          </DialogTitle>
          <DialogDescription className="mt-2 text-[13px] leading-[1.5] text-[#5F6672] dark:text-muted-foreground">
            It disappears from every project and issue
            {deleting && deleting.projectCount > 0
              ? ` (it's enabled on ${usedIn(deleting.projectCount)})`
              : ""}
            . The values already stored are kept.
          </DialogDescription>
          <div className="mt-6 flex justify-end gap-2.5">
            <DialogClose
              className="h-9 rounded-full border border-[#E3E5E9] bg-surface px-4 text-[13px] font-medium text-[#2E3440] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-border dark:text-foreground dark:hover:bg-muted"
              autoFocus
            >
              Cancel
            </DialogClose>
            <button
              type="button"
              disabled={busy}
              onClick={remove}
              className="h-9 rounded-full bg-[#C2413F] px-4 text-[13px] font-semibold text-white hover:bg-[#A93533] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:opacity-60"
            >
              Delete field
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FieldDialog({
  draft,
  busy,
  onChange,
  onClose,
  onSave,
  onDelete,
}: {
  draft: Draft;
  busy: boolean;
  onChange: (draft: Draft) => void;
  onClose: () => void;
  onSave: () => void;
  onDelete: () => void;
}) {
  const [dragging, setDragging] = useState<number | null>(null);
  const editing = draft.id !== undefined;

  const move = (from: number, to: number) => {
    if (to < 0 || to >= draft.options.length || from === to) return;
    const next = [...draft.options];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved!);
    onChange({ ...draft, options: next });
  };
  const setOption = (i: number, label: string) => {
    const next = [...draft.options];
    next[i] = { ...next[i]!, label };
    onChange({ ...draft, options: next });
  };

  const optionsInvalid = hasOptions(draft.type) && (draft.options.length === 0 || draft.options.some((o) => !o.label.trim()));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        closeButton={false}
        overlayClassName="bg-[rgba(16,24,40,0.24)]"
        className="max-h-[92vh] w-[min(520px,94vw)] max-w-none overflow-y-auto rounded-[28px] border-0 bg-surface p-6 shadow-[0_24px_48px_-12px_rgba(16,24,40,0.18),0_4px_12px_rgba(16,24,40,0.06)]"
      >
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            onSave();
          }}
        >
          <div className="flex items-center justify-between">
            <DialogTitle className="text-lg font-semibold leading-[1.3] tracking-[-0.01em] text-[#16181D] dark:text-foreground">
              {editing ? "Edit field" : "New field"}
            </DialogTitle>
            <DialogClose aria-label="Close" className={cn(ICON_BUTTON, "size-8")}>
              <MaterialSymbol name={ms.close} size={20} />
            </DialogClose>
          </div>
          <DialogDescription className="sr-only">
            A field every project can turn on for its issues.
          </DialogDescription>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="cf-name" className={LABEL}>
              Name
            </label>
            <input
              id="cf-name"
              className={FIELD_INPUT}
              value={draft.name}
              maxLength={60}
              placeholder="e.g. Impact level"
              onChange={(e) => onChange({ ...draft, name: e.target.value })}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="cf-type" className={LABEL}>
              Type
            </label>
            {editing ? (
              <>
                <div
                  id="cf-type"
                  aria-readonly="true"
                  className="flex h-10 items-center justify-between rounded-xl border border-[#E3E5E9] bg-[#F3F5F8] px-3.5 dark:border-border dark:bg-surface-sunken"
                >
                  <span className="text-sm text-[#5F6672] dark:text-muted-foreground">{TYPE[draft.type].label}</span>
                  <MaterialSymbol name={ms.lock} size={18} className="text-[#5F6672] dark:text-muted-foreground" />
                </div>
                <p className={HELP}>
                  The type can&apos;t change: it would reinterpret every stored value. Delete and recreate
                  instead.
                </p>
              </>
            ) : (
              <select
                id="cf-type"
                className={cn(FIELD_INPUT, "cursor-pointer")}
                value={draft.type}
                onChange={(e) => {
                  const type = e.target.value as CustomFieldTypeDto;
                  onChange({
                    ...draft,
                    type,
                    options: hasOptions(type) ? [{ key: newKey(), label: "" }] : [],
                  });
                }}
              >
                {CUSTOM_FIELD_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE[t].label}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span id="cf-required" className={LABEL}>
                Required
              </span>
              <AdminSwitch
                label="Required"
                checked={draft.required}
                onCheckedChange={(required) => onChange({ ...draft, required })}
              />
            </div>
            <p className={HELP}>Checked when an issue is created; existing issues aren&apos;t affected.</p>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="cf-description" className={LABEL}>
              Description <span className="font-normal text-[#5F6672] dark:text-muted-foreground">(optional)</span>
            </label>
            <input
              id="cf-description"
              className={FIELD_INPUT}
              value={draft.description}
              maxLength={300}
              placeholder="How people should fill it in"
              onChange={(e) => onChange({ ...draft, description: e.target.value })}
            />
          </div>

          {hasOptions(draft.type) && (
            <div className="flex flex-col gap-2">
              <span className={LABEL}>Options</span>
              <ul className="flex flex-col gap-2" aria-label="Options">
                {draft.options.map((option, i) => (
                  <li
                    key={option.key}
                    onDragOver={(e) => {
                      if (dragging === null) return;
                      e.preventDefault();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragging !== null) move(dragging, i);
                      setDragging(null);
                    }}
                    className={cn("flex items-center gap-2", dragging === i && "opacity-50")}
                  >
                    <span
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        setDragging(i);
                      }}
                      onDragEnd={() => setDragging(null)}
                      aria-hidden="true"
                      className="flex shrink-0 cursor-grab text-[#8C939F] active:cursor-grabbing dark:text-muted-foreground"
                    >
                      <MaterialSymbol name={ms.drag_indicator} size={18} />
                    </span>
                    <input
                      aria-label={`Option ${i + 1}`}
                      aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                      className="h-[38px] min-w-0 flex-1 rounded-xl border border-[#E3E5E9] bg-surface px-3 text-[13px] text-[#16181D] outline-none focus-visible:border-[#2F7EDA] focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border dark:text-foreground"
                      value={option.label}
                      maxLength={60}
                      placeholder={`Option ${i + 1}`}
                      onChange={(e) => setOption(i, e.target.value)}
                      onKeyDown={(e) => {
                        // The grip's keyboard path: Alt+↑/↓ moves the option.
                        if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
                        e.preventDefault();
                        const to = e.key === "ArrowUp" ? i - 1 : i + 1;
                        move(i, to);
                        const input = e.currentTarget;
                        requestAnimationFrame(() =>
                          input.closest("ul")?.querySelectorAll("input")[to]?.focus(),
                        );
                      }}
                    />
                    <button
                      type="button"
                      aria-label={`Remove ${option.label || `option ${i + 1}`}`}
                      className={cn(ICON_BUTTON, "size-7")}
                      onClick={() =>
                        onChange({ ...draft, options: draft.options.filter((_, j) => j !== i) })
                      }
                    >
                      <MaterialSymbol name={ms.close} size={18} />
                    </button>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="self-start py-1 text-[13px] font-semibold text-[#2777D2] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink"
                onClick={() =>
                  onChange({ ...draft, options: [...draft.options, { key: newKey(), label: "" }] })
                }
              >
                + Add option
              </button>
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            {editing ? (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex items-center gap-1.5 rounded text-[13px] font-medium text-[#C2413F] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-danger-text"
              >
                <MaterialSymbol name={ms.delete} size={18} />
                Delete field
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2.5">
              <DialogClose className="h-9 rounded-full border border-[#E3E5E9] bg-surface px-4 text-[13px] font-medium text-[#2E3440] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-border dark:text-foreground dark:hover:bg-muted">
                Cancel
              </DialogClose>
              <button
                type="submit"
                disabled={busy || !draft.name.trim() || optionsInvalid}
                className={PRIMARY_BUTTON}
              >
                {editing ? "Save changes" : "Create field"}
              </button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
