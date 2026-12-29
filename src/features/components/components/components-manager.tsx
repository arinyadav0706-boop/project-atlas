"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ConfirmDialog } from "@/shared/components/ui/confirm-dialog";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import { usePagination } from "@/shared/hooks/use-pagination";
import { initialsOf, stableTint } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";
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
import type {
  ComponentDto,
  ComponentListDto,
} from "@/features/components/types/component.types";

// Project → Settings → Components, drawn as Stitch 22e.

const NO_OWNER = "__none__";
const PAGE = 10;

type Member = { userId: string; name: string };

const FIELD =
  "rounded-full border border-[#E8EAED] bg-surface text-[13px] focus-visible:border-[#2F7EDA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border";

function OwnerSelect({
  value,
  onChange,
  members,
  className,
  height,
}: {
  value: string;
  onChange: (value: string) => void;
  members: Member[];
  className?: string;
  height: string;
}) {
  return (
    <PillSelect
      aria-label="Owner"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn("w-[180px] shrink-0", className)}
      selectClassName={cn(
        FIELD,
        height,
        "pl-3.5 pr-[34px]",
        value === NO_OWNER
          ? "text-[#5F6672] dark:text-muted-foreground"
          : "text-[#2E3440] dark:text-foreground-soft",
      )}
      iconSize={18}
      iconClassName={cn("right-3", MUTED)}
    >
      <option value={NO_OWNER}>No owner</option>
      {members.map((m) => (
        <option key={m.userId} value={m.userId}>
          {m.name}
        </option>
      ))}
    </PillSelect>
  );
}

export function ComponentsManager({
  projectId,
  members,
  initial,
}: {
  projectId: string;
  members: Member[];
  /** Server-loaded, so the table draws with the page instead of after it. */
  initial?: ComponentListDto;
}) {
  // The settings nav counts components; refresh it after a create or delete (audit S-1).
  const router = useRouter();
  const [deleting, setDeleting] = useState<ComponentDto | null>(null);
  const [items, setItems] = useState<ComponentDto[]>(initial?.items ?? []);
  const [canManage, setCanManage] = useState(initial?.canManage ?? false);
  const [loading, setLoading] = useState(!initial);
  const [name, setName] = useState("");
  const [ownerId, setOwnerId] = useState<string>(NO_OWNER);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (initial) return;
    apiRequest<ComponentListDto>(`/api/projects/${projectId}/components`)
      .then((data) => {
        setItems(data.items);
        setCanManage(data.canManage);
      })
      .catch(() => toast.error("Couldn't load components."))
      .finally(() => setLoading(false));
  }, [projectId, initial]);

  async function create() {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      const created = await apiRequest<ComponentDto>(
        `/api/projects/${projectId}/components`,
        { method: "POST", body: { name: trimmed, ownerId: ownerId === NO_OWNER ? null : ownerId } },
      );
      setItems((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      router.refresh();
      setName("");
      setOwnerId(NO_OWNER);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't create the component.");
    } finally {
      setBusy(false);
    }
  }

  // Deleting takes the component off every issue in the project, so it asks first (S-2).
  async function remove(id: string): Promise<boolean> {
    try {
      await apiRequest(`/api/components/${id}`, { method: "DELETE" });
      setItems((prev) => prev.filter((c) => c.id !== id));
      router.refresh();
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't delete the component.");
      return false;
    }
  }

  function onSaved(updated: ComponentDto) {
    setItems((prev) =>
      prev
        .map((c) => (c.id === updated.id ? updated : c))
        .sort((a, b) => a.name.localeCompare(b.name)),
    );
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.owner?.name && c.owner.name.toLowerCase().includes(q)),
    );
  }, [items, search]);

  const { paginatedItems, currentPage, totalPages, pageSize, startIndex, endIndex, setPage, setPageSize } =
    usePagination({ items: filtered, initialPageSize: PAGE, itemLabel: "components", resetDeps: [search] });

  return (
    <SettingsCard>
      <CardHeader
        icon={ms.widgets}
        tile="bg-[#FFF4E5] text-[#E67700] dark:bg-cat-orange-tint dark:text-cat-orange-ink"
        title="Components"
        description="The owner is the default assignee for unassigned issues in that component."
      />

      {loading ? (
        <p className={cn("text-[13px]", MUTED)}>Loading components…</p>
      ) : (
        <>
          {canManage && (
            <div className="mb-5 flex items-center gap-2.5">
              <input
                aria-label="New component name"
                placeholder="New component name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && create()}
                className={cn(
                  FIELD,
                  "h-[38px] min-w-0 flex-1 px-3.5 text-[#0B0D12] placeholder:text-[#5F6672] dark:text-foreground dark:placeholder:text-muted-foreground",
                )}
              />
              <OwnerSelect value={ownerId} onChange={setOwnerId} members={members} height="h-[38px]" />
              <button
                type="button"
                onClick={create}
                disabled={!name.trim() || busy}
                className={cn(PRIMARY_BUTTON, "h-[38px]")}
              >
                {busy ? "Adding…" : "Add component"}
              </button>
            </div>
          )}

          {items.length > 5 && (
            <div className="relative mb-4 flex w-[280px] max-w-full items-center">
              <MaterialSymbol name={ms.search} size={16} className={cn("pointer-events-none absolute left-3", MUTED)} />
              <input
                type="search"
                aria-label="Filter components"
                placeholder="Filter components…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={cn(
                  FIELD,
                  "h-[34px] w-full pl-[34px] pr-3.5 text-[#0B0D12] placeholder:text-[#5F6672] dark:text-foreground dark:placeholder:text-muted-foreground",
                )}
              />
            </div>
          )}

          {filtered.length === 0 ? (
            <p className={cn("rounded-xl border border-dashed border-[#E8EAED] px-4 py-8 text-center text-xs dark:border-border", MUTED)}>
              {items.length === 0 ? "No components yet." : "No matching components found."}
            </p>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-[#E8EAED] dark:border-border">
                  <th className={cn(TABLE_HEAD, "pb-2.5 text-left")}>Component</th>
                  <th className={cn(TABLE_HEAD, "pb-2.5 text-left")}>Owner (default assignee)</th>
                  <th className="w-20 pb-2.5">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {paginatedItems.map((component) => (
                  <ComponentRow
                    key={component.id}
                    component={component}
                    members={members}
                    canManage={canManage}
                    onSaved={onSaved}
                    href={`/projects/${projectId}/issues?${new URLSearchParams({ componentIds: component.id, group: "none" }).toString()}`}
                    onRemove={() => setDeleting(component)}
                  />
                ))}
              </tbody>
            </table>
          )}

          {filtered.length > PAGE && (
            <PillPagination
              label="Components pages"
              noun="Components"
              page={currentPage}
              pages={totalPages}
              from={startIndex + 1}
              to={endIndex}
              total={filtered.length}
              pageSize={pageSize}
              onPage={setPage}
              onPageSize={setPageSize}
              sizes={[10, 25, 50]}
              className="mt-4 min-h-0 px-0 py-0 text-xs"
            />
          )}
        </>
      )}
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete the component “${deleting?.name ?? ""}”?`}
        description="It comes off every issue in this project that has it. The issues themselves stay as they are."
        confirmLabel="Delete component"
        busyLabel="Deleting…"
        onConfirm={() => (deleting ? remove(deleting.id) : Promise.resolve(true))}
        onOpenChange={(open) => !open && setDeleting(null)}
      />
    </SettingsCard>
  );
}

function ComponentRow({
  component,
  members,
  canManage,
  onSaved,
  onRemove,
  href,
}: {
  component: ComponentDto;
  /** The project's issues in this component (audit S-4). */
  href: string;
  members: Member[];
  canManage: boolean;
  onSaved: (c: ComponentDto) => void;
  onRemove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(component.name);
  const [ownerId, setOwnerId] = useState<string>(component.owner?.id ?? NO_OWNER);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const updated = await apiRequest<ComponentDto>(`/api/components/${component.id}`, {
        method: "PATCH",
        body: { name: name.trim(), ownerId: ownerId === NO_OWNER ? null : ownerId },
      });
      onSaved(updated);
      setEditing(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save the component.");
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <tr className="h-[52px] border-b border-[#E8EAED] bg-[#F8F9FA] dark:border-border dark:bg-surface-sunken">
        <td className="pr-3">
          <input
            aria-label="Component name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
              if (e.key === "Escape") setEditing(false);
            }}
            autoFocus
            className="h-8 w-full max-w-[240px] rounded-full border border-[#2F7EDA] bg-surface px-3 text-[13px] text-[#0B0D12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/30 dark:text-foreground"
          />
        </td>
        <td className="pr-3">
          <OwnerSelect value={ownerId} onChange={setOwnerId} members={members} height="h-8" />
        </td>
        <td className="text-right">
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
    <tr className="h-[52px] border-b border-[#E8EAED] dark:border-border">
      <td className={cn("pr-3 text-[13px] font-medium", INK)}>
        <Link
          href={href}
          title={`Issues in ${component.name}`}
          className="rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {component.name}
        </Link>
      </td>
      <td className="pr-3">
        {component.owner ? (
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden
              className={cn(
                "inline-flex size-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                stableTint(component.owner.name),
              )}
            >
              {initialsOf(component.owner.name)}
            </span>
            <span className="text-[13px] text-[#2E3440] dark:text-foreground-soft">
              {component.owner.name}
            </span>
          </div>
        ) : (
          <span className={cn("text-[13px]", MUTED)}>No owner</span>
        )}
      </td>
      <td className="text-right">
        {canManage && (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label={`Edit ${component.name}`}
              title="Edit component"
              className={cn(ICON_BUTTON, "size-[30px]")}
            >
              <MaterialSymbol name={ms.edit} size={18} />
            </button>
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Delete ${component.name}`}
              title="Delete component"
              className={cn(ICON_BUTTON, "size-[30px] hover:bg-danger-tint hover:text-[#C2413F] dark:hover:text-danger-text")}
            >
              <MaterialSymbol name={ms.delete} size={18} />
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}
