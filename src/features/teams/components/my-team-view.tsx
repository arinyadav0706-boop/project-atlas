"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { PillMenu } from "@/shared/components/ui/pill-menu";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import { SegmentedControl } from "@/shared/components/ui/segmented-control";
import { usePagination } from "@/shared/hooks/use-pagination";
import { cn } from "@/shared/lib/utils";
import type { MyTeamReportDto } from "@/features/teams/types/team.types";

const ALL = "ALL";
const MAX_CHIPS = 6;
const CARD = "rounded-[14px] border border-border bg-surface shadow-[0_1px_2px_rgba(11,13,18,0.03)]";

/** The page's header (Stitch 20): teal network tile, title, one line. */
export function MyTeamHeader() {
  return (
    <div className="flex items-center gap-3.5">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-[#E6F5F4] text-[#1A9C95] dark:bg-[color-mix(in_srgb,#1A9C95_18%,transparent)]">
        <MaterialSymbol name={ms.account_tree} size={22} />
      </span>
      <div>
        <h1 className="mb-0.5 text-[24px] font-semibold leading-tight tracking-[-0.01em] text-foreground">
          My team
        </h1>
        <p className="text-[14px] leading-snug text-muted-foreground">
          People who report to you, across every team you manage.
        </p>
      </div>
    </div>
  );
}

/** 20c, and the undrawn "no members" case in the same card. */
export function MyTeamNotice({ title, body }: { title: string; body: string }) {
  return (
    <div className={cn(CARD, "mt-5 flex h-[360px] flex-col items-center justify-center p-6 text-center")}>
      <span className="mb-4 flex size-14 items-center justify-center rounded-[14px] bg-[#E6F5F4] text-[#1A9C95] dark:bg-[color-mix(in_srgb,#1A9C95_18%,transparent)]">
        <MaterialSymbol name={ms.account_tree} size={28} />
      </span>
      <h2 className="mb-1.5 text-[16px] font-semibold text-foreground">{title}</h2>
      <p className="max-w-[380px] text-[14px] text-muted-foreground">{body}</p>
    </div>
  );
}

// The reports themselves (Stitch 20): one table, NAME · EMAIL · TEAM. Read
// only — team structure is edited in Admin → Teams (20_teams BR-2), and load
// lives on Workload, so nothing here is computed beyond the list.
export function MyTeamView({ reports }: { reports: MyTeamReportDto[] }) {
  const [query, setQuery] = useState("");
  const [team, setTeam] = useState<string>(ALL);

  const teamOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of reports) counts.set(r.teamName, (counts.get(r.teamName) ?? 0) + 1);
    return [
      { value: ALL, label: `All teams (${reports.length})` },
      ...[...counts]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([name, n]) => ({ value: name, label: `${name} (${n})` })),
    ];
  }, [reports]);
  const teamCount = teamOptions.length - 1;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reports.filter(
      (r) =>
        (team === ALL || r.teamName === team) &&
        (!q || r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q)),
    );
  }, [reports, team, query]);

  const pager = usePagination({
    items: filtered,
    initialPageSize: 25,
    itemLabel: "reports",
    resetDeps: [query, team],
  });

  return (
    <>
      <div className="mt-5 flex flex-wrap items-center gap-3">
      <label className="relative flex w-full items-center sm:w-[360px]">
        <MaterialSymbol
          name={ms.search}
          size={18}
          className="pointer-events-none absolute left-3.5 text-muted-foreground"
        />
        <span className="sr-only">Search reports</span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search reports by name or email…"
          className={cn(
            "h-10 w-full rounded-full border border-border bg-surface pl-10 text-[13px] text-foreground outline-none placeholder:text-muted-foreground",
            // 20b: the typed-in search, a 1.5px blue edge and a 3px halo.
            "focus:border-[1.5px] focus:border-[#276ECA] focus:shadow-[0_0_0_3px_#EAF2FC] dark:focus:shadow-[0_0_0_3px_rgba(39,110,202,0.25)]",
            query ? "pr-9" : "pr-4",
          )}
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setQuery("")}
            className="absolute right-3 flex size-5 items-center justify-center rounded-full text-[16px] leading-none text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            ×
          </button>
        )}
      </label>
      {/* The brief's chips, only when the reports span two or more teams;
          Stitch 20's sample has one team, so it draws none. Past six, the
          18 team pill instead, or fifteen teams run off the page (UI-66a). */}
      {teamCount > MAX_CHIPS && (
        <PillMenu label="Team" value={team} options={teamOptions} onChange={setTeam} />
      )}
      {teamCount > 1 && teamCount <= MAX_CHIPS && (
        <SegmentedControl label="Team" look="pill" value={team} options={teamOptions} onChange={setTeam} />
      )}
      </div>

      <div className={cn(CARD, "mt-5 overflow-hidden")}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] table-fixed border-collapse">
            <thead>
              <tr className="h-10 border-b border-border bg-surface-sunken text-left text-[12px] font-semibold uppercase tracking-[0.03em] text-muted-foreground">
                <th scope="col" className="w-[36%] px-5">Name</th>
                <th scope="col" className="w-[38%] px-5">Email</th>
                <th scope="col" className="w-[26%] px-5">Team</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-5 py-14 text-center text-[14px] text-muted-foreground">
                    No team members match &ldquo;{query}&rdquo;.
                  </td>
                </tr>
              ) : (
                pager.paginatedItems.map((r) => (
                  <tr key={r.userId} className="h-[60px] border-b border-border">
                    <td className="px-5">
                      <span className="flex min-w-0 items-center gap-3">
                        <UserAvatar name={r.name} src={r.avatarUrl} className="size-9 text-[13px]" />
                        {/* H-18: a person opens their open work, as a manager asks of a report. */}
                        <Link
                          href={`/issues?assigneeId=${encodeURIComponent(r.userId)}&openOnly=true&sort=DUE_DATE_ASC`}
                          title={`${r.name}'s open work`}
                          className="truncate rounded-sm text-[14px] font-semibold text-foreground hover:text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                        >
                          {r.name}
                        </Link>
                      </span>
                    </td>
                    <td className="truncate px-5 text-[14px] text-foreground-soft">
                      <a
                        href={`mailto:${r.email}`}
                        className="rounded-sm hover:text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                      >
                        {r.email}
                      </a>
                    </td>
                    <td className="px-5">
                      <span className="inline-flex max-w-full items-center truncate rounded-full bg-muted px-2.5 py-1 text-[12px] font-medium text-foreground-soft">
                        {r.teamName}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <PillPagination
          label="Report pages"
          noun="Reports"
          page={pager.currentPage}
          pages={pager.totalPages}
          from={filtered.length === 0 ? 0 : pager.startIndex + 1}
          to={pager.endIndex}
          total={filtered.length}
          pageSize={pager.pageSize}
          onPage={pager.setPage}
          onPageSize={pager.setPageSize}
          sizes={[25, 50, 100]}
          caret="glyph"
          className="px-5"
        />
      </div>
    </>
  );
}
