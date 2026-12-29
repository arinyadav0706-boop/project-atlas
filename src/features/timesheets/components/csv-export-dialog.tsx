"use client";

import { useState } from "react";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";
import { PRIMARY } from "@/features/timesheets/components/timesheet-parts";

// Stitch 31e (report) and 31g (team week): what the file holds, its name,
// and that the export is audited (36 v2 BR-15–BR-20). Loaded on first open
// (PERF-16). The file is fetched, not navigated to, so a refusal — over the
// 100,000-row cap, or out of scope — reads as a sentence here instead of a
// page of JSON.

export interface ExportChoice {
  id: string;
  title: string;
  body: string;
  columns: string[];
  href: string;
  filename: string;
}

export function CsvExportDialog({
  open,
  onOpenChange,
  title,
  summary,
  choices,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  summary: string;
  /** One choice draws no radio cards (31g). */
  choices: ExportChoice[];
}) {
  const [picked, setPicked] = useState(choices[0]!.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choice = choices.find((c) => c.id === picked) ?? choices[0]!;

  async function download() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(choice.href);
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { message?: string } | null;
        setError(payload?.message ?? "Could not export. Try again.");
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = choice.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast.success("CSV downloaded");
      onOpenChange(false);
    } catch {
      setError("Could not export. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeButton={false}
        overlayClassName="bg-[rgba(11,13,18,0.32)]"
        className="top-[120px] flex w-[560px] max-w-[calc(100vw-2rem)] translate-y-0 flex-col gap-4 rounded-[14px] border border-[#E8EAED] bg-popover p-6 shadow-[0_12px_32px_rgba(11,13,18,0.18)] dark:border-border"
      >
        <div className="flex items-center justify-between">
          <DialogTitle className="text-lg font-semibold leading-[1.3] text-[#0B0D12] dark:text-foreground">{title}</DialogTitle>
          <DialogClose
            aria-label="Close"
            className="flex size-7 items-center justify-center rounded-full text-base text-[#5F6672] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-muted-foreground dark:hover:bg-muted"
          >
            ✕
          </DialogClose>
        </div>
        <DialogDescription className="-mt-1.5 text-[13px] leading-[1.4] tabular-nums text-[#5F6672] dark:text-muted-foreground">
          {summary}
        </DialogDescription>

        {choices.length > 1 && (
          <div role="radiogroup" aria-label="What to export" className="flex flex-col gap-2.5">
            {choices.map((c) => {
              const on = c.id === picked;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setPicked(c.id)}
                  className={cn(
                    "flex items-start gap-3 rounded-[10px] px-4 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                    on
                      ? "border-[1.5px] border-[#2F7EDA] bg-[#EAF2FD] dark:border-primary dark:bg-accent-tint"
                      : "border border-[#E8EAED] bg-surface hover:bg-[#F8F9FA] dark:border-border dark:hover:bg-muted",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full bg-surface",
                      on ? "border-2 border-[#2F7EDA] dark:border-primary" : "border-[1.5px] border-[#C4C9D2] dark:border-border-strong",
                    )}
                  >
                    {on && <span className="size-2 rounded-full bg-[#2F7EDA] dark:bg-primary" />}
                  </span>
                  <span className="flex flex-col gap-0.5">
                    <span className="text-sm font-semibold text-[#0B0D12] dark:text-foreground">{c.title}</span>
                    <span className="text-[13px] tabular-nums text-[#5F6672] dark:text-muted-foreground">{c.body}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-[0.04em] text-[#5F6672] dark:text-muted-foreground">Columns</span>
          <ul className="flex flex-wrap gap-1.5" aria-label="Columns">
            {choice.columns.map((col) => (
              <li
                key={col}
                className="rounded-full bg-[#F1F3F5] px-2.5 py-1 text-xs text-[#2E3440] dark:bg-muted dark:text-foreground-soft"
              >
                {col}
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-center gap-2">
          <MaterialSymbol name={ms.description} size={18} className="text-[#5F6672] dark:text-muted-foreground" />
          <span className="break-all font-mono text-xs text-[#2E3440] dark:text-foreground-soft">{choice.filename}</span>
        </div>

        <div className="flex items-center gap-2.5 rounded-[10px] bg-[#F8F9FA] px-3.5 py-3 dark:bg-surface-sunken">
          <MaterialSymbol name={ms.shield} size={18} className="shrink-0 text-[#5F6672] dark:text-muted-foreground" />
          <span className="text-[13px] text-[#2E3440] dark:text-foreground-soft">
            This file contains people&apos;s time. Each export is recorded in the audit log.
          </span>
        </div>

        {error && (
          <p role="alert" className="rounded-[10px] bg-[#FDECEA] px-3.5 py-2.5 text-[13px] text-[#C0392B] dark:bg-danger-tint dark:text-[#F4A3A1]">
            {error}
          </p>
        )}

        <div className="mt-1 flex items-center justify-end gap-3">
          <DialogClose className="rounded-full px-3 py-2 text-sm font-medium text-[#2E3440] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-foreground-soft dark:hover:bg-muted">
            Cancel
          </DialogClose>
          <button type="button" disabled={busy} onClick={() => void download()} className={cn(PRIMARY, "h-10 gap-2 px-[18px] text-sm font-medium")}>
            {busy ? (
              <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white motion-reduce:animate-none" />
            ) : (
              <MaterialSymbol name={ms.download} size={18} />
            )}
            <span>Download CSV</span>
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
