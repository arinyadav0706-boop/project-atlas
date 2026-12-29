"use client";

import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { stableTinted } from "@/shared/lib/stable-colour";
import { useOpenedOnce } from "@/shared/hooks/use-opened-once";
import { preloadWhenIdle } from "@/shared/lib/preload";
import { cn } from "@/shared/lib/utils";
import { CountPill, RISE, stagger } from "@/shared/components/settings/settings-parts";
import {
  ADMIN_PRIMARY,
  BODY_ROW,
  HEAD_ROW,
  LIST_CARD,
  SearchPill,
} from "@/features/admin/components/admin-parts";
import { teamInitials, treeRows, type TreeRow } from "@/features/teams/lib/team-tree";
import type { PanelTarget } from "./team-panel";
import type { TeamListItemDto } from "@/features/teams/types/team.types";
import { usePreloadPersonPicker } from "@/features/people/components/lazy-person-picker";

const MUTED = "text-[#5F6672] dark:text-muted-foreground";

// The team panel and the delete confirmation open only on a click, so they
// load apart from the page (PERF-21, UX-31): when it is idle, and stay
// mounted from their first opening so they close with their animation.
const loadPanel = () => import("./team-panel");
const loadDelete = () => import("./delete-team-dialog");
const TeamPanel = lazy(() => loadPanel().then((m) => ({ default: m.TeamPanel })));
const DeleteTeamDialog = lazy(() => loadDelete().then((m) => ({ default: m.DeleteTeamDialog })));

// Stitch 24e: the teams as a tree, + New team and the 24f panel, 24g confirm.
export function TeamsView({
  teams,
  initialTeamId = null,
}: {
  teams: TeamListItemDto[];
  /** `?team=<id>` — an audit row's link opens that team (13_admin BR-2a). */
  initialTeamId?: string | null;
}) {
  const router = useRouter();
  usePreloadPersonPicker();
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [panel, setPanel] = useState<PanelTarget | null>(
    initialTeamId && teams.some((t) => t.id === initialTeamId) ? { mode: "edit", teamId: initialTeamId } : null,
  );
  const [deleting, setDeleting] = useState<TeamListItemDto | null>(null);
  const panelMounted = useOpenedOnce(panel !== null);
  const deleteMounted = useOpenedOnce(deleting !== null);
  useEffect(() => preloadWhenIdle(loadPanel), []);
  useEffect(() => preloadWhenIdle(loadDelete), []);

  // A search shows the matches flat; otherwise the tree.
  const rows: TreeRow<TeamListItemDto>[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return treeRows(teams, collapsed);
    return teams
      .filter((t) => t.name.toLowerCase().includes(q) || t.manager?.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((team) => ({ team, depth: 0, hasChildren: false }));
  }, [teams, collapsed, query]);

  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages);
  const shown = rows.slice((current - 1) * pageSize, current * pageSize);
  const from = rows.length === 0 ? 0 : (current - 1) * pageSize + 1;
  const to = Math.min(rows.length, current * pageSize);

  function toggle(id: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <SearchPill
            aria-label="Search teams"
            placeholder="Search teams…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            inputClassName="h-9"
          />
          <CountPill className="flex h-7 items-center px-3 text-xs">
            {teams.length} {teams.length === 1 ? "team" : "teams"}
          </CountPill>
        </div>
        <button type="button" className={cn(ADMIN_PRIMARY, "h-9")} onClick={() => setPanel({ mode: "create" })}>
          + New team
        </button>
      </div>

      <div className={LIST_CARD}>
        {teams.length === 0 ? (
          <p className={cn("px-5 py-12 text-center text-[13px]", MUTED)}>
            No teams yet. Create one to give people a manager and a place in the organization.
          </p>
        ) : (
          <table className="w-full table-fixed border-collapse">
            <colgroup>
              <col className="w-[36%]" />
              <col className="w-[24%]" />
              <col className="w-[20%]" />
              <col />
              <col className="w-[68px]" />
            </colgroup>
            <thead>
              <tr className={cn(HEAD_ROW, "tracking-[0.03em]")}>
                <th scope="col" className="pl-5 font-semibold">Team</th>
                <th scope="col" className="px-4 font-semibold">Manager</th>
                <th scope="col" className="px-4 font-semibold">Parent team</th>
                <th scope="col" className="px-4 text-right font-semibold">Members</th>
                <th scope="col" className="pr-5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 ? (
                <tr>
                  <td colSpan={5} className={cn("h-28 text-center text-[13px]", MUTED)}>
                    No teams match &ldquo;{query.trim()}&rdquo;.
                  </td>
                </tr>
              ) : (
                shown.map((row, i) => (
                  <TeamRow
                    key={row.team.id}
                    row={row}
                    index={i}
                    open={!collapsed.has(row.team.id)}
                    onToggle={() => toggle(row.team.id)}
                    onEdit={() => setPanel({ mode: "edit", teamId: row.team.id })}
                    onOpenTeam={(teamId) => setPanel({ mode: "edit", teamId })}
                    onDelete={() => setDeleting(row.team)}
                  />
                ))
              )}
            </tbody>
          </table>
        )}
        <PillPagination
          label="Teams pages"
          noun="Teams"
          page={current}
          pages={pages}
          from={from}
          to={to}
          total={rows.length}
          pageSize={pageSize}
          onPage={setPage}
          onPageSize={(s) => {
            setPageSize(s);
            setPage(1);
          }}
          sizes={[10, 25, 50]}
          className="border-t border-[#E8EAED] px-5 text-xs dark:border-border"
        />
      </div>

      <p className={cn("flex items-center gap-2 px-1 text-xs", MUTED)}>
        <MaterialSymbol name={ms.info} size={16} />
        <span>A person belongs to at most one team. Adding them to another team moves them.</span>
      </p>

      {panelMounted && (
        <Suspense fallback={null}>
          <TeamPanel
            target={panel}
            teams={teams}
            onClose={() => setPanel(null)}
            onTarget={setPanel}
            onDelete={(team) => setDeleting(team)}
            onChanged={() => router.refresh()}
          />
        </Suspense>
      )}
      {deleteMounted && (
        <Suspense fallback={null}>
          <DeleteTeamDialog
            team={deleting}
            teams={teams}
            onClose={() => setDeleting(null)}
            onDeleted={() => {
              setDeleting(null);
              setPanel(null);
              router.refresh();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

function TeamRow({
  row,
  index,
  open,
  onToggle,
  onEdit,
  onDelete,
  onOpenTeam,
}: {
  row: TreeRow<TeamListItemDto>;
  index: number;
  open: boolean;
  onToggle: () => void;
  onEdit: () => void;
  /** The parent's name opens the parent (audit S-16). */
  onOpenTeam: (teamId: string) => void;
  onDelete: () => void;
}) {
  const { team, depth, hasChildren } = row;
  return (
    <tr className={cn(BODY_ROW, RISE)} style={stagger(index, 30)}>
      <td className="pl-5">
        <div className="relative flex min-w-0 items-center" style={{ paddingLeft: depth * 28 }}>
          {depth > 0 && (
            // The elbow from the parent's tile down to this row (Stitch 24e).
            <span
              aria-hidden
              className="absolute -top-[18px] h-[34px] w-2.5 rounded-bl border-b-[1.5px] border-l-[1.5px] border-[#D0D5DD] dark:border-border"
              style={{ left: depth * 28 - 14 }}
            />
          )}
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold",
                stableTinted(team.name),
              )}
            >
              {teamInitials(team.name)}
            </span>
            <button
              type="button"
              onClick={onEdit}
              className="truncate rounded text-left text-[13px] font-semibold text-[#0B0D12] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-foreground"
            >
              {team.name}
            </button>
            {hasChildren && (
              <button
                type="button"
                onClick={onToggle}
                aria-expanded={open}
                aria-label={`${open ? "Collapse" : "Expand"} ${team.name}`}
                className="-ml-1 inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[#5F6672] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-muted-foreground dark:hover:bg-muted"
              >
                <MaterialSymbol
                  name={ms.keyboard_arrow_down}
                  size={18}
                  className={cn(
                    "transition-transform duration-150 motion-reduce:transition-none",
                    !open && "-rotate-90",
                  )}
                />
              </button>
            )}
          </div>
        </div>
      </td>
      <td className="px-4">
        {team.manager ? (
          <div className="flex min-w-0 items-center gap-2">
            <UserAvatar
              name={team.manager.name}
              src={team.manager.avatarUrl}
              className="size-6 text-[10px] font-semibold"
            />
            <span className="truncate text-[13px] font-medium text-[#2E3440] dark:text-foreground-soft">
              {team.manager.name}
            </span>
          </div>
        ) : (
          <span className={cn("text-[13px]", MUTED)}>No manager</span>
        )}
      </td>
      <td className={cn("truncate px-4 text-[13px]", MUTED)}>
        {team.parentTeamId && team.parentTeamName ? (
          <button
            type="button"
            onClick={() => onOpenTeam(team.parentTeamId!)}
            title={`Open ${team.parentTeamName}`}
            className="max-w-full truncate rounded text-left hover:text-[#0B0D12] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:hover:text-foreground"
          >
            {team.parentTeamName}
          </button>
        ) : (
          "—"
        )}
      </td>
      <td className="px-4 text-right text-[13px] font-medium tabular-nums text-[#2E3440] dark:text-foreground-soft">
        {/* The count opens the team's panel, where its members are listed (S-16). */}
        <button
          type="button"
          onClick={onEdit}
          aria-label={`${team.memberCount} ${team.memberCount === 1 ? "member" : "members"} of ${team.name}`}
          className="rounded px-1 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {team.memberCount}
        </button>
      </td>
      <td className="pr-5 text-right">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`Actions for ${team.name}`}
              className="inline-flex size-7 items-center justify-center rounded-full text-[#5F6672] transition-colors hover:bg-[#F1F3F5] hover:text-[#0B0D12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground"
            >
              <MaterialSymbol name={ms.more_horiz} size={18} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onEdit}>Edit team</DropdownMenuItem>
            <DropdownMenuItem onSelect={onDelete} className="text-danger-ink focus:text-danger-ink">
              Delete team
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </td>
    </tr>
  );
}
