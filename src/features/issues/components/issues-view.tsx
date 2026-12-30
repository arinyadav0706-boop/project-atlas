"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { Bleed } from "@/shared/components/layout/app-frame";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";
import { LazyCreateIssueDialog } from "./lazy-create-issue-dialog";
import { ColumnHeader, IssueGroup, type GroupState } from "./issue-group";
import { reportBulk } from "@/features/bulk-edit/lib/report-bulk";
import { ChoiceMenu, IssueFilterRow, type FilterOptions } from "./issue-filter-row";
import { SORT_LABEL } from "./issue-list-parts";
import { groupHeading } from "./group-heading";
import { RowEditingProvider, type RowEditing } from "./issue-row-cells";
import {
  applyRowEdit,
  mergeSaved,
  rowEditIsNoop,
  rowEditProblem,
  rowEditRequest,
  type RowEdit,
} from "@/features/issues/lib/row-edit";
import { PROJECT_ISSUE_SORTS } from "@/features/issues/types/issue-sort.types";
import { IssueBulkBar } from "./issue-bulk-bar";
import { zonedToday } from "@/shared/lib/org-day";
import { useOrgTimeZone } from "@/shared/hooks/use-org-today";
import {
  issueListSearch,
  isNarrowed,
  type IssueListQuery,
} from "@/features/issues/lib/issue-list-url";
import type {
  IssueDetailDto,
  IssueKeyedGroupsDto,
  IssueListItemDto,
  IssueListPageDto,
  IssueStatusCounts,
} from "@/features/issues/types/issue.types";
import { showMoreGroupsLabel } from "@/features/issues/lib/issue-grouping";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";
import type { BulkEditChanges } from "@/features/bulk-edit/validation/bulk-edit.schemas";
import type {
  BulkDeleteResultDto,
  BulkEditResultDto,
} from "@/features/bulk-edit/types/bulk-edit.types";

// The project's Issues page (04_issues BR-10; Stitch 06, 06b, 06c).
//
// The URL is the state. A filter, sort or grouping change is a `replace`
// navigation; the server renders every group's first page and this component
// takes over from there: paging inside a group, collapsing, selecting. Nothing
// here watches the URL, so nothing here can loop on it.

export interface ListGroup {
  /** Null when the list is not grouped by status. */
  statusId: string | null;
  /** The assignee id (null is Unassigned) or priority, when grouped by those (BR-19). */
  key?: string | null;
  total: number;
  items: IssueListItemDto[];
  nextCursor: string | null;
}

export interface IssueListData {
  statuses: WorkflowStatusDto[];
  groups: ListGroup[];
  counts: IssueStatusCounts;
  /** Set when the groups are people or priorities rather than statuses. */
  by?: "assignee" | "priority";
  /** Groups after these that were counted but not read: "Show more groups" reads them (FILT-14). */
  more?: number;
  /** Every group's issues, read or not, when grouped by assignee or priority. */
  total?: number;
}

const SEARCH_DELAY_MS = 300;

const GROUP_CHOICES = [
  { value: "status", short: "Status" },
  { value: "assignee", short: "Assignee" },
  { value: "priority", short: "Priority" },
  { value: "none", short: "None" },
] as const;
const SORT_CHOICES = PROJECT_ISSUE_SORTS.map((value) => ({ value, ...SORT_LABEL[value] }));
const ALL = "all";

const UNASSIGNED = "unassigned";

const keyOf = (group: { statusId: string | null; key?: string | null }) =>
  group.statusId ?? (group.key !== undefined ? `by:${group.key ?? UNASSIGNED}` : ALL);

/** "Due today, by whom" (BR-19): one click from any state of the list. */
function dueTodayByAssignee(query: IssueListQuery): IssueListQuery {
  return { ...query, filter: { due: "TODAY", openOnly: true }, statusId: undefined, group: "assignee" };
}

function isDueTodayByAssignee(query: IssueListQuery): boolean {
  const keys = Object.keys(query.filter);
  return (
    query.group === "assignee" &&
    !query.statusId &&
    query.filter.due === "TODAY" &&
    query.filter.openOnly === true &&
    keys.length === 2
  );
}

function fromData(data: Pick<IssueListData, "groups">, pageSize: number): Record<string, GroupState> {
  return Object.fromEntries(
    data.groups.map((g) => [
      keyOf(g),
      {
        total: g.total,
        items: g.items,
        nextCursor: g.nextCursor,
        pageStart: 0,
        pageSize,
        cursors: g.nextCursor ? [null, g.nextCursor] : [null],
        loading: false,
      },
    ]),
  );
}

export function IssuesView({
  projectId,
  query,
  data,
  pageSize,
  members,
  labels,
  labelSearch,
  components,
  epics,
  epicSearchProjectId,
  sprints,
  teamName = null,
  canWrite,
  allowedMoves = null,
}: {
  projectId: string;
  query: IssueListQuery;
  data: IssueListData;
  pageSize: number;
  members: FilterOptions["members"];
  labels: FilterOptions["labels"];
  labelSearch?: FilterOptions["labelSearch"];
  components: FilterOptions["components"];
  epics: FilterOptions["epics"];
  epicSearchProjectId?: FilterOptions["epicSearchProjectId"];
  sprints: FilterOptions["sprints"];
  teamName?: FilterOptions["teamName"];
  canWrite: boolean;
  /** From a status to the statuses it may move to; null when any move is allowed. */
  allowedMoves?: Record<string, string[]> | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [navigating, startNavigation] = useTransition();

  // New server data (a navigation, or a refresh after a write) replaces the
  // groups wholesale. Adjusted during render, not in an effect, so the stale
  // rows are never painted for a frame.
  const [seen, setSeen] = useState(data);
  const [groups, setGroups] = useState(() => fromData(data, pageSize));
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  // Batches "Show more groups" read after the server's (FILT-14), and where
  // the next one starts: the server's order, so appending keeps it.
  const [extra, setExtra] = useState<{ groups: ListGroup[]; offset: number; more: number } | null>(null);
  const [loadingGroups, setLoadingGroups] = useState(false);
  if (seen !== data) {
    setSeen(data);
    setGroups(fromData(data, pageSize));
    setSelected(new Set());
    setExtra(null);
    setLoadingGroups(false);
  }
  // Responses for a list that has since been replaced are dropped.
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1;
  }, [data]);

  const [search, setSearch] = useState(query.filter.search ?? "");
  const [seenSearch, setSeenSearch] = useState(query.filter.search);
  if (seenSearch !== query.filter.search) {
    // Back/forward or Clear changed the search under the box.
    setSeenSearch(query.filter.search);
    setSearch(query.filter.search ?? "");
  }

  const navigate = useCallback(
    (next: IssueListQuery) => {
      startNavigation(() => {
        router.replace(`${pathname}${issueListSearch(next)}`, { scroll: false });
      });
    },
    [pathname, router],
  );

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    },
    [],
  );
  const onSearch = (text: string) => {
    setSearch(text);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      const value = text.trim();
      const filter = { ...query.filter };
      if (value) filter.search = value;
      else delete filter.search;
      navigate({ ...query, filter });
    }, SEARCH_DELAY_MS);
  };

  // Overdue on the organization's clock (ADR-0095), as the server computes it.
  const timeZone = useOrgTimeZone();
  // Collapsed groups: Done-category ones start closed (BR-10) unless the page
  // was narrowed to exactly that status.
  const [openState, setOpenState] = useState<Record<string, boolean>>({});
  const statusById = useMemo(
    () => new Map(data.statuses.map((s) => [s.id, s])),
    [data.statuses],
  );
  const isCollapsed = (key: string) => {
    if (key in openState) return !openState[key];
    const status = statusById.get(key);
    return status?.category === "DONE" && query.statusId !== key;
  };

  const loadPage = useCallback(
    async (key: string, page: number, size: number, mode: "replace" | "append") => {
      const group = groups[key];
      if (!group) return;
      const cursor = page === 0 ? null : group.cursors[page];
      if (page > 0 && !cursor) return;
      const mine = generation.current;
      setGroups((all) => ({ ...all, [key]: { ...all[key]!, loading: true } }));

      const q = new URLSearchParams(issueListSearch(query).slice(1));
      q.delete("group");
      q.delete("cols");
      const by = data.by;
      if (by && key.startsWith("by:")) {
        // An assignee or priority group pages through the list narrowed to it.
        const value = key.slice(3);
        if (by === "priority") q.set("priority", value);
        else if (value === UNASSIGNED) {
          q.delete("assigneeId");
          q.set("unassigned", "true");
        } else q.set("assigneeId", value);
      } else if (key !== ALL) q.set("statusId", key);
      q.set("take", String(size));
      if (cursor) q.set("cursor", cursor);
      try {
        const res = await apiRequest<IssueListPageDto>(
          `/api/projects/${projectId}/issues?${q}`,
        );
        if (generation.current !== mine) return;
        setGroups((all) => {
          const prev = all[key]!;
          const cursors =
            page === 0 && size !== prev.pageSize ? [null] : [...prev.cursors];
          cursors[page + 1] = res.nextCursor;
          if (!res.nextCursor) cursors.length = page + 1;
          // A person's or priority's total came with the page and paging
          // doesn't change it; the status totals honour `status`/`openOnly`
          // like the rows do, so "of N" never offers pages that don't exist.
          const total = by
            ? prev.total
            : key === ALL
              ? Object.values(res.statusCounts).reduce((a, b) => a + b, 0)
              : (res.statusCounts[key] ?? 0);
          return {
            ...all,
            [key]: {
              total,
              items: mode === "append" ? [...prev.items, ...res.items] : res.items,
              nextCursor: res.nextCursor,
              pageStart: mode === "append" ? prev.pageStart : page,
              pageSize: size,
              cursors,
              loading: false,
            },
          };
        });
      } catch (error) {
        if (generation.current !== mine) return;
        setGroups((all) => ({ ...all, [key]: { ...all[key]!, loading: false } }));
        toast.error(error instanceof Error ? error.message : "Could not load issues.");
      }
    },
    [groups, projectId, query, data.by],
  );

  // The next batch of assignee or priority groups (FILT-14), read with the
  // page's own query so it answers the same question as the groups above.
  const loadMoreGroups = async () => {
    if (!data.by) return;
    const mine = generation.current;
    const offset = extra ? extra.offset : data.groups.length;
    setLoadingGroups(true);
    const q = new URLSearchParams(issueListSearch(query).slice(1));
    q.delete("cols");
    q.set("groupOffset", String(offset));
    q.set("take", String(pageSize));
    try {
      const res = await apiRequest<IssueKeyedGroupsDto>(`/api/projects/${projectId}/issues/groups?${q}`);
      if (generation.current !== mine) return;
      // A group that moved up since the first read (its load changed) is
      // already on screen; it isn't drawn twice.
      const onScreen = new Set([...data.groups, ...(extra?.groups ?? [])].map(keyOf));
      const fresh: ListGroup[] = res.groups
        .map((g) => ({ statusId: null, key: g.key, total: g.total, items: g.items, nextCursor: g.nextCursor }))
        .filter((g) => !onScreen.has(keyOf(g)));
      setGroups((all) => ({ ...all, ...fromData({ groups: fresh }, pageSize) }));
      setExtra((prev) => ({
        groups: [...(prev?.groups ?? []), ...fresh],
        offset: offset + res.groups.length,
        more: res.more,
      }));
    } catch (error) {
      if (generation.current !== mine) return;
      toast.error(error instanceof Error ? error.message : "Could not load more groups.");
    } finally {
      if (generation.current === mine) setLoadingGroups(false);
    }
  };

  const onSelect = useCallback((id: string, on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  // Inline edit (BR-21): the row changes at once, the write follows, and a
  // refusal puts the row back and says why. One write per row at a time, so a
  // second edit never races the first's version. The row stays where it is
  // until the list is next loaded, so it doesn't jump from under the pointer.
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const replaceItem = useCallback(
    (id: string, next: (item: IssueListItemDto) => IssueListItemDto) =>
      setGroups((all) =>
        Object.fromEntries(
          Object.entries(all).map(([k, g]) => [
            k,
            g.items.some((i) => i.id === id)
              ? { ...g, items: g.items.map((i) => (i.id === id ? next(i) : i)) }
              : g,
          ]),
        ),
      ),
    [],
  );
  const onEdit = useCallback(
    async (item: IssueListItemDto, edit: RowEdit) => {
      if (pending.has(item.id) || rowEditIsNoop(item, edit)) return;
      const problem = rowEditProblem(item, edit);
      if (problem) {
        toast.error(problem);
        return;
      }
      // BR-8: warn, never refuse, exactly as the issue page does.
      if (edit.field === "status" && edit.to.category === "DONE" && (item.blockedBy ?? 0) > 0) {
        const ok = window.confirm(`${item.key} is still blocked by ${item.blockedBy} open ${item.blockedBy === 1 ? "issue" : "issues"}.\n\nMark it done anyway?`);
        if (!ok) return;
      }
      const mine = generation.current;
      replaceItem(item.id, () => applyRowEdit(item, edit, members, zonedToday(timeZone)));
      setPending((prev) => new Set(prev).add(item.id));
      const request = rowEditRequest(item, edit);
      try {
        const saved = await apiRequest<Partial<IssueListItemDto> & { version: number }>(request.path, {
          method: request.method,
          body: request.body,
        });
        if (generation.current === mine) replaceItem(item.id, (current) => mergeSaved(current, saved, zonedToday(timeZone)));
      } catch (error) {
        if (generation.current === mine) replaceItem(item.id, () => item);
        toast.error(error instanceof Error ? error.message : "Couldn't save that change.");
      } finally {
        setPending((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
      }
    },
    [members, pending, replaceItem, timeZone],
  );
  const editing: RowEditing = {
    canEdit: canWrite,
    statuses: data.statuses,
    allowedMoves,
    members,
    pending,
    onEdit: (item, edit) => void onEdit(item, edit),
    showStart: query.showStart === true,
    showResolved: query.showResolved === true,
    timeZone,
  };

  const [bulkBusy, setBulkBusy] = useState(false);
  const refresh = () => startNavigation(() => router.refresh());

  async function applyBulk(changes: BulkEditChanges) {
    setBulkBusy(true);
    try {
      const result = await apiRequest<BulkEditResultDto>("/api/issues/bulk", {
        method: "POST",
        body: { issueIds: [...selected], changes },
      });
      reportBulk(result.updated, "updated", result.skipped, result.results);
      refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not change the issues.",
      );
    } finally {
      setBulkBusy(false);
    }
  }

  async function deleteBulk() {
    setBulkBusy(true);
    try {
      const result = await apiRequest<BulkDeleteResultDto>("/api/issues/bulk/delete", {
        method: "POST",
        body: { issueIds: [...selected] },
      });
      reportBulk(result.deleted, "deleted", 0, result.results);
      refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not delete the issues.",
      );
    } finally {
      setBulkBusy(false);
    }
  }

  // Create issue inside a group (BR-11): created in the default status, then
  // moved through the workflow so the move is audited like any other.
  const [createIn, setCreateIn] = useState<string | null>(null);
  async function onCreated(issue: IssueDetailDto) {
    const target = createIn && createIn !== ALL ? statusById.get(createIn) : undefined;
    if (target && issue.workflowStatus?.id !== target.id) {
      try {
        await apiRequest(`/api/issues/${issue.id}/transition`, {
          method: "POST",
          body: { statusId: target.id, expectedVersion: issue.version },
        });
      } catch {
        toast.warning(
          `${issue.key} is in ${issue.workflowStatus?.name ?? "the first status"}: the workflow doesn't allow a move straight to ${target.name}.`,
        );
      }
    }
    refresh();
  }

  const options: FilterOptions = {
    statuses: data.statuses,
    members,
    labels,
    labelSearch,
    components,
    epics,
    epicSearchProjectId,
    sprints,
    teamName,
  };
  const narrowed = isNarrowed(query);
  const memberById = new Map(members.map((m) => [m.userId, m]));
  const allGroups = extra ? [...data.groups, ...extra.groups] : data.groups;
  const moreGroups = extra ? extra.more : (data.more ?? 0);
  const shown = allGroups
    .map((g) => ({
      group: g,
      status: g.statusId ? (statusById.get(g.statusId) ?? null) : null,
      heading: data.by ? groupHeading(data.by, g, memberById) : undefined,
    }))
    // Empty statuses are worth showing on an unfiltered list (somewhere to
    // create into); under a filter they are noise.
    .filter(({ group }) => group.total > 0 || (!narrowed && group.statusId !== null));
  // Grouped by person or priority, the count covers groups not yet read too.
  const total = data.total ?? data.groups.reduce((sum, g) => sum + g.total, 0);
  const thisYear = new Date().getFullYear();
  const selectable = canWrite;

  return (
    <Bleed fill={false} className="pb-10">
      <IssueFilterRow
        query={query}
        options={options}
        search={search}
        onSearch={onSearch}
        onChange={navigate}
        onClear={() => {
          setSearch("");
          navigate({ ...query, filter: {}, statusId: undefined });
        }}
        trailing={
          <>
            {!isDueTodayByAssignee(query) && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  navigate(dueTodayByAssignee(query));
                }}
                className="flex h-8 items-center gap-1 rounded-full px-2 font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <MaterialSymbol name={ms.event} size={16} />
                Due today by assignee
              </button>
            )}
            <ChoiceMenu
              label="Group"
              value={query.group}
              choices={GROUP_CHOICES}
              onChange={(group) => navigate({ ...query, group })}
            />
            <ChoiceMenu
              label="Sort"
              value={query.sort}
              choices={SORT_CHOICES}
              onChange={(sort) => navigate({ ...query, sort })}
            />
          </>
        }
      />

      <div className="px-4 md:px-8" aria-busy={navigating}>
        <div
          className={cn(
            "overflow-hidden rounded-[14px] border border-border bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04)]",
            total === 0 && "flex h-[520px] flex-col",
            navigating && "opacity-60 transition-opacity",
          )}
        >
          <div className="flex h-12 items-center justify-between border-b border-border bg-surface px-4">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">Issues</h2>
              <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-xs font-medium text-muted-foreground">
                {total.toLocaleString("en-US")}
              </span>
            </div>
            {total > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="List options"
                    className="flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    <MaterialSymbol name={ms.more_horiz_opsz24} size={18} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {query.group !== "none" && (
                    <>
                      <DropdownMenuItem
                        onSelect={() =>
                          setOpenState(
                            Object.fromEntries(allGroups.map((g) => [keyOf(g), true])),
                          )
                        }
                      >
                        Expand all groups
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() =>
                          setOpenState(
                            Object.fromEntries(allGroups.map((g) => [keyOf(g), false])),
                          )
                        }
                      >
                        Collapse all groups
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                    </>
                  )}
                  <DropdownMenuCheckboxItem
                    checked={query.showStart === true}
                    onCheckedChange={(on) => navigate({ ...query, showStart: on || undefined })}
                  >
                    Show start date
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={query.showResolved === true}
                    onCheckedChange={(on) => navigate({ ...query, showResolved: on || undefined })}
                  >
                    Show resolved date
                  </DropdownMenuCheckboxItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>

          {total === 0 ? (
            narrowed ? (
              <EmptyBlock
                title="No issues match these filters"
                description="Try removing a filter or searching for a different key."
                action={
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      navigate({ ...query, filter: {}, statusId: undefined });
                    }}
                    className="mt-4 flex items-center gap-1.5 rounded-full border border-outline-variant px-4 py-2 text-sm font-medium text-foreground-soft shadow-sm transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus active:scale-[0.98]"
                  >
                    <span className="text-muted-foreground">
                      <MaterialSymbol name={ms.filter_alt_off_opsz24} size={16} />
                    </span>
                    Clear filters
                  </button>
                }
              />
            ) : (
              <EmptyBlock
                title="No issues yet"
                description={
                  canWrite
                    ? "Create the first issue to start tracking work in this project."
                    : "There's nothing here yet. A project member can add the first issue."
                }
                action={
                  canWrite && (
                    <button
                      type="button"
                      onClick={() => setCreateIn(ALL)}
                      className="mt-4 flex h-9 items-center gap-1.5 rounded-full bg-eagle px-4 text-sm font-semibold text-white transition-colors hover:bg-eagle-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
                    >
                      <MaterialSymbol name={ms.add_opsz24} size={18} />
                      Create issue
                    </button>
                  )
                }
              />
            )
          ) : (
            // Narrow screens scroll the table inside its card rather than
            // squeezing the key and title columns to nothing.
            <RowEditingProvider value={editing}>
            <div className="overflow-x-auto">
              <div className="min-w-[880px]">
                <ColumnHeader
                  selectable={selectable}
                  showStart={query.showStart === true}
                  showResolved={query.showResolved === true}
                />
                {shown.map(({ group, status, heading }, index) => {
                  const key = keyOf(group);
                  const state = groups[key];
                  if (!state) return null;
                  return (
                    <IssueGroup
                      key={key}
                      status={status}
                      heading={heading}
                      state={state}
                      last={index === shown.length - 1 && !moreGroups}
                      collapsed={status || heading ? isCollapsed(key) : false}
                      onToggle={() =>
                        setOpenState((o) => ({ ...o, [key]: isCollapsed(key) }))
                      }
                      selectable={selectable}
                      selected={selected}
                      onSelect={onSelect}
                      // A new issue lands in the first status, unassigned and
                      // Medium; offering it under a person would mislead.
                      canCreate={canWrite && !data.by}
                      onCreate={() => setCreateIn(key)}
                      onShowMore={() =>
                        void loadPage(
                          key,
                          state.pageStart +
                            Math.ceil(state.items.length / state.pageSize),
                          state.pageSize,
                          "append",
                        )
                      }
                      onPage={(page) =>
                        void loadPage(key, page, state.pageSize, "replace")
                      }
                      onPageSize={(size) => void loadPage(key, 0, size, "replace")}
                      onViewAll={
                        status && query.statusId !== status.id
                          ? () => navigate({ ...query, statusId: status.id })
                          : undefined
                      }
                      thisYear={thisYear}
                    />
                  );
                })}
                {moreGroups > 0 && (
                  <div className="flex items-center gap-3 border-t border-border bg-surface-sunken px-4 py-2.5 text-xs text-muted-foreground">
                    <span>
                      {moreGroups} more {moreGroups === 1 ? "group isn't" : "groups aren't"} shown.
                    </span>
                    <button
                      type="button"
                      disabled={loadingGroups}
                      onClick={() => void loadMoreGroups()}
                      className="font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60"
                    >
                      {loadingGroups ? "Loading…" : showMoreGroupsLabel(moreGroups)}
                    </button>
                  </div>
                )}
              </div>
            </div>
            </RowEditingProvider>
          )}
        </div>

        {selected.size > 0 && (
          <IssueBulkBar
            count={selected.size}
            options={options}
            busy={bulkBusy}
            onApply={applyBulk}
            onDelete={deleteBulk}
            onClear={() => setSelected(new Set())}
          />
        )}
      </div>

      {canWrite && (
        <LazyCreateIssueDialog
          projectId={projectId}
          lockProject
          statusName={createIn && createIn !== ALL ? statusById.get(createIn)?.name : undefined}
          trigger={null}
          open={createIn !== null}
          onOpenChange={(open) => !open && setCreateIn(null)}
          onCreated={onCreated}
        />
      )}
    </Bleed>
  );
}

/** Stitch 06c's block: a 96px tile, a title, a line, one button. */
function EmptyBlock({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-surface p-8 text-center">
      <div
        aria-hidden
        className="flex size-24 items-center justify-center rounded-3xl bg-accent-tint shadow-sm"
      >
        <svg
          className="size-10 text-eagle"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.75}
          viewBox="0 0 24 24"
        >
          <circle cx="11" cy="11" r="8" />
          <line x1="21" x2="16.65" y1="21" y2="16.65" />
          <line x1="8" x2="14" y1="11" y2="11" />
        </svg>
      </div>
      <h3 className="mt-4 text-lg font-semibold tracking-tight text-foreground">
        {title}
      </h3>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>
      {action}
    </div>
  );
}
