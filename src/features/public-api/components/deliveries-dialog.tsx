"use client";

import { Fragment, useState } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import { usePagination } from "@/shared/hooks/use-pagination";
import { cn } from "@/shared/lib/utils";
import {
  DIALOG_OVERLAY,
  DeliveryStatusPill,
  EventChip,
  INK,
  MUTED,
  SOFT,
} from "@/features/public-api/components/developer-parts";
import { MAX_ATTEMPTS } from "@/features/public-api/lib/backoff";
import { ago, clock, stamp } from "@/features/public-api/lib/developer-display";
import type { WebhookDeliveryDto, WebhookDto } from "@/features/public-api/types/public-api.types";

function Detail({ label, children, mono }: { label: string; children: React.ReactNode; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className={cn("mb-0.5 text-[11px]", MUTED)}>{label}</dt>
      <dd className={cn("break-all font-medium", INK, mono && "font-mono")}>{children}</dd>
    </div>
  );
}

/**
 * 26f: the latest 50 deliveries, 8 a page. An expanded row shows only what is
 * stored — no request or response bodies exist to show (33_public_api §6).
 * Each row can be sent again as a new delivery (BR-16).
 */
export function DeliveriesDialog({
  deliveries,
  now,
  redelivering,
  onRedeliver,
  onClose,
}: {
  deliveries: { webhook: WebhookDto; rows: WebhookDeliveryDto[] | null };
  now: Date | null;
  /** The delivery being sent again, if any; every Redeliver waits for it. */
  redelivering: string | null;
  onRedeliver: (row: WebhookDeliveryDto) => void;
  onClose: () => void;
}) {
  const rows = deliveries.rows ?? [];
  const [open, setOpen] = useState<string | null>(null);
  const { paginatedItems, currentPage, totalPages, pageSize, setPage, setPageSize } = usePagination({
    items: rows,
    initialPageSize: 8,
    itemLabel: "deliveries",
    resetDeps: [deliveries.webhook.id],
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        closeButton={false}
        overlayClassName={DIALOG_OVERLAY}
        className="flex max-h-[92vh] w-[min(880px,94vw)] max-w-none flex-col gap-5 rounded-[28px] border border-[#E8EAED] bg-surface p-7 tabular-nums shadow-[0_20px_50px_rgba(16,24,40,0.18)] dark:border-border"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <DialogTitle className={cn("text-lg font-semibold leading-[1.3]", INK)}>
              Deliveries
            </DialogTitle>
            <DialogDescription className={cn("mt-1 truncate font-mono text-xs", MUTED)}>
              {deliveries.webhook.url}
            </DialogDescription>
          </div>
          <DialogClose
            aria-label="Close"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#F8F9FA] text-[#5F6672] transition-colors hover:bg-[#F1F3F5] hover:text-[#0B0D12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:bg-muted dark:text-muted-foreground dark:hover:text-foreground"
          >
            <MaterialSymbol name={ms.close} size={18} />
          </DialogClose>
        </div>

        {deliveries.rows === null ? (
          <p className={cn("py-6 text-center text-[13px]", MUTED)}>Loading…</p>
        ) : rows.length === 0 ? (
          <p className={cn("py-6 text-center text-[13px]", MUTED)}>Nothing delivered yet.</p>
        ) : (
          <div className="flex min-h-0 flex-col gap-4">
            <div className="min-h-0 overflow-y-auto rounded-xl border border-[#E8EAED] dark:border-border">
              <table className="w-full table-fixed text-xs">
                <colgroup>
                  <col className="w-[100px]" />
                  <col className="w-[135px]" />
                  <col className="w-[95px]" />
                  <col className="w-[80px]" />
                  <col />
                  <col className="w-[80px]" />
                  <col className="w-[40px]" />
                  <col className="w-[36px]" />
                </colgroup>
                <thead>
                  <tr className="h-[38px] border-b border-[#E8EAED] bg-[#F8F9FA] text-left text-[11px] font-semibold uppercase tracking-[0.03em] text-[#5F6672] dark:border-border dark:bg-surface-sunken dark:text-muted-foreground">
                    <th className="pl-3.5 font-semibold">Status</th>
                    <th className="font-semibold">Event</th>
                    <th className="font-semibold">Response</th>
                    <th className="font-semibold">Attempts</th>
                    <th className="font-semibold">Error</th>
                    <th className="font-semibold">When</th>
                    <th>
                      <span className="sr-only">Redeliver</span>
                    </th>
                    <th className="pr-3.5">
                      <span className="sr-only">Details</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedItems.map((row) => {
                    const expanded = open === row.id;
                    const toggle = () => setOpen(expanded ? null : row.id);
                    return (
                      <Fragment key={row.id}>
                        <tr
                          onClick={toggle}
                          className="h-11 cursor-pointer border-b border-[#E8EAED] transition-colors last:border-b-0 hover:bg-[#F8F9FA] dark:border-border dark:hover:bg-muted/40"
                        >
                          <td className="pl-3.5">
                            <DeliveryStatusPill status={row.status} />
                          </td>
                          <td>
                            <EventChip event={row.event} className="px-2 py-0.5" />
                          </td>
                          <td className={cn("font-mono", row.responseCode ? SOFT : MUTED)}>
                            {row.responseCode ? `HTTP ${row.responseCode}` : "—"}
                          </td>
                          <td className={SOFT}>{row.attempts}</td>
                          <td className="pr-2">
                            {row.error ? (
                              <p title={row.error} className={cn("truncate", SOFT)}>
                                {row.error}
                              </p>
                            ) : (
                              <span className={MUTED}>—</span>
                            )}
                          </td>
                          <td className={MUTED}>{now ? ago(row.createdAt, now) : ""}</td>
                          <td className="text-right">
                            <button
                              type="button"
                              aria-label={`Redeliver ${row.id}`}
                              title="Redeliver"
                              disabled={redelivering !== null}
                              onClick={(e) => {
                                e.stopPropagation();
                                onRedeliver(row);
                              }}
                              className="inline-flex size-[28px] items-center justify-center rounded-full text-[#5F6672] transition-colors hover:bg-[#F1F3F5] hover:text-[#0B0D12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-60 dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground"
                            >
                              <MaterialSymbol
                                name={redelivering === row.id ? ms.sync : ms.replay_fill1}
                                size={18}
                                className={redelivering === row.id ? "animate-spin motion-reduce:animate-none" : undefined}
                              />
                            </button>
                          </td>
                          <td className="pr-3.5 text-right">
                            <button
                              type="button"
                              aria-expanded={expanded}
                              aria-label={`${expanded ? "Hide" : "Show"} delivery ${row.id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggle();
                              }}
                              className="inline-flex rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                            >
                              <MaterialSymbol
                                name={expanded ? ms.expand_more : ms.chevron_right}
                                size={18}
                                className={expanded ? INK : MUTED}
                              />
                            </button>
                          </td>
                        </tr>
                        {expanded && (
                          <tr className="border-b border-[#E8EAED] bg-[#F8F9FA] last:border-b-0 dark:border-border dark:bg-surface-sunken">
                            <td colSpan={8} className="px-4 py-3">
                              <dl className="grid grid-cols-4 gap-4 text-xs">
                                {/* Matches the X-Eagles-Delivery header on the request. */}
                                <Detail label="Delivery ID" mono>
                                  {row.id}
                                </Detail>
                                <Detail label="Attempts">
                                  {row.attempts} of {MAX_ATTEMPTS}
                                </Detail>
                                <Detail label="Next attempt">
                                  {row.status === "PENDING" && row.nextAttemptAt
                                    ? clock(row.nextAttemptAt)
                                    : "None"}
                                </Detail>
                                <Detail label="Created">
                                  {now ? stamp(row.createdAt, now) : ""}
                                </Detail>
                              </dl>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <PillPagination
              label="Delivery pages"
              noun="Deliveries"
              page={currentPage}
              pages={totalPages}
              from={(currentPage - 1) * pageSize + 1}
              to={Math.min(rows.length, currentPage * pageSize)}
              total={rows.length}
              pageSize={pageSize}
              onPage={setPage}
              onPageSize={setPageSize}
              sizes={[]}
              className="min-h-0 px-0 py-0 text-xs"
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
