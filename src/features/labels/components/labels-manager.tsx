"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ConfirmDialog } from "@/shared/components/ui/confirm-dialog";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import { SEARCH_DEBOUNCE_MS } from "@/features/people/lib/person-picker";
import { cn } from "@/shared/lib/utils";
import {
  CardHeader,
  ICON_BUTTON,
  INK,
  MUTED,
  PRIMARY_BUTTON,
  SettingsCard,
  TABLE_HEAD,
} from "@/shared/components/settings/settings-parts";
import {
  LABEL_TABLE_SIZE,
  LABEL_TABLE_SIZES,
  type LabelDto,
  type LabelTableDto,
} from "@/features/labels/types/label.types";

// Project → Settings → Labels, drawn as Stitch 22d. Labels are org-wide
// (17_labels.md), so a rename here renames them everywhere — the subtitle says so.

const DEFAULT_COLOR = "#2F7EDA";

// Stitch 22d's six swatches. A label may hold any #RRGGBB, so the native picker
// stays beside them for the rest.
const SWATCHES: { name: string; hex: string }[] = [
  { name: "Blue", hex: "#2F7EDA" },
  { name: "Violet", hex: "#7950F2" },
  { name: "Pink", hex: "#E64980" },
  { name: "Orange", hex: "#F76707" },
  { name: "Cyan", hex: "#15AABF" },
  { name: "Green", hex: "#40C057" },
];

// `initial` is one page of every label, read on the server for the URL's
// `?q=&page=&pageSize=` (17_labels BR-10, FILT-32): a management table pages
// like Admin → Users, where a picker reads GET /labels (BR-9).
export function LabelsManager({ initial, projectId }: { initial: LabelTableDto; projectId?: string }) {
  // The settings nav counts labels; refresh it after a create or delete (audit S-1).
  const router = useRouter();
  const pathname = usePathname();
  const [navigating, startTransition] = useTransition();
  const { canCreate, canManage } = initial;
  const [name, setName] = useState("");
  const [color, setColor] = useState(DEFAULT_COLOR);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState(initial.q);

  // Labels added or renamed here stay on this page, after its rows if the
  // server now sorts them elsewhere, until the page or the words change: a
  // label you just made doesn't vanish into page 3. During render, not in an
  // effect, so the first frame of a new page is already clean (UPG-1).
  const pageKey = `${initial.q}|${initial.page}|${initial.pageSize}`;
  const [pinned, setPinned] = useState<{ key: string; labels: LabelDto[] }>({ key: pageKey, labels: [] });
  if (pinned.key !== pageKey) setPinned({ key: pageKey, labels: [] });
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const pin = (label: LabelDto) =>
    setPinned((p) => ({ key: p.key, labels: [...p.labels.filter((l) => l.id !== label.id), label] }));

  const pinnedById = new Map(pinned.labels.map((l) => [l.id, l]));
  const onPage = new Set(initial.items.map((l) => l.id));
  const rows = [
    ...initial.items.map((l) => pinnedById.get(l.id) ?? l),
    ...pinned.labels.filter((l) => !onPage.has(l.id)),
  ].filter((l) => !removed.has(l.id));

  function go(next: { q?: string; page?: number; pageSize?: number }, replace = false) {
    const sp = new URLSearchParams();
    const q = (next.q ?? initial.q).trim();
    const size = next.pageSize ?? initial.pageSize;
    const page = next.page ?? 1;
    if (q) sp.set("q", q);
    if (page > 1) sp.set("page", String(page));
    if (size !== LABEL_TABLE_SIZE) sp.set("pageSize", String(size));
    const qs = sp.toString();
    const url = qs ? `${pathname}?${qs}` : pathname;
    startTransition(() => (replace ? router.replace(url, { scroll: false }) : router.push(url, { scroll: false })));
  }

  // Typing searches the server after a pause, from the first page.
  useEffect(() => {
    if (search.trim() === initial.q) return;
    const timer = window.setTimeout(() => go({ q: search }, true), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
    // `go` reads the page it was rendered for; only the words start a search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  async function create() {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      const created = await apiRequest<LabelDto>("/api/labels", {
        method: "POST",
        body: { name: trimmed, color },
      });
      pin(created);
      router.refresh();
      setName("");
      setColor(DEFAULT_COLOR);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't create the label.");
    } finally {
      setBusy(false);
    }
  }

  // Deleting takes the label off every issue in every project, so it asks
  // first (audit S-2).
  const [deleting, setDeleting] = useState<LabelDto | null>(null);
  async function remove(id: string): Promise<boolean> {
    try {
      await apiRequest(`/api/labels/${id}`, { method: "DELETE" });
      setRemoved((prev) => new Set(prev).add(id));
      router.refresh();
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't delete the label.");
      return false;
    }
  }
  // A chip opens the issues carrying it: this project's when opened from its
  // settings, else every project's (audit S-4).
  const labelHref = (id: string) =>
    projectId
      ? `/projects/${projectId}/issues?${new URLSearchParams({ labelIds: id, group: "none" }).toString()}`
      : `/issues?${new URLSearchParams({ labelIds: id }).toString()}`;

  function onSaved(updated: LabelDto) {
    pin(updated);
    router.refresh();
  }

  const pages = Math.max(1, Math.ceil(initial.total / initial.pageSize));
  const from = initial.total === 0 ? 0 : (initial.page - 1) * initial.pageSize + 1;
  const to = Math.min(initial.total, initial.page * initial.pageSize);

  return (
    <SettingsCard>
      <CardHeader
        icon={ms.label}
        tile="bg-[rgba(230,73,128,0.12)] text-[#E64980] dark:bg-cat-pink-tint dark:text-cat-pink-ink"
        title="Labels"
        description="Shared across the organization. Renaming or recolouring changes them in every project."
      />

        <>
          {canCreate && (
            <div className="mb-4 flex items-center gap-2.5">
              <label
                title="Choose colour"
                className="relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#E8EAED] bg-surface has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus dark:border-border"
              >
                <input
                  type="color"
                  aria-label="Label color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
                <span className="block size-4 rounded-full" style={{ backgroundColor: color }} />
              </label>
              <input
                aria-label="New label name"
                placeholder="New label name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && create()}
                className="h-9 min-w-0 flex-1 rounded-full border border-[#E8EAED] bg-surface px-3.5 text-[13px] text-[#0B0D12] placeholder:text-[#5F6672] focus-visible:border-[#2F7EDA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border dark:text-foreground dark:placeholder:text-muted-foreground"
              />
              <button
                type="button"
                onClick={create}
                disabled={!name.trim() || busy}
                className={PRIMARY_BUTTON}
              >
                {busy ? "Adding…" : "Add label"}
              </button>
            </div>
          )}

          {(initial.total > 5 || initial.q !== "" || search !== "") && (
            <div className="relative mb-4 flex w-[280px] max-w-full items-center">
              <MaterialSymbol name={ms.search} size={16} className={cn("pointer-events-none absolute left-3", MUTED)} />
              <input
                type="search"
                aria-label="Filter labels"
                placeholder="Filter labels…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-[34px] w-full rounded-full border border-[#E8EAED] bg-surface pl-[34px] pr-3.5 text-[13px] text-[#0B0D12] placeholder:text-[#5F6672] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/40 dark:border-border dark:text-foreground dark:placeholder:text-muted-foreground"
              />
            </div>
          )}

          {rows.length === 0 ? (
            <p className={cn("rounded-xl border border-dashed border-[#E8EAED] px-4 py-8 text-center text-xs dark:border-border", MUTED)}>
              {initial.q === "" ? "No labels yet." : "No matching labels found."}
            </p>
          ) : (
            <table
              className={cn("w-full border-collapse", navigating && "opacity-60")}
              aria-busy={navigating || undefined}
            >
              <thead>
                <tr className="border-b border-[#E8EAED] dark:border-border">
                  <th className={cn(TABLE_HEAD, "px-1 py-2 text-left")}>Label</th>
                  <th className="px-1 py-2 text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((label) => (
                  <LabelRow
                    key={label.id}
                    label={label}
                    canManage={canManage}
                    onSaved={onSaved}
                    href={labelHref(label.id)}
                    onRemove={() => setDeleting(label)}
                  />
                ))}
              </tbody>
            </table>
          )}

          {initial.total > LABEL_TABLE_SIZE && (
            <PillPagination
              label="Labels pages"
              noun="Labels"
              page={initial.page}
              pages={pages}
              from={from}
              to={to}
              total={initial.total}
              pageSize={initial.pageSize}
              onPage={(page) => go({ page })}
              onPageSize={(pageSize) => go({ pageSize })}
              sizes={[...LABEL_TABLE_SIZES]}
              className="mt-4 min-h-0 px-0 py-0 text-xs"
            />
          )}
        </>
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete the label “${deleting?.name ?? ""}”?`}
        description="It comes off every issue that has it, in every project. The issues themselves stay as they are."
        confirmLabel="Delete label"
        busyLabel="Deleting…"
        onConfirm={() => (deleting ? remove(deleting.id) : Promise.resolve(true))}
        onOpenChange={(open) => !open && setDeleting(null)}
      />
    </SettingsCard>
  );
}

function LabelRow({
  label,
  canManage,
  onSaved,
  onRemove,
  href,
}: {
  label: LabelDto;
  canManage: boolean;
  href: string;
  onSaved: (l: LabelDto) => void;
  onRemove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(label.name);
  const [color, setColor] = useState(label.color);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const updated = await apiRequest<LabelDto>(`/api/labels/${label.id}`, {
        method: "PATCH",
        body: { name: name.trim(), color },
      });
      onSaved(updated);
      setEditing(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save the label.");
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    const custom = !SWATCHES.some((s) => s.hex.toLowerCase() === color.toLowerCase());
    return (
      <tr className="h-12 border-b border-[#E8EAED] bg-[#F8F9FA] dark:border-border dark:bg-surface-sunken">
        <td className="px-1">
          <div className="flex items-center gap-3">
            <input
              aria-label="Label name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void save();
                if (e.key === "Escape") setEditing(false);
              }}
              autoFocus
              className="h-8 w-[200px] rounded-full border border-[#2F7EDA] bg-surface px-3 text-[13px] text-[#0B0D12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/30 dark:text-foreground"
            />
            <div className="flex items-center gap-2" role="radiogroup" aria-label="Label colour">
              {SWATCHES.map((s) => {
                const on = s.hex.toLowerCase() === color.toLowerCase();
                return (
                  <button
                    key={s.hex}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={s.name}
                    title={s.name}
                    onClick={() => setColor(s.hex)}
                    className="size-4 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
                    style={{
                      backgroundColor: s.hex,
                      boxShadow: on ? `0 0 0 2px hsl(var(--surface)), 0 0 0 4px ${s.hex}` : undefined,
                    }}
                  />
                );
              })}
              <label
                title="Custom colour"
                className="relative size-4 cursor-pointer rounded-full bg-[conic-gradient(#E64980,#F76707,#40C057,#15AABF,#2F7EDA,#7950F2,#E64980)] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus has-[:focus-visible]:ring-offset-2"
                style={custom ? { boxShadow: `0 0 0 2px hsl(var(--surface)), 0 0 0 4px ${color}` } : undefined}
              >
                <input
                  type="color"
                  aria-label="Custom colour"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
              </label>
            </div>
          </div>
        </td>
        <td className="px-1 text-right">
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={save}
              disabled={busy || !name.trim()}
              aria-label="Save"
              title="Save"
              className="inline-flex size-7 items-center justify-center rounded-full bg-[#2373CF] text-white hover:bg-[#1F63B8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:opacity-60"
            >
              <MaterialSymbol name={ms.check} size={16} />
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              aria-label="Cancel"
              title="Cancel"
              className="inline-flex size-7 items-center justify-center rounded-full border border-[#E8EAED] bg-surface text-[#5F6672] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-border dark:text-muted-foreground dark:hover:bg-muted"
            >
              <MaterialSymbol name={ms.close} size={16} />
            </button>
          </div>
        </td>
      </tr>
    );
  }

  return (
    <tr className="h-12 border-b border-[#E8EAED] dark:border-border">
      <td className="px-1">
        {/* The label's own colour at 12% (0x1F), the words in ink: any colour
            someone picks stays readable. */}
        <Link
          href={href}
          title={`Issues labelled ${label.name}`}
          className={cn(
            "inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
            INK,
          )}
          style={{ backgroundColor: `${label.color}1F` }}
        >
          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: label.color }} />
          <span>{label.name}</span>
        </Link>
      </td>
      <td className="px-1 text-right">
        {canManage && (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label={`Edit ${label.name}`}
              title="Edit"
              className={cn(ICON_BUTTON, "size-7")}
            >
              <MaterialSymbol name={ms.edit} size={16} />
            </button>
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Delete ${label.name}`}
              title="Delete"
              className={cn(ICON_BUTTON, "size-7 hover:bg-danger-tint hover:text-[#C2413F] dark:hover:text-danger-text")}
            >
              <MaterialSymbol name={ms.delete} size={16} />
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}
