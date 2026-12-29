"use client";

import { useCallback, useState } from "react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { CopyPill } from "@/shared/components/ui/copy-pill";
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
import { ICON_BUTTON, PRIMARY_BUTTON, RISE, stagger } from "@/shared/components/settings/settings-parts";
import { useIsClient } from "@/features/timesheets/hooks/use-is-client";
import { AdminSwitch, GreyChip } from "@/features/admin/components/admin-parts";
import { PROVIDER_LIST, providerSetup } from "@/features/code-integration/lib/provider-catalog";
import { ago } from "@/features/code-integration/lib/when";
import type { CodeProviderId } from "@/features/code-integration/lib/provider";
import { BackfillPanel } from "@/features/code-integration/components/backfill-panel";
import type { CodeConnectionDto } from "@/features/code-integration/types/code-integration.types";

// Admin → Code (34 §6, 35 §6, Stitch 25f–25h, ADR-0081).
//
// The screen exists to get somebody through a five-minute setup in another
// product's UI. So the two things they need to paste — the webhook URL and the
// secret — appear together, at the moment they are needed, alongside the exact
// checkboxes to tick on the other side.
//
// Note what is NOT in this file: the word GitLab, the word GitHub, and any
// branch on which one is selected. Every provider-specific string and tile
// comes from the catalog, so a third provider adds itself (BR-4).

const ROW = "grid grid-cols-1 items-center gap-2 sm:grid-cols-[130px_minmax(0,1fr)] sm:gap-4";
const ROW_LABEL = "text-[13px] font-medium text-[#5F6672] dark:text-muted-foreground";
const DIALOG =
  "max-h-[92vh] w-[min(560px,94vw)] max-w-none overflow-y-auto rounded-[28px] border-0 bg-surface p-7 shadow-[0_24px_48px_rgba(16,24,40,0.16)]";

function DarkField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-[#2E3440] dark:text-foreground-soft">{label}</span>
      <div className="flex items-center justify-between gap-3 rounded-xl bg-[#16181D] py-2 pl-3.5 pr-2">
        <span className="min-w-0 truncate font-mono text-xs text-white" title={value}>
          {value}
        </span>
        <CopyPill
          value={value}
          label={label.toLowerCase()}
          className="h-7 bg-white px-3 text-[#0B0D12] hover:bg-[#E8EAED]"
        />
      </div>
    </div>
  );
}

export function CodeConnectionsAdmin({ initial }: { initial: CodeConnectionDto[] }) {
  const isClient = useIsClient();
  const [connections, setConnections] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [provider, setProvider] = useState<CodeProviderId>(PROVIDER_LIST[0]!.id);
  const [name, setName] = useState(PROVIDER_LIST[0]!.label);
  const [baseUrl, setBaseUrl] = useState(PROVIDER_LIST[0]!.defaultBaseUrl);
  const [revealed, setRevealed] = useState<(CodeConnectionDto & { secret: string }) | null>(null);
  const [deleting, setDeleting] = useState<CodeConnectionDto | null>(null);
  // Rename or move host without recreating — the webhook URL and secret stay
  // (audit S-13; PATCH has always taken name and baseUrl).
  const [editing, setEditing] = useState<{ id: string; name: string; baseUrl: string; hint: string } | null>(null);

  const setup = providerSetup(provider);

  // Switching provider re-fills the two fields, because a host URL for the
  // previous one is never right for the next. Only if they are still untouched
  // defaults, though — silently discarding a name somebody typed to save them
  // one edit is a bad trade.
  const chooseProvider = (next: CodeProviderId) => {
    const chosen = providerSetup(next);
    setProvider(next);
    setName((current) => (PROVIDER_LIST.some((p) => p.label === current) ? chosen.label : current));
    setBaseUrl((current) =>
      PROVIDER_LIST.some((p) => p.defaultBaseUrl === current) ? chosen.defaultBaseUrl : current,
    );
  };

  const load = useCallback(async () => {
    try {
      setConnections(await apiRequest<CodeConnectionDto[]>("/api/admin/code-connections"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't load connections.");
    }
  }, []);

  const mutate = useCallback(
    async <T,>(fn: () => Promise<T>, success: string): Promise<T | null> => {
      setBusy(true);
      try {
        const result = await fn();
        await load();
        toast.success(success);
        return result;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "That didn't work.");
        return null;
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  const now = isClient ? new Date() : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex justify-end">
        <button type="button" className={PRIMARY_BUTTON} onClick={() => setCreating(true)}>
          + Add connection
        </button>
      </div>

      {connections.length === 0 ? (
        <div className="rounded-[14px] border border-dashed border-[#E8EAED] px-6 py-10 text-center dark:border-border">
          <MaterialSymbol name={ms.code} size={22} className="mx-auto text-[#5F6672] dark:text-muted-foreground" />
          <p className="mt-2 text-[13px] font-medium text-[#0B0D12] dark:text-foreground">No connections yet</p>
          <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-[#5F6672] dark:text-muted-foreground">
            Put an issue key — <code className="font-mono">VWP-123</code> — in a branch name, a commit message,
            or a merge request, and it shows on that issue. Add a connection, then paste the webhook URL and
            secret into {PROVIDER_LIST.map((p) => p.label).join(" or ")}.
          </p>
        </div>
      ) : (
        connections.map((connection, i) => {
          const provided = providerSetup(connection.provider);
          return (
            <article
              key={connection.id}
              aria-label={connection.name}
              style={stagger(i, 60)}
              className={cn(
                RISE,
                "flex flex-col gap-5 rounded-[14px] border border-[#E8EAED] bg-surface p-6 shadow-[0_1px_2px_rgba(11,13,18,0.02)] dark:border-border",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className={cn("flex min-w-0 items-center gap-3.5", !connection.active && "opacity-60")}>
                  <span
                    className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-xl",
                      provided.tile.className,
                    )}
                  >
                    <MaterialSymbol name={provided.tile.icon} size={20} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="truncate text-[15px] font-semibold leading-[1.3] text-[#0B0D12] dark:text-foreground">
                      {connection.name}
                    </h2>
                    <p className="mt-0.5 truncate font-mono text-xs text-[#5F6672] dark:text-muted-foreground">
                      {connection.baseUrl}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-2 text-xs font-medium text-[#2E3440] dark:text-foreground-soft">
                    <span
                      aria-hidden="true"
                      className={cn("size-2 rounded-full", connection.lastEventAt ? "bg-[#40C057]" : "bg-[#F59F00]")}
                    />
                    {connection.lastEventAt
                      ? `Last event ${now ? ago(connection.lastEventAt, now) : ""}`
                      : "Nothing has arrived yet"}
                  </span>
                  <AdminSwitch
                    label={`${connection.active ? "Disable" : "Enable"} ${connection.name}`}
                    checked={connection.active}
                    disabled={busy}
                    onCheckedChange={(active) =>
                      void mutate(
                        () =>
                          apiRequest(`/api/admin/code-connections/${connection.id}`, {
                            method: "PATCH",
                            body: { active },
                          }),
                        active ? "Connection enabled." : "Connection disabled.",
                      )
                    }
                  />
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      aria-label={`Actions for ${connection.name}`}
                      className={cn(ICON_BUTTON, "size-7")}
                    >
                      <MaterialSymbol name={ms.more_horiz} size={18} />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onSelect={() =>
                          setEditing({
                            id: connection.id,
                            name: connection.name,
                            baseUrl: connection.baseUrl,
                            hint: provided.baseUrlHint,
                          })
                        }
                      >
                        Edit name and host
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="text-[#C2413F] focus:text-[#C2413F] dark:text-danger-text"
                        onSelect={() => setDeleting(connection)}
                      >
                        Delete connection
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>

              <div className="flex flex-col gap-3.5">
                {connection.webhookUrl && (
                  <div className={ROW}>
                    <span className={ROW_LABEL}>Webhook URL</span>
                    <div className="flex items-center gap-2">
                      <input
                        readOnly
                        aria-label={`Webhook URL for ${connection.name}`}
                        value={connection.webhookUrl}
                        onFocus={(e) => e.currentTarget.select()}
                        className="h-[34px] min-w-0 flex-1 rounded-lg border border-[#E8EAED] bg-[#F8F9FA] px-3 font-mono text-xs text-[#2E3440] outline-none focus-visible:border-[#2F7EDA] focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border dark:bg-surface-sunken dark:text-foreground-soft"
                      />
                      <CopyPill
                        value={connection.webhookUrl}
                        label="webhook URL"
                        className="h-8 border border-[#E8EAED] bg-surface text-[#2E3440] hover:bg-[#F1F3F5] dark:border-border dark:text-foreground dark:hover:bg-muted"
                      />
                    </div>
                  </div>
                )}
                <div className={ROW}>
                  <span className={ROW_LABEL}>Events to tick</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {connection.eventsToEnable.map((event) => (
                      <GreyChip key={event} className="px-3 py-1">
                        {event}
                      </GreyChip>
                    ))}
                  </div>
                </div>
                <div className={ROW}>
                  <span className={ROW_LABEL}>On merge</span>
                  <span className="text-[13px] text-[#5F6672] dark:text-muted-foreground">
                    {connection.onMergeStatusId ? "Moves the issue to a set status" : "Do nothing (default)"}
                  </span>
                </div>
              </div>

              {connection.authMode === "APP" ? (
                <>
                  <div className="border-t border-[#E8EAED] dark:border-border" />
                  <BackfillPanel
                    connection={connection}
                    onWindowSaved={(backfillDays) =>
                      setConnections((list) =>
                        list.map((c) => (c.id === connection.id ? { ...c, backfillDays } : c)),
                      )
                    }
                  />
                </>
              ) : (
                <>
                  {provided.mustDo.length > 0 && (
                    <ul className="flex flex-col gap-1.5">
                      {provided.mustDo.map((note) => (
                        <li
                          key={note}
                          className="flex items-start gap-2 text-xs text-[#5F6672] dark:text-muted-foreground"
                        >
                          <MaterialSymbol name={ms.check} size={16} className="shrink-0 text-[#40C057]" />
                          {note}
                        </li>
                      ))}
                    </ul>
                  )}
                  <BackfillPanel connection={connection} onWindowSaved={() => undefined} />
                </>
              )}
            </article>
          );
        })
      )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent closeButton={false} overlayClassName="bg-[rgba(16,24,40,0.24)]" className={DIALOG}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <DialogTitle className="text-lg font-semibold leading-[1.3] text-[#0B0D12] dark:text-foreground">
                Edit connection
              </DialogTitle>
              <DialogDescription className="mt-1 text-[13px] text-[#5F6672] dark:text-muted-foreground">
                The webhook URL and secret stay the same.
              </DialogDescription>
            </div>
            <DialogClose aria-label="Close" className={cn(ICON_BUTTON, "size-8")}>
              <MaterialSymbol name={ms.close} size={20} />
            </DialogClose>
          </div>
          {editing && (
            <div className="mt-5 flex flex-col gap-4">
              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-[#16181D] dark:text-foreground">
                Name
                <input
                  value={editing.name}
                  maxLength={60}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  className="h-10 rounded-xl border border-[#E3E5E9] bg-surface px-3.5 text-sm font-normal text-[#16181D] outline-none focus-visible:border-[#2F7EDA] focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border dark:text-foreground"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-[#16181D] dark:text-foreground">
                Host URL
                <input
                  value={editing.baseUrl}
                  onChange={(e) => setEditing({ ...editing, baseUrl: e.target.value })}
                  className="h-10 rounded-xl border border-[#E3E5E9] bg-surface px-3.5 font-normal text-[#16181D] outline-none focus-visible:border-[#2F7EDA] focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border dark:text-foreground font-mono text-[13px]"
                />
                <span className="text-xs font-normal text-[#5F6672] dark:text-muted-foreground">{editing.hint}</span>
              </label>
            </div>
          )}
          <div className="mt-6 flex justify-end gap-2.5">
            <DialogClose className="h-9 rounded-full border border-[#E3E5E9] bg-surface px-4 text-[13px] font-medium text-[#2E3440] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-border dark:text-foreground dark:hover:bg-muted">
              Cancel
            </DialogClose>
            <button
              type="button"
              className={PRIMARY_BUTTON}
              disabled={busy || !editing?.name.trim() || !editing.baseUrl.trim()}
              onClick={async () => {
                if (!editing) return;
                const result = await mutate(
                  () =>
                    apiRequest(`/api/admin/code-connections/${editing.id}`, {
                      method: "PATCH",
                      body: { name: editing.name.trim(), baseUrl: editing.baseUrl.trim() },
                    }),
                  "Connection saved.",
                );
                if (result !== null) setEditing(null);
              }}
            >
              Save
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={creating} onOpenChange={(o) => !o && setCreating(false)}>
        <DialogContent closeButton={false} overlayClassName="bg-[rgba(16,24,40,0.24)]" className={DIALOG}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <DialogTitle className="text-lg font-semibold leading-[1.3] text-[#0B0D12] dark:text-foreground">
                Add a code connection
              </DialogTitle>
              <DialogDescription className="mt-1 text-[13px] text-[#5F6672] dark:text-muted-foreground">
                Pick the host your code lives on. Everything after this is the same either way.
              </DialogDescription>
            </div>
            <DialogClose aria-label="Close" className={cn(ICON_BUTTON, "size-8")}>
              <MaterialSymbol name={ms.close} size={20} />
            </DialogClose>
          </div>
          <div className="mt-5 flex flex-col gap-4">
            <div role="radiogroup" aria-label="Provider" className="grid grid-cols-2 gap-2">
              {PROVIDER_LIST.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={provider === option.id}
                  onClick={() => chooseProvider(option.id)}
                  className={cn(
                    "flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                    provider === option.id
                      ? "border-[#2F7EDA] bg-[#EAF3FD] dark:border-primary dark:bg-accent-tint"
                      : "border-[#E8EAED] hover:bg-[#F8F9FA] dark:border-border dark:hover:bg-muted",
                  )}
                >
                  <span
                    className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", option.tile.className)}
                  >
                    <MaterialSymbol name={option.tile.icon} size={18} />
                  </span>
                  <span>
                    <span className="block text-[13px] font-medium text-[#0B0D12] dark:text-foreground">
                      {option.label}
                    </span>
                    <span className="mt-0.5 block text-xs text-[#5F6672] dark:text-muted-foreground">
                      {option.baseUrlHint}
                    </span>
                  </span>
                </button>
              ))}
            </div>
            <label className="flex flex-col gap-1.5 text-[13px] font-medium text-[#16181D] dark:text-foreground">
              Name
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-10 rounded-xl border border-[#E3E5E9] bg-surface px-3.5 text-sm font-normal text-[#16181D] outline-none focus-visible:border-[#2F7EDA] focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border dark:text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-[13px] font-medium text-[#16181D] dark:text-foreground">
              Host URL
              <input
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder={setup.defaultBaseUrl}
                className="h-10 rounded-xl border border-[#E3E5E9] bg-surface px-3.5 font-mono text-[13px] font-normal text-[#16181D] outline-none focus-visible:border-[#2F7EDA] focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border dark:text-foreground"
              />
              <span className="text-xs font-normal text-[#5F6672] dark:text-muted-foreground">{setup.baseUrlHint}</span>
            </label>
          </div>
          <div className="mt-6 flex justify-end gap-2.5">
            <DialogClose className="h-9 rounded-full border border-[#E3E5E9] bg-surface px-4 text-[13px] font-medium text-[#2E3440] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-border dark:text-foreground dark:hover:bg-muted">
              Cancel
            </DialogClose>
            <button
              type="button"
              className={PRIMARY_BUTTON}
              disabled={busy || !name.trim() || !baseUrl.trim()}
              onClick={async () => {
                const result = await mutate(
                  () =>
                    apiRequest<CodeConnectionDto & { secret: string }>("/api/admin/code-connections", {
                      method: "POST",
                      body: { name: name.trim(), provider, baseUrl: baseUrl.trim() },
                    }),
                  "Connection created.",
                );
                if (result) {
                  setCreating(false);
                  setRevealed(result);
                }
              }}
            >
              Create
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 25g: both values together, because they are pasted into the same form
          on the other side, within the same minute (BR-11: shown once). */}
      <Dialog open={revealed !== null} onOpenChange={(o) => !o && setRevealed(null)}>
        <DialogContent closeButton={false} overlayClassName="bg-[rgba(16,24,40,0.24)]" className={DIALOG}>
          <DialogClose aria-label="Close" className={cn(ICON_BUTTON, "absolute right-5 top-5 size-8")}>
            <MaterialSymbol name={ms.close} size={20} />
          </DialogClose>
          {revealed && (
            <div className="flex flex-col gap-5">
              <div className="flex items-start gap-3.5 pr-8">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#E7F5EE] text-[#16794B] dark:bg-success-tint dark:text-success-ink">
                  <MaterialSymbol name={ms.check_circle_fill1} size={22} />
                </span>
                <div>
                  <DialogTitle className="text-lg font-semibold leading-[1.3] text-[#0B0D12] dark:text-foreground">
                    Connection created
                  </DialogTitle>
                  <DialogDescription className="mt-1 text-[13px] leading-[1.45] text-[#5F6672] dark:text-muted-foreground">
                    Paste both into your {providerSetup(revealed.provider).label} webhook settings —{" "}
                    {providerSetup(revealed.provider).where}.
                  </DialogDescription>
                </div>
              </div>
              <div className="flex flex-col gap-4">
                {revealed.webhookUrl && <DarkField label="Webhook URL" value={revealed.webhookUrl} />}
                <DarkField label={providerSetup(revealed.provider).secretFieldLabel} value={revealed.secret} />
              </div>
              {providerSetup(revealed.provider).mustDo.length > 0 && (
                <ul className="flex flex-col gap-1.5">
                  {providerSetup(revealed.provider).mustDo.map((note) => (
                    <li key={note} className="flex items-start gap-2 text-xs text-[#5F6672] dark:text-muted-foreground">
                      <MaterialSymbol name={ms.check} size={16} className="shrink-0 text-[#40C057]" />
                      {note}
                    </li>
                  ))}
                </ul>
              )}
              {/* #C2413F on #FDEDEC is 4.49:1 → #C1413F. */}
              <p className="flex items-center gap-2.5 rounded-xl bg-[#FDEDEC] px-3.5 py-3 text-[13px] font-medium leading-[1.4] text-[#C1413F] dark:bg-danger-tint dark:text-danger-text">
                <MaterialSymbol name={ms.info} size={18} className="shrink-0" />
                You won&apos;t see this secret again — copy it now.
              </p>
              <div className="mt-1 flex justify-end">
                <DialogClose className={PRIMARY_BUTTON}>Done</DialogClose>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent
          closeButton={false}
          overlayClassName="bg-[rgba(16,24,40,0.24)]"
          className="w-[min(440px,94vw)] rounded-[28px] border-0 bg-surface p-6 shadow-[0_24px_48px_rgba(16,24,40,0.16)]"
        >
          <DialogTitle className="text-lg font-semibold text-[#16181D] dark:text-foreground">
            Delete “{deleting?.name}”?
          </DialogTitle>
          <DialogDescription className="mt-2 text-[13px] leading-[1.5] text-[#5F6672] dark:text-muted-foreground">
            Links already on issues stay. Nothing new arrives from this host until you add it again, with a new
            secret.
          </DialogDescription>
          <div className="mt-6 flex justify-end gap-2.5">
            <DialogClose
              autoFocus
              className="h-9 rounded-full border border-[#E3E5E9] bg-surface px-4 text-[13px] font-medium text-[#2E3440] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-border dark:text-foreground dark:hover:bg-muted"
            >
              Cancel
            </DialogClose>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (!deleting) return;
                const done = await mutate(async () => {
                  await apiRequest(`/api/admin/code-connections/${deleting.id}`, { method: "DELETE" });
                  return true;
                }, "Connection deleted.");
                if (done) setDeleting(null);
              }}
              className="h-9 rounded-full bg-[#C2413F] px-4 text-[13px] font-semibold text-white hover:bg-[#A93533] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:opacity-60"
            >
              Delete connection
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
