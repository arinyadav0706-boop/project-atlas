"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import {
  AdminSwitch,
  BODY_ROW,
  GreyChip,
  HEAD_ROW,
  LIST_CARD,
} from "@/features/admin/components/admin-parts";
import type { FeatureFlagDto } from "@/features/admin/types/admin.types";

// Admin → Feature flags (Stitch 25c, ADR-0081, 13_admin BR-5/BR-6). Only the
// registry's flags exist; the switch shows the effective state, and Reset
// deletes the override.

export function FeatureFlagsView({ initialFlags }: { initialFlags: FeatureFlagDto[] }) {
  const router = useRouter();
  const [flags, setFlags] = useState(initialFlags);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return flags;
    return flags.filter(
      (f) =>
        f.key.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.owner.toLowerCase().includes(q),
    );
  }, [flags, query]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages);
  const shown = filtered.slice((current - 1) * pageSize, current * pageSize);
  const overridden = flags.filter((f) => f.isOverridden).length;

  async function mutate(key: string, body: { enabled?: boolean; reset?: boolean }) {
    setPending(key);
    try {
      const updated = await apiRequest<FeatureFlagDto>(
        `/api/admin/feature-flags/${encodeURIComponent(key)}`,
        { method: "PATCH", body },
      );
      setFlags((prev) => prev.map((f) => (f.key === key ? updated : f)));
      router.refresh();
      toast.success(body.reset ? `Reset ${key} to its default` : `Turned ${updated.enabled ? "on" : "off"} ${key}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't update the flag.");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="relative flex w-[280px] items-center">
          <MaterialSymbol
            name={ms.search}
            size={18}
            className="pointer-events-none absolute left-3 text-[#5F6672] dark:text-muted-foreground"
          />
          <input
            type="search"
            aria-label="Search flags"
            placeholder="Search flags…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            className="h-9 w-full rounded-full border border-[#E8EAED] bg-surface pl-9 pr-3.5 text-[13px] text-[#0B0D12] outline-none placeholder:text-[#5F6672] focus-visible:border-[#2F7EDA] focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border dark:text-foreground dark:placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
          />
        </span>
        <span className="whitespace-nowrap rounded-full bg-[#F1F3F5] px-3 py-1 text-xs font-medium text-[#5F6672] dark:bg-muted dark:text-muted-foreground">
          {overridden} overridden of {flags.length}
        </span>
      </div>

      <div className={LIST_CARD}>
        <table className="w-full table-fixed border-collapse">
          <colgroup>
            <col />
            <col className="w-[18%]" />
            <col className="w-[26%]" />
            <col className="w-[72px]" />
          </colgroup>
          <thead>
            <tr className={HEAD_ROW}>
              <th scope="col" className="px-4 font-semibold">Flag</th>
              <th scope="col" className="px-4 font-semibold">Owner</th>
              <th scope="col" className="px-4 font-semibold">State</th>
              <th scope="col" className="px-4">
                <span className="sr-only">On or off</span>
              </th>
            </tr>
          </thead>
          <tbody className="text-[13px] text-[#0B0D12] dark:text-foreground">
            {shown.length === 0 ? (
              <tr>
                <td colSpan={4} className="h-28 px-4 text-center text-[#5F6672] dark:text-muted-foreground">
                  No flags match “{query}”.
                </td>
              </tr>
            ) : (
              shown.map((flag) => (
                <tr key={flag.key} className={cn(BODY_ROW, "h-20")}>
                  <td className="px-4">
                    <div className="truncate font-mono text-sm font-semibold leading-[1.3] text-[#0B0D12] dark:text-foreground">
                      {flag.key}
                    </div>
                    <div className="mt-1 text-xs leading-[1.4] text-[#5F6672] dark:text-muted-foreground">
                      {flag.description}
                    </div>
                  </td>
                  <td className="px-4">
                    <GreyChip>{flag.owner}</GreyChip>
                  </td>
                  <td className="px-4">
                    {flag.isOverridden ? (
                      <span className="inline-flex items-center gap-2">
                        {/* #276ECA on #EAF2FC is 4.46:1 → #266DC9. */}
                        <span className="rounded-full bg-[#EAF2FC] px-2.5 py-0.5 text-xs font-semibold text-[#266DC9] motion-safe:animate-in motion-safe:zoom-in-90 motion-safe:duration-150 dark:bg-accent-tint dark:text-primary-ink">
                          Overridden
                        </span>
                        <button
                          type="button"
                          disabled={pending === flag.key}
                          onClick={() => mutate(flag.key, { reset: true })}
                          aria-label={`Reset ${flag.key} to its default`}
                          className="rounded px-1.5 py-0.5 text-xs font-medium text-[#5F6672] hover:text-[#0B0D12] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60 dark:text-muted-foreground dark:hover:text-foreground"
                        >
                          Reset
                        </button>
                      </span>
                    ) : (
                      <span className="text-[13px] text-[#5F6672] dark:text-muted-foreground">
                        Default ({flag.defaultEnabled ? "on" : "off"})
                      </span>
                    )}
                  </td>
                  <td className="px-4 text-right">
                    <AdminSwitch
                      label={`Toggle ${flag.key}`}
                      checked={flag.enabled}
                      disabled={pending === flag.key}
                      onCheckedChange={(enabled) => mutate(flag.key, { enabled })}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <PillPagination
          label="Feature flag pages"
          noun="Flags"
          page={current}
          pages={pages}
          from={filtered.length === 0 ? 0 : (current - 1) * pageSize + 1}
          to={Math.min(filtered.length, current * pageSize)}
          total={filtered.length}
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

      <p className="flex items-center gap-2 text-xs text-[#5F6672] dark:text-muted-foreground">
        <MaterialSymbol name={ms.info} size={16} />
        A flag applies to the whole organization. Reset returns it to its default.
      </p>
    </div>
  );
}
