"use client";

import { useEffect, useState } from "react";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import { timesheetAdminApi } from "@/features/timesheets/api/timesheet-admin-api";
import type { ClientOptionDto } from "@/features/timesheets/types/timesheet-admin.types";

// Stitch 30k's client list, also Project settings' Client (30j). Active
// clients only, at most 20 per answer (39 BR-16); past a handful the list
// grows a search so a long client book still fits.

export interface ClientChoice {
  id: string;
  name: string;
  defaultBillable?: boolean;
}

const SEARCH_FROM = 8;

export function ClientPicker({
  id,
  value,
  onChange,
  allowNone = false,
  disabled = false,
  invalid = false,
  describedBy,
  className,
}: {
  id?: string;
  value: ClientChoice | null;
  onChange: (next: ClientChoice | null) => void;
  /** A project may have no client; a client-required row may not. */
  allowNone?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [options, setOptions] = useState<ClientOptionDto[] | null>(null);
  const [searchable, setSearchable] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handle = setTimeout(() => {
      timesheetAdminApi
        .clientOptions(q.trim())
        .then((list) => {
          setOptions(list);
          if (list.length >= SEARCH_FROM) setSearchable(true);
        })
        .catch((e: Error) => toast.error(e.message));
    }, q ? 200 : 0);
    return () => clearTimeout(handle);
  }, [open, q]);

  const item = (on: boolean) =>
    cn(
      "flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[13px] focus-visible:outline-none",
      on
        ? "bg-[#EAF2FD] font-semibold text-[#276ECA] dark:bg-accent-tint dark:text-primary-ink"
        : "font-medium text-[#0B0D12] hover:bg-[#F8F9FA] focus-visible:bg-[#F8F9FA] dark:text-foreground dark:hover:bg-muted dark:focus-visible:bg-muted",
    );

  function choose(next: ClientChoice | null) {
    onChange(next);
    setOpen(false);
    setQ("");
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={cn(
          "flex h-10 w-full items-center justify-between rounded-full border bg-surface px-3.5 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/30 disabled:cursor-not-allowed disabled:opacity-60",
          open ? "border-[1.5px] border-[#276ECA] dark:border-brand" : "border-[#E8EAED] dark:border-border",
          invalid && !open && "border-[#E8706E]",
          className,
        )}
      >
        <span
          className={cn(
            "truncate",
            value ? "font-medium text-[#0B0D12] dark:text-foreground" : "text-[#5F6672] dark:text-muted-foreground",
          )}
        >
          {value?.name ?? (allowNone ? "No client" : "Choose a client")}
        </span>
        <MaterialSymbol
          name={open ? ms.expand_less : ms.expand_more}
          size={18}
          className="text-[#5F6672] dark:text-muted-foreground"
        />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] rounded-xl border border-[#E8EAED] p-1.5 shadow-[0_8px_24px_rgba(15,23,42,0.12)] dark:border-border"
      >
        {searchable && (
          <input
            type="search"
            aria-label="Search clients"
            placeholder="Search clients…"
            value={q}
            autoFocus
            onChange={(e) => setQ(e.target.value)}
            className="mb-1.5 h-8 w-full rounded-lg border border-[#E8EAED] bg-surface px-2.5 text-[13px] outline-none placeholder:text-[#5F6672] focus-visible:border-[#2F7EDA] dark:border-border dark:placeholder:text-muted-foreground"
          />
        )}
        <div role="listbox" aria-label="Clients" className="flex max-h-64 flex-col gap-0.5 overflow-y-auto">
          {allowNone && (
            <button type="button" role="option" aria-selected={value === null} className={item(value === null)} onClick={() => choose(null)}>
              No client
              {value === null && <MaterialSymbol name={ms.check} size={16} />}
            </button>
          )}
          {options === null ? (
            <p className="px-3 py-2 text-[13px] text-[#5F6672] dark:text-muted-foreground">Loading…</p>
          ) : options.length === 0 ? (
            <p className="px-3 py-2 text-[13px] text-[#5F6672] dark:text-muted-foreground">
              {q ? `No client matches “${q}”.` : "No clients yet. An admin adds them in Admin → Timesheets."}
            </p>
          ) : (
            options.map((c) => {
              const on = value?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="option"
                  aria-selected={on}
                  className={item(on)}
                  onClick={() => choose({ id: c.id, name: c.name, defaultBillable: c.defaultBillable })}
                >
                  <span className="truncate">{c.name}</span>
                  {on && <MaterialSymbol name={ms.check} size={16} />}
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
