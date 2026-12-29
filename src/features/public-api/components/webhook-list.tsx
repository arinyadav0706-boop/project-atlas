"use client";

import { useMemo, useState } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import { Switch } from "@/shared/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { SWITCH_ON } from "@/shared/components/settings/settings-parts";
import { usePagination } from "@/shared/hooks/use-pagination";
import { cn } from "@/shared/lib/utils";
import {
  DEV_CARD,
  EventChip,
  HEAD_ROW,
  INK,
  MUTED,
  PRIMARY_PILL,
  RISE,
  TABLE_FRAME,
} from "@/features/public-api/components/developer-parts";
import { FilterField } from "@/features/public-api/components/token-list";
import type { WebhookDto } from "@/features/public-api/types/public-api.types";

const TURN_ON_HINT = "Turn on — clears the reason and the failure count";

function HookSwitch({
  hook,
  busy,
  onToggle,
}: {
  hook: WebhookDto;
  busy: boolean;
  onToggle: (active: boolean) => void;
}) {
  const control = (
    <Switch
      size="sm"
      checked={hook.active}
      disabled={busy}
      aria-label={`${hook.active ? "Disable" : "Enable"} ${hook.url}`}
      onCheckedChange={onToggle}
      className={cn(hook.active && SWITCH_ON)}
    />
  );
  // 26d: an auto-disabled hook says what turning it back on does.
  if (hook.active || !hook.disabledReason) return control;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{control}</TooltipTrigger>
      <TooltipContent
        side="bottom"
        align="start"
        className="max-w-none rounded-lg bg-[#16181D] px-2.5 py-1.5 text-[11px] font-medium text-white shadow-[0_4px_12px_rgba(11,13,18,0.15)]"
      >
        {TURN_ON_HINT}
      </TooltipContent>
    </Tooltip>
  );
}

/** Stitch 26's Webhooks card: org admins only (BR-12). */
export function WebhooksCard({
  webhooks,
  busy,
  onNew,
  onToggleActive,
  onOpenDeliveries,
  onEdit,
  onDelete,
  style,
}: {
  webhooks: WebhookDto[];
  busy: boolean;
  onNew: () => void;
  onToggleActive: (hook: WebhookDto, active: boolean) => void;
  onOpenDeliveries: (hook: WebhookDto) => void;
  /** URL and events; the signing secret stays the same (S-19). */
  onEdit: (hook: WebhookDto) => void;
  onDelete: (hook: WebhookDto) => void;
  style?: React.CSSProperties;
}) {
  const [search, setSearch] = useState("");
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return webhooks;
    return webhooks.filter(
      (h) => h.url.toLowerCase().includes(q) || h.events.some((e) => e.toLowerCase().includes(q)),
    );
  }, [webhooks, search]);

  const { paginatedItems, currentPage, totalPages, pageSize, setPage, setPageSize } = usePagination({
    items: filtered,
    initialPageSize: 5,
    itemLabel: "webhooks",
    resetDeps: [search],
  });

  return (
    <section aria-labelledby="webhooks-title" style={style} className={cn(DEV_CARD, "gap-4", RISE)}>
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 id="webhooks-title" className={cn("text-[15px] font-semibold", INK)}>
            Webhooks
          </h2>
          <p className={cn("mt-0.5 text-[13px]", MUTED)}>
            We send a signed request to your URL when something changes.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {webhooks.length > 3 && (
            <FilterField label="Filter webhooks" value={search} onChange={setSearch} />
          )}
          <button type="button" onClick={onNew} className={PRIMARY_PILL}>
            + New webhook
          </button>
        </div>
      </div>

      {webhooks.length === 0 ? (
        <p
          className={cn(
            "rounded-xl border border-[#E8EAED] px-4 py-8 text-center text-[13px] dark:border-border",
            MUTED,
          )}
        >
          No webhooks yet.
        </p>
      ) : (
        <div className={TABLE_FRAME}>
          <TooltipProvider delayDuration={150}>
            <table className="w-full table-fixed text-[13px]">
              {/* Stitch 26: URL 2.2fr · EVENTS 2.2fr · ACTIVE 0.7fr · actions 1.1fr. */}
              <colgroup>
                <col className="w-[35.5%]" />
                <col className="w-[35.5%]" />
                <col className="w-[11.3%]" />
                <col className="w-[17.7%]" />
              </colgroup>
              <thead>
                <tr className={HEAD_ROW}>
                  <th className="pl-4 text-left font-semibold">URL</th>
                  <th className="text-left font-semibold">Events</th>
                  <th className="text-left font-semibold">Active</th>
                  <th className="pr-4">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              {paginatedItems.length === 0 ? (
                <tbody>
                  <tr>
                    <td colSpan={4} className={cn("py-6 text-center", MUTED)}>
                      No matching webhooks found.
                    </td>
                  </tr>
                </tbody>
              ) : (
                  paginatedItems.map((hook) => {
                    const reason = !hook.active ? hook.disabledReason : null;
                    return (
                      // One body per hook, so its reason line shares the row's hover.
                      <tbody
                        key={hook.id}
                        className="border-b border-[#E8EAED] transition-colors last:border-b-0 hover:bg-[#F8F9FA] dark:border-border dark:hover:bg-muted/40"
                      >
                        <tr>
                          <td className={cn("pl-4 pr-3", reason ? "pb-0 pt-3" : "py-2.5")}>
                            <p
                              title={hook.url}
                              className={cn("truncate font-mono text-xs", INK)}
                            >
                              {hook.url}
                            </p>
                          </td>
                          <td className={cn("pr-3", reason ? "pb-0 pt-3" : "py-2.5")}>
                            <span className="flex flex-wrap items-center gap-1.5">
                              {hook.events.map((event) => (
                                <EventChip key={event} event={event} />
                              ))}
                            </span>
                          </td>
                          <td className={reason ? "pb-0 pt-3" : "py-2.5"}>
                            <HookSwitch
                              hook={hook}
                              busy={busy}
                              onToggle={(active) => onToggleActive(hook, active)}
                            />
                          </td>
                          <td className={cn("pr-4", reason ? "pb-0 pt-3" : "py-2.5")}>
                            <span className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                aria-label={`Deliveries for ${hook.url}`}
                                onClick={() => onOpenDeliveries(hook)}
                                className="h-[30px] rounded-full border border-[#E8EAED] bg-surface px-3 text-xs font-medium text-[#2E3440] transition-colors hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-border dark:text-foreground dark:hover:bg-muted"
                              >
                                Deliveries
                              </button>
                              <button
                                type="button"
                                aria-label={`Edit ${hook.url}`}
                                title="Edit"
                                disabled={busy}
                                onClick={() => onEdit(hook)}
                                className="flex size-[30px] items-center justify-center rounded-full text-[#5F6672] transition-colors hover:bg-[#F1F3F5] hover:text-[#0B0D12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-60 dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground"
                              >
                                <MaterialSymbol name={ms.edit} size={18} />
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${hook.url}`}
                                title="Delete"
                                disabled={busy}
                                onClick={() => onDelete(hook)}
                                className="flex size-[30px] items-center justify-center rounded-full text-[#5F6672] transition-colors hover:bg-[#FFF0F3] hover:text-[#CD2F6B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-60 dark:text-muted-foreground dark:hover:bg-danger-tint dark:hover:text-danger-text"
                              >
                                <MaterialSymbol name={ms.delete} size={18} />
                              </button>
                            </span>
                          </td>
                        </tr>
                        {reason && (
                          // The reason wraps and is never truncated (26d); amber, not a red banner.
                          <tr>
                            <td colSpan={4} className="px-4 pb-3 pt-2">
                              <p className="flex items-start gap-1.5 text-xs text-[#B45309] dark:text-warning-ink">
                                {/* #F76707 is 2.9:1 on the hover grey; #F26400 keeps the icon at 3:1. */}
                                <MaterialSymbol
                                  name={ms.warning}
                                  size={15}
                                  className="mt-px shrink-0 text-[#F26400] dark:text-warning-ink"
                                />
                                <span>{reason}</span>
                              </p>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    );
                  })
              )}
            </table>
          </TooltipProvider>
          {filtered.length > 5 && (
            <PillPagination
              label="Webhook pages"
              noun="Webhooks"
              page={currentPage}
              pages={totalPages}
              from={(currentPage - 1) * pageSize + 1}
              to={Math.min(filtered.length, currentPage * pageSize)}
              total={filtered.length}
              pageSize={pageSize}
              onPage={setPage}
              onPageSize={setPageSize}
              sizes={[]}
              className="border-t border-[#E8EAED] dark:border-border"
            />
          )}
        </div>
      )}
    </section>
  );
}
