"use client";

import { useMemo, useState } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import { usePagination } from "@/shared/hooks/use-pagination";
import { cn } from "@/shared/lib/utils";
import {
  DEV_CARD,
  HEAD_ROW,
  INK,
  MUTED,
  PRIMARY_PILL,
  RISE,
  SOFT,
  ScopeChip,
  TABLE_FRAME,
} from "@/features/public-api/components/developer-parts";
import { ago, fullDate, isExpired } from "@/features/public-api/lib/developer-display";
import type { ApiTokenDto } from "@/features/public-api/types/public-api.types";

/** The filter field once a list is long enough to need one (more than 3). */
export function FilterField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <span className="relative flex items-center">
      <MaterialSymbol
        name={ms.search}
        size={16}
        className="pointer-events-none absolute left-3 text-[#5F6672] dark:text-muted-foreground"
      />
      <input
        type="search"
        aria-label={label}
        placeholder={`${label}…`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-[34px] w-[190px] rounded-full border border-[#E8EAED] bg-[#F8F9FA] pl-[34px] pr-3.5 text-[13px] text-[#0B0D12] outline-none placeholder:text-[#5F6672] focus-visible:border-[#2F7EDA] focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border dark:bg-surface-sunken dark:text-foreground dark:placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
      />
    </span>
  );
}

/** Stitch 26's API tokens card (26g's empty state when there are none). */
export function TokensCard({
  tokens,
  busy,
  now,
  onNew,
  onRevoke,
  style,
}: {
  tokens: ApiTokenDto[];
  busy: boolean;
  /** One clock for the page; null until the browser has it. */
  now: Date | null;
  onNew: () => void;
  onRevoke: (token: ApiTokenDto) => void;
  style?: React.CSSProperties;
}) {
  const [search, setSearch] = useState("");
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tokens;
    return tokens.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.hint.toLowerCase().includes(q) ||
        t.scopes.some((s) => s.toLowerCase().includes(q)),
    );
  }, [tokens, search]);

  const { paginatedItems, currentPage, totalPages, pageSize, setPage, setPageSize } = usePagination({
    items: filtered,
    initialPageSize: 5,
    itemLabel: "tokens",
    resetDeps: [search],
  });

  return (
    <section aria-labelledby="tokens-title" style={style} className={cn(DEV_CARD, "gap-4", RISE)}>
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 id="tokens-title" className={cn("text-[15px] font-semibold", INK)}>
            API tokens
          </h2>
          <p className={cn("mt-0.5 text-[13px]", MUTED)}>
            Tokens act as you, and never more than you.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {tokens.length > 3 && (
            <FilterField label="Filter tokens" value={search} onChange={setSearch} />
          )}
          <button type="button" onClick={onNew} className={PRIMARY_PILL}>
            + New token
          </button>
        </div>
      </div>

      {tokens.length === 0 ? (
        <div className="flex h-[180px] flex-col items-center justify-center gap-2.5 rounded-xl border border-[#E8EAED] text-center dark:border-border">
          <span className="flex size-14 items-center justify-center rounded-[14px] bg-[#EAF3FD] text-[#2F7EDA] dark:bg-cat-blue-tint dark:text-cat-blue-ink">
            <MaterialSymbol name={ms.key} size={26} />
          </span>
          <div>
            <p className={cn("text-sm font-semibold", INK)}>No tokens yet.</p>
            <p className={cn("mt-0.5 text-[13px]", MUTED)}>
              Create one to call the API from a script.
            </p>
          </div>
        </div>
      ) : (
        <div className={TABLE_FRAME}>
          <table className="w-full table-fixed text-[13px]">
            <colgroup>
              <col className="w-[29%]" />
              <col className="w-[32%]" />
              <col className="w-[13%]" />
              <col className="w-[14.5%]" />
              <col className="w-[11.5%]" />
            </colgroup>
            <thead>
              <tr className={HEAD_ROW}>
                <th className="pl-4 text-left font-semibold">Name</th>
                <th className="text-left font-semibold">Scopes</th>
                <th className="text-left font-semibold">Last used</th>
                <th className="text-left font-semibold">Expires</th>
                <th className="pr-4">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className={cn("py-6 text-center", MUTED)}>
                    No matching tokens found.
                  </td>
                </tr>
              ) : (
                paginatedItems.map((token) => {
                  const revoked = token.revokedAt !== null;
                  const expired = !revoked && isExpired(token, now);
                  return (
                    <tr
                      key={token.id}
                      className={cn(
                        "h-14 border-b border-[#E8EAED] last:border-b-0 dark:border-border",
                        (revoked || expired) && "opacity-[0.55]",
                      )}
                    >
                      <td className="py-2 pl-4 pr-3">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className={cn("truncate font-medium", INK)}>{token.name}</span>
                          <span className={cn("shrink-0 font-mono text-[11px]", MUTED)}>
                            …{token.hint}
                          </span>
                        </span>
                      </td>
                      <td className="py-2 pr-3">
                        <span className="flex flex-wrap items-center gap-1.5">
                          {token.scopes.map((scope) => (
                            <ScopeChip key={scope} scope={scope} />
                          ))}
                        </span>
                      </td>
                      <td className={cn("pr-3", SOFT)}>
                        {token.lastUsedAt ? (now ? ago(token.lastUsedAt, now) : "") : "Never"}
                      </td>
                      <td className={cn("pr-3", revoked || expired ? MUTED : SOFT)}>
                        {revoked ? "—" : token.expiresAt ? fullDate(token.expiresAt) : "Never"}
                      </td>
                      <td className="pr-4 text-right">
                        {revoked ? (
                          <span className="inline-block rounded-full bg-[#F1F3F5] px-2.5 py-[3px] text-[11px] font-semibold text-[#5F6672] dark:bg-muted dark:text-muted-foreground">
                            Revoked
                          </span>
                        ) : expired ? (
                          // It can't authenticate any more; revoking would change nothing.
                          <span className="inline-block rounded-full bg-[#F1F3F5] px-2.5 py-[3px] text-[11px] font-semibold text-[#5F6672] dark:bg-muted dark:text-muted-foreground">
                            Expired
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Revoke ${token.name}`}
                            onClick={() => onRevoke(token)}
                            // #E64980 on white is 3.73:1 → #D1336F.
                            className="rounded-full px-2.5 py-1 text-xs font-semibold text-[#D1336F] transition-colors hover:bg-[#FFF0F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-60 dark:text-danger-text dark:hover:bg-danger-tint"
                          >
                            Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          {filtered.length > 5 && (
            <PillPagination
              label="Token pages"
              noun="Tokens"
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
