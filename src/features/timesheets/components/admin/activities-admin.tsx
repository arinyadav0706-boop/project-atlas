"use client";

import Link from "next/link";
import { Suspense, lazy, useMemo, useState } from "react";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { ICON_BUTTON, RISE, stagger } from "@/shared/components/settings/settings-parts";
import { ADMIN_PRIMARY, LIST_CARD, StatTile } from "@/features/admin/components/admin-parts";
import { timesheetAdminApi } from "@/features/timesheets/api/timesheet-admin-api";
import { minutesLabel } from "@/features/timesheets/lib/format";
import type {
  AdminActivitiesDto,
  AdminActivityDto,
} from "@/features/timesheets/types/timesheet-admin.types";
import {
  AdminSearch,
  BillablePill,
  GREY_CHIP,
  MiniSwitch,
  SECONDARY_PILL,
} from "@/features/timesheets/components/admin/timesheet-admin-parts";

// Admin → Timesheets → Activities (Stitch 30, 39_timesheet_admin.md §5.1).
// The list is bounded by the 500 cap (39 BR-3), so it loads whole, grouped by
// category, and search filters in place. Panels and dialogs load on first use
// (PERF-16).

const ActivityPanel = lazy(() =>
  import("./activity-panel").then((m) => ({ default: m.ActivityPanel })),
);
const ArchiveActivityDialog = lazy(() =>
  import("./archive-activity-dialog").then((m) => ({ default: m.ArchiveActivityDialog })),
);
const CategoriesDialog = lazy(() =>
  import("./categories-dialog").then((m) => ({ default: m.CategoriesDialog })),
);

const COLUMNS = ["Activity", "Billable", "Requires", "Visible to", "Last 30 days"];

function requires(a: AdminActivityDto): string[] {
  return [a.notesRequired && "Notes", a.requiresProject && "Project", a.requiresClient && "Client"].filter(
    (x): x is string => typeof x === "string",
  );
}

export function ActivitiesAdmin({ initial }: { initial: AdminActivitiesDto }) {
  const [data, setData] = useState(initial);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  // undefined = closed; null = a new activity.
  const [editing, setEditing] = useState<AdminActivityDto | null | undefined>(undefined);
  const [archiving, setArchiving] = useState<AdminActivityDto | null>(null);
  const [managing, setManaging] = useState(false);

  async function reload() {
    setData(await timesheetAdminApi.activities());
  }

  async function restore(a: AdminActivityDto) {
    try {
      await timesheetAdminApi.updateActivity(a.id, { archived: false });
      await reload();
      toast.success(`${a.name} restored`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't restore it.");
    }
  }

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.categories
      .filter((c) => showArchived || !c.archived)
      .map((c) => ({
        ...c,
        rows: c.activities.filter(
          (a) => (showArchived || !a.archived) && (!q || a.name.toLowerCase().includes(q)),
        ),
      }))
      .filter((c) => c.rows.length > 0 || (!q && !c.archived));
  }, [data, query, showArchived]);

  const { summary } = data;
  const shown = groups.reduce((n, g) => n + g.rows.length, 0);
  const tiles = [
    {
      icon: ms.list_fill1,
      tint: "bg-[#EAF3FD] text-[#2F7EDA] dark:bg-accent-tint dark:text-primary-ink",
      label: "Activities",
      value: summary.active,
      note: `in ${summary.categories} ${summary.categories === 1 ? "category" : "categories"}`,
    },
    {
      icon: ms.business_center_fill1,
      tint: "bg-[#FFF4E6] text-[#F76707] dark:bg-cat-orange-tint dark:text-cat-orange-ink",
      label: "Client required",
      value: summary.clientRequired,
    },
    {
      icon: ms.inventory_2_fill1,
      tint: "bg-[#F1F3F5] text-[#5F6672] dark:bg-muted dark:text-muted-foreground",
      label: "Archived",
      value: summary.archived,
      note: summary.archivedNames.length > 0 ? summary.archivedNames.join(", ") : undefined,
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-3">
        {tiles.map((t, i) => (
          <StatTile key={t.label} {...t} className={RISE} style={stagger(i, 60)} />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <AdminSearch
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search activities…"
            aria-label="Search activities"
          />
          <MiniSwitch checked={showArchived} onCheckedChange={setShowArchived} label="Show archived" />
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" className={SECONDARY_PILL} onClick={() => setManaging(true)}>
            Manage categories
          </button>
          <button type="button" className={cn(ADMIN_PRIMARY, "h-9 px-[18px]")} onClick={() => setEditing(null)}>
            + New activity
          </button>
        </div>
      </div>

      <div className={LIST_CARD}>
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="h-10 border-b border-[#E8EAED] bg-[#F8F9FA] text-xs font-semibold uppercase tracking-[0.04em] text-[#5F6672] dark:border-border dark:bg-surface-sunken dark:text-muted-foreground">
              {COLUMNS.map((c, i) => (
                <th key={c} scope="col" className={cn("px-4 font-semibold", i === 4 && "text-right")}>
                  {c}
                </th>
              ))}
              <th scope="col" className="w-12 px-4">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="text-[13px] text-[#0B0D12] dark:text-foreground">
            {groups.length === 0 ? (
              <tr>
                <td colSpan={6} className="h-24 px-4 text-center text-[#5F6672] dark:text-muted-foreground">
                  {query ? `No activity matches “${query}”.` : "No activities yet."}
                </td>
              </tr>
            ) : (
              groups.map((g) => {
                const shut = collapsed.has(g.id);
                return (
                  <CategoryRows
                    key={g.id}
                    name={g.archived ? `${g.name} (archived)` : g.name}
                    count={g.rows.length}
                    shut={shut}
                    onToggle={() =>
                      setCollapsed((prev) => {
                        const next = new Set(prev);
                        if (next.has(g.id)) next.delete(g.id);
                        else next.add(g.id);
                        return next;
                      })
                    }
                  >
                    {!shut &&
                      g.rows.map((a) => (
                        <tr
                          key={a.id}
                          className="h-12 border-b border-[#E8EAED] last:border-b-0 dark:border-border"
                        >
                          <td className="px-4 font-medium">
                            {/* The name opens the editor, as Edit in the menu does (T-22). */}
                            <button
                              type="button"
                              onClick={() => setEditing(a)}
                              className={cn(
                                "rounded text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                                a.archived && "text-[#5F6672] dark:text-muted-foreground",
                              )}
                            >
                              {a.name}
                            </button>
                            {a.archived && <span className={cn(GREY_CHIP, "ml-2")}>Archived</span>}
                          </td>
                          <td className="px-4">
                            <BillablePill value={a.billable} />
                          </td>
                          <td className="px-4">
                            {requires(a).length === 0 ? (
                              <span className="text-[#5F6672] dark:text-muted-foreground">—</span>
                            ) : (
                              <span className="flex flex-wrap gap-1.5">
                                {requires(a).map((r) => (
                                  <span key={r} className={GREY_CHIP}>
                                    {r}
                                  </span>
                                ))}
                              </span>
                            )}
                          </td>
                          <td className="max-w-[240px] px-4 text-[#5F6672] dark:text-muted-foreground">
                            {a.visibleToAllTeams ? (
                              "All teams"
                            ) : (
                              // Stitch 30: a team-limited activity names its teams as chips.
                              <span className="flex flex-wrap gap-1.5">
                                {a.teams.map((t) => (
                                  <span key={t.id} className={cn(GREY_CHIP, "items-center gap-1")}>
                                    <MaterialSymbol name={ms.groups} size={14} className="text-[#5F6672] dark:text-muted-foreground" />
                                    {t.name}
                                  </span>
                                ))}
                              </span>
                            )}
                          </td>
                          <td className="px-4 text-right tabular-nums text-[#2E3440] dark:text-foreground-soft">
                            {a.usageMinutes30d > 0 ? (
                              // The hours open Reports for the same 30 days and activity (T-22).
                              <Link
                                href={`/timesheets/reports?${new URLSearchParams({
                                  scope: "everyone",
                                  from: data.usageWindow.from,
                                  to: data.usageWindow.to,
                                  groupBy: "person",
                                  activityId: a.id,
                                }).toString()}`}
                                title={`Who logged ${a.name} in the last 30 days`}
                                className="rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                              >
                                {minutesLabel(a.usageMinutes30d)}
                              </Link>
                            ) : (
                              minutesLabel(a.usageMinutes30d)
                            )}
                          </td>
                          <td className="px-4 text-right">
                            <DropdownMenu>
                              <DropdownMenuTrigger
                                aria-label={`Actions for ${a.name}`}
                                className={cn(ICON_BUTTON, "size-7")}
                              >
                                <MaterialSymbol name={ms.more_horiz} size={18} />
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onSelect={() => setEditing(a)}>Edit</DropdownMenuItem>
                                {a.archived ? (
                                  <DropdownMenuItem onSelect={() => void restore(a)}>Restore</DropdownMenuItem>
                                ) : (
                                  <DropdownMenuItem onSelect={() => setArchiving(a)}>Archive</DropdownMenuItem>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </td>
                        </tr>
                      ))}
                  </CategoryRows>
                );
              })
            )}
          </tbody>
        </table>
        <p className="flex h-11 items-center border-t border-[#E8EAED] px-4 text-xs tabular-nums text-[#5F6672] dark:border-border dark:text-muted-foreground">
          Showing {shown} {shown === 1 ? "activity" : "activities"} in {groups.length}{" "}
          {groups.length === 1 ? "category" : "categories"}
        </p>
      </div>

      <Suspense fallback={null}>
        {editing !== undefined && (
          <ActivityPanel
            activity={editing}
            categories={data.categories}
            teams={data.teams}
            onClose={() => setEditing(undefined)}
            onSaved={reload}
            onArchive={(a) => {
              setEditing(undefined);
              setArchiving(a);
            }}
          />
        )}
        {archiving && (
          <ArchiveActivityDialog
            activity={archiving}
            onClose={() => setArchiving(null)}
            onArchived={reload}
          />
        )}
        {managing && (
          <CategoriesDialog categories={data.categories} onClose={() => setManaging(false)} onChanged={reload} />
        )}
      </Suspense>
    </div>
  );
}

// A category's header row carries its name and count only (Stitch 30's locked
// rule); the chevron folds the group.
function CategoryRows({
  name,
  count,
  shut,
  onToggle,
  children,
}: {
  name: string;
  count: number;
  shut: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <>
      <tr className="h-9 border-b border-[#E8EAED] bg-[#FBFBFC] dark:border-border dark:bg-surface-sunken">
        <td colSpan={6} className="px-4">
          <button
            type="button"
            aria-expanded={!shut}
            onClick={onToggle}
            className="flex items-center gap-1.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <MaterialSymbol
              name={ms.expand_more}
              size={16}
              className={cn(
                "text-[#5F6672] transition-transform duration-150 motion-reduce:transition-none dark:text-muted-foreground",
                shut && "-rotate-90",
              )}
            />
            <span className="font-semibold text-[#0B0D12] dark:text-foreground">{name}</span>
            <span className="text-xs font-medium tabular-nums text-[#5F6672] dark:text-muted-foreground">{count}</span>
          </button>
        </td>
      </tr>
      {children}
    </>
  );
}
