"use client";

import { Suspense, lazy, useRef, useState } from "react";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { ICON_BUTTON, RISE, stagger } from "@/shared/components/settings/settings-parts";
import { ADMIN_PRIMARY, LIST_CARD, StatTile } from "@/features/admin/components/admin-parts";
import { timesheetAdminApi } from "@/features/timesheets/api/timesheet-admin-api";
import {
  CLIENT_PAGE_SIZE,
  type AdminClientDto,
  type AdminClientPageDto,
} from "@/features/timesheets/types/timesheet-admin.types";
import { AdminSearch, BillablePill } from "@/features/timesheets/components/admin/timesheet-admin-parts";

// Admin → Timesheets → Clients (Stitch 30c, 39 §5.2). Keyset pages of 25
// (locked rule 1); the pager walks the cursors it has seen.

const ClientDialog = lazy(() => import("./client-dialog").then((m) => ({ default: m.ClientDialog })));

type Status = "active" | "archived";

function projectsCell(c: AdminClientDto) {
  if (c.projectCount === 0)
    return <span className="text-[#5F6672] dark:text-muted-foreground">Not used by any project</span>;
  const more = c.projectCount - c.projects.length;
  return (
    <>
      <span className="block tabular-nums text-[#2E3440] dark:text-foreground-soft">
        {c.projectCount} {c.projectCount === 1 ? "project" : "projects"}
      </span>
      <span className="block truncate text-xs text-[#5F6672] dark:text-muted-foreground">
        {c.projects.map((p) => p.name).join(", ")}
        {more > 0 ? ` and ${more} more` : ""}
      </span>
    </>
  );
}

export function ClientsAdmin({ initial }: { initial: AdminClientPageDto }) {
  const [page, setPage] = useState(initial);
  const [status, setStatus] = useState<Status>("active");
  const [query, setQuery] = useState("");
  const [pageNo, setPageNo] = useState(1);
  // cursors[n] opens page n + 1; page 1 has none.
  const cursors = useRef<(string | undefined)[]>([undefined]);
  const [editing, setEditing] = useState<AdminClientDto | null | undefined>(undefined);
  const typing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  async function load(nextStatus: Status, q: string, n: number) {
    // Walk forward from the nearest cursor seen; pages are small and bounded.
    let at = Math.min(n, cursors.current.length) - 1;
    let result = await timesheetAdminApi.clients({ status: nextStatus, q, cursor: cursors.current[at] });
    while (at + 1 < n && result.nextCursor) {
      cursors.current[at + 1] = result.nextCursor;
      at += 1;
      result = await timesheetAdminApi.clients({ status: nextStatus, q, cursor: result.nextCursor });
    }
    if (result.nextCursor) cursors.current[at + 1] = result.nextCursor;
    setPage(result);
    setPageNo(at + 1);
  }

  function restart(nextStatus: Status, q: string) {
    cursors.current = [undefined];
    void load(nextStatus, q, 1).catch((e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Couldn't load clients."),
    );
  }

  async function reload() {
    cursors.current = cursors.current.slice(0, pageNo);
    await load(status, query.trim(), pageNo);
  }

  async function setArchived(c: AdminClientDto, archived: boolean) {
    try {
      await timesheetAdminApi.updateClient(c.id, { archived });
      await reload();
      toast.success(`${c.name} ${archived ? "archived" : "restored"}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save it.");
    }
  }

  const { summary, total, items } = page;
  const from = total === 0 ? 0 : (pageNo - 1) * CLIENT_PAGE_SIZE + 1;
  const tiles = [
    {
      icon: ms.business_fill1,
      tint: "bg-[#EAF3FD] text-[#2F7EDA] dark:bg-accent-tint dark:text-primary-ink",
      label: "Active",
      value: summary.active,
    },
    {
      icon: ms.inventory_2_fill1,
      tint: "bg-[#F1F3F5] text-[#5F6672] dark:bg-muted dark:text-muted-foreground",
      label: "Archived",
      value: summary.archived,
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        {tiles.map((t, i) => (
          <StatTile key={t.label} {...t} className={RISE} style={stagger(i, 60)} />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <AdminSearch
            value={query}
            onChange={(e) => {
              const q = e.target.value;
              setQuery(q);
              clearTimeout(typing.current);
              typing.current = setTimeout(() => restart(status, q.trim()), 250);
            }}
            placeholder="Search clients…"
            aria-label="Search clients"
          />
          <div
            role="radiogroup"
            aria-label="Client status"
            className="inline-flex gap-0.5 rounded-full border border-[#E8EAED] bg-[#F1F3F5] p-[3px] dark:border-border dark:bg-surface-sunken"
          >
            {(["active", "archived"] as const).map((s) => {
              const on = s === status;
              return (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    setStatus(s);
                    restart(s, query.trim());
                  }}
                  className={cn(
                    "h-7 rounded-full px-3 text-xs tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                    on
                      ? "bg-surface font-semibold text-[#1C6EC9] shadow-[0_1px_2px_rgba(11,13,18,0.06)] dark:text-primary-ink"
                      : "font-medium text-[#5F6672] hover:text-[#2E3440] dark:text-muted-foreground dark:hover:text-foreground",
                  )}
                >
                  {s === "active" ? `Active (${summary.active})` : `Archived (${summary.archived})`}
                </button>
              );
            })}
          </div>
        </div>
        <button type="button" className={cn(ADMIN_PRIMARY, "h-9 px-[18px]")} onClick={() => setEditing(null)}>
          + New client
        </button>
      </div>

      <div className={LIST_CARD}>
        <table className="w-full table-fixed border-collapse text-left">
          <thead>
            <tr className="h-10 border-b border-[#E8EAED] bg-[#F8F9FA] text-xs font-semibold uppercase tracking-[0.04em] text-[#5F6672] dark:border-border dark:bg-surface-sunken dark:text-muted-foreground">
              <th scope="col" className="px-4 font-semibold">Client</th>
              <th scope="col" className="w-[140px] px-4 font-semibold">Currency</th>
              <th scope="col" className="w-[200px] px-4 font-semibold">Billable by default</th>
              <th scope="col" className="px-4 font-semibold">Projects</th>
              <th scope="col" className="w-12 px-4">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="text-[13px] text-[#0B0D12] dark:text-foreground">
            {items.length === 0 ? (
              <tr>
                <td colSpan={5} className="h-24 px-4 text-center text-[#5F6672] dark:text-muted-foreground">
                  {query
                    ? `No client matches “${query}”.`
                    : status === "active"
                      ? "No clients yet. Time needs no client until you add one."
                      : "No archived clients."}
                </td>
              </tr>
            ) : (
              items.map((c) => (
                <tr key={c.id} className="h-14 border-b border-[#E8EAED] last:border-b-0 dark:border-border">
                  <td className="truncate px-4 font-medium">{c.name}</td>
                  <td className="px-4 tabular-nums text-[#2E3440] dark:text-foreground-soft">{c.currency}</td>
                  <td className="px-4">
                    <BillablePill value={c.defaultBillable} />
                  </td>
                  <td className="px-4">{projectsCell(c)}</td>
                  <td className="px-4 text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger aria-label={`Actions for ${c.name}`} className={cn(ICON_BUTTON, "size-7")}>
                        <MaterialSymbol name={ms.more_horiz} size={18} />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditing(c)}>Edit</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => void setArchived(c, !c.archived)}>
                          {c.archived ? "Restore" : "Archive"}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <p className="flex items-center gap-1.5 border-y border-[#E8EAED] px-4 py-2.5 text-xs text-[#5F6672] dark:border-border dark:text-muted-foreground">
          <MaterialSymbol name={ms.info} size={15} />
          Currency is stored for invoicing later. EAGLES shows no rates or amounts.
        </p>
        <PillPagination
          label="Client pages"
          noun="Clients"
          page={pageNo}
          pages={Math.max(1, Math.ceil(total / CLIENT_PAGE_SIZE))}
          from={from}
          to={from === 0 ? 0 : from + items.length - 1}
          total={total}
          pageSize={CLIENT_PAGE_SIZE}
          onPage={(n) =>
            void load(status, query.trim(), n).catch((e: unknown) =>
              toast.error(e instanceof Error ? e.message : "Couldn't load clients."),
            )
          }
          onPageSize={() => undefined}
          // One fixed size: a picker with a single choice does nothing (T-23).
          sizes={[]}
          caret="glyph"
          className="min-h-12 text-xs"
        />
      </div>

      <Suspense fallback={null}>
        {editing !== undefined && (
          <ClientDialog
            client={editing}
            onClose={() => setEditing(undefined)}
            onSaved={reload}
            onArchive={(c) => {
              setEditing(undefined);
              void setArchived(c, true);
            }}
          />
        )}
      </Suspense>
    </div>
  );
}
