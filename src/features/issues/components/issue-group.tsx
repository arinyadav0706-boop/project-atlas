"use client";

import Link from "next/link";
import { useIssueDrawerLink } from "@/features/issues/components/drawer/use-issue-drawer-link";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { initialsOf, stableColour, stableTint } from "@/shared/lib/stable-colour";
import { PAGE_SIZE_OPTIONS, pageWindow } from "@/shared/lib/pagination";
import { cn } from "@/shared/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import {
  PriorityMark,
  TypeIcon,
  formatDue,
  statusPillClass,
  type IssueListLook,
} from "./issue-list-parts";
import { AssigneeCell, DueCell, PriorityCell, StatusCell, useRowEditing } from "./issue-row-cells";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";
import { resolvedDay } from "@/features/issues/lib/resolved-day";
import { ChecklistProgressChip } from "@/features/checklists/components/checklist-progress-chip";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";

// One status group of the Issues page (Stitch 06): header, rows, the inline
// Create issue row and the paging footer (04_issues BR-10).

export interface GroupState {
  total: number;
  items: IssueListItemDto[];
  nextCursor: string | null;
  /** 0-based page the first shown row belongs to. */
  pageStart: number;
  pageSize: number;
  /** cursors[i] fetches page i; page 0 needs none. Grows as pages are seen. */
  cursors: (string | null)[];
  loading: boolean;
}

const NUMBERS = new Intl.NumberFormat("en-US");

/** Both halves of the 06 row and the column header share these widths. */
const RIGHT = "ml-4 flex shrink-0 items-center gap-4";

/** Stitch 08's fixed columns, shared by its header and its rows. */
const COL = {
  check: "flex w-6 shrink-0 items-center",
  type: "flex w-10 shrink-0 items-center",
  key: "w-20 shrink-0",
  title: "flex min-w-0 flex-1 items-center gap-2 overflow-hidden pr-4",
  status: "w-28 shrink-0",
  priority: "w-24 shrink-0",
  assignee: "flex w-16 shrink-0 items-center",
  due: "w-16 shrink-0 pr-2 text-right",
} as const;

const HEADER =
  "flex h-10 select-none items-center border-b border-border bg-surface-sunken px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground";

export function ColumnHeader({
  selectable,
  look = "issues",
  rows,
  selected,
  onSelect,
  showStart = false,
  showResolved = false,
}: {
  selectable: boolean;
  look?: Exclude<IssueListLook, "board">;
  /** The Issues page's optional Start column (04_issues BR-20). */
  showStart?: boolean;
  /** …and its optional Resolved column (BR-17). */
  showResolved?: boolean;
  /** The backlog's select-all circle (Stitch 08) acts on these rows. */
  rows?: readonly IssueListItemDto[];
  selected?: ReadonlySet<string>;
  onSelect?: (id: string, on: boolean) => void;
}) {
  if (look === "backlog") {
    const allOn = Boolean(rows?.length) && rows!.every((r) => selected?.has(r.id));
    return (
      <div className={HEADER}>
        <div className={COL.check}>
          {selectable && rows && onSelect && (
            <SelectCircle
              on={allOn}
              label={allOn ? "Clear the selection in this list" : "Select every issue in this list"}
              onToggle={() => rows.forEach((r) => onSelect(r.id, !allOn))}
            />
          )}
        </div>
        <div className={cn(COL.type, "whitespace-nowrap")}>Type</div>
        <div className={cn(COL.key, "whitespace-nowrap")}>Key</div>
        <div className={cn(COL.title, "whitespace-nowrap")}>Title</div>
        <div className={cn(COL.status, "whitespace-nowrap")}>Status</div>
        <div className={cn(COL.priority, "whitespace-nowrap")}>Priority</div>
        <div className={cn(COL.assignee, "whitespace-nowrap")}>Assignee</div>
        <div className={cn(COL.due, "whitespace-nowrap")}>Due</div>
      </div>
    );
  }
  return (
    <div className={cn(HEADER, "justify-between")}>
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className={cn("shrink-0 whitespace-nowrap", selectable ? "w-[52px]" : "w-8")}>Type</div>
        <div className="w-14 shrink-0 whitespace-nowrap">Key</div>
        <div className="flex-1 whitespace-nowrap">Title</div>
      </div>
      <div className={RIGHT}>
        <div className="w-[84px] whitespace-nowrap">Status</div>
        <div className="w-20 whitespace-nowrap">Priority</div>
        <div className="w-6 whitespace-nowrap text-center">Assignee</div>
        {showStart && <div className="w-14 whitespace-nowrap text-right">Start</div>}
        <div className="w-14 whitespace-nowrap text-right">Due</div>
        {showResolved && <div className="min-w-[72px] whitespace-nowrap text-right">Resolved</div>}
      </div>
    </div>
  );
}

export function IssueGroup({
  status,
  heading,
  state,
  last,
  collapsed,
  onToggle,
  selectable,
  selected,
  onSelect,
  canCreate,
  onCreate,
  onShowMore,
  onPage,
  onPageSize,
  onViewAll,
  thisYear,
}: {
  /** Null when the list is not grouped by status. */
  status: WorkflowStatusDto | null;
  /** An assignee or priority group's header (04_issues BR-19), when not by status. */
  heading?: { label: string; node: React.ReactNode };
  state: GroupState;
  /** The card's border closes the last group; a second line would double it. */
  last: boolean;
  collapsed: boolean;
  onToggle: () => void;
  selectable: boolean;
  selected: ReadonlySet<string>;
  onSelect: (id: string, on: boolean) => void;
  canCreate: boolean;
  onCreate: () => void;
  onShowMore: () => void;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
  /** Absent when this group is already the whole page. */
  onViewAll?: () => void;
  thisYear: number;
}) {
  const done = status?.category === "DONE";
  const footer = footerShown(state);
  return (
    <section
      aria-label={
        status || heading
          ? `${status?.name ?? heading?.label}, ${state.total} ${state.total === 1 ? "issue" : "issues"}`
          : "Issues"
      }
      className={cn("bg-surface", !last && "border-b border-border")}
    >
      {(status || heading) && (
        <div
          className={cn(
            "flex h-10 items-center justify-between bg-surface-sunken px-4",
            !collapsed && state.items.length > 0 && "border-b border-border",
            !collapsed && state.items.length === 0 && canCreate && "border-b border-border",
          )}
        >
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={!collapsed}
            className="flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <span className="text-muted-foreground">
              <MaterialSymbol
                name={collapsed ? ms.arrow_right_opsz24 : ms.arrow_drop_down_opsz24}
                size={16}
              />
            </span>
            {status ? (
              <span
                className={cn(
                  "rounded-[6px] px-2 py-0.5 text-xs font-medium",
                  statusPillClass(status.color),
                )}
              >
                {status.name}
              </span>
            ) : (
              heading?.node
            )}
            <span className="font-mono text-xs text-muted-foreground">
              {NUMBERS.format(state.total)}
            </span>
          </button>
          {collapsed && done && state.total > 0 && (
            <span className="text-xs text-muted-foreground">
              {NUMBERS.format(state.total)} {state.total === 1 ? "issue" : "issues"} completed
            </span>
          )}
        </div>
      )}

      {!collapsed && (
        <>
          <div
            className={cn(
              state.loading && "opacity-60 transition-opacity",
              // Nothing follows the rows: the group's own border closes them.
              !canCreate && !footer && "[&>div:last-child]:border-b-0",
            )}
            aria-busy={state.loading}
          >
            {state.items.map((item) => (
              <IssueRow
                key={item.id}
                item={item}
                selectable={selectable}
                selected={selected.has(item.id)}
                onSelect={onSelect}
                thisYear={thisYear}
              />
            ))}
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={onCreate}
              className="flex h-9 w-full items-center gap-2 px-4 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-sunken hover:text-eagle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
            >
              <MaterialSymbol name={ms.add_opsz24} size={16} />
              Create issue
            </button>
          )}
          <GroupFooter
            state={state}
            onShowMore={onShowMore}
            onPage={onPage}
            onPageSize={onPageSize}
            onViewAll={onViewAll}
          />
        </>
      )}
    </section>
  );
}

/** Shared with the Backlog cards (06_backlog BR-10). */
export function GroupFooter({
  state,
  onShowMore,
  onPage,
  onPageSize,
  onViewAll,
  sizes = true,
  look = "issues",
}: {
  state: GroupState;
  onShowMore: () => void;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
  onViewAll?: () => void;
  /** The rows-per-page menu; a Backlog sprint card has none (Stitch 08). */
  sizes?: boolean;
  look?: Exclude<IssueListLook, "board">;
}) {
  const { total, items, pageStart, pageSize, cursors, nextCursor, loading } = state;
  if (!footerShown(state)) return null;
  const backlog = look === "backlog";
  const from = pageStart * pageSize + 1;
  const to = pageStart * pageSize + items.length;

  const more = Math.min(pageSize, Math.max(total - to, 0));
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const loadedPages = Math.max(1, Math.ceil(items.length / pageSize));
  const lastShown = pageStart + loadedPages - 1;
  // Keyset paging: only pages whose cursor is known can be jumped to.
  const reachable = Math.min(pageCount, cursors.length);
  const current = pageStart + 1;
  // Stitch 08 writes "·" in the line's own colour; 06 a lighter "•".
  const separator = backlog ? (
    <span aria-hidden>·</span>
  ) : (
    <span aria-hidden className="text-outline-variant">•</span>
  );
  const pageClass = backlog
    ? "rounded text-foreground-soft hover:bg-border"
    : "rounded-full hover:bg-muted disabled:opacity-40";
  // Stitch 08's arrows: "‹" pale while there is nothing before, "›" muted.
  const arrowClass = backlog
    ? "rounded text-muted-foreground hover:bg-border disabled:text-[#8C919D] dark:disabled:text-hint"
    : pageClass;

  return (
    <div
      className={cn(
        "flex h-10 items-center justify-between border-t px-4 text-muted-foreground",
        backlog
          ? "border-border bg-surface-sunken text-xs"
          : "border-border-subtle bg-surface text-[13px]",
      )}
    >
      <div className={cn("flex items-center", backlog ? "gap-2" : "gap-3")}>
        <span className="tabular-nums" aria-live="polite">
          Showing {NUMBERS.format(from)}–{NUMBERS.format(to)} of {NUMBERS.format(total)}
        </span>
        {nextCursor && more > 0 && (
          <>
            {separator}
            <button
              type="button"
              disabled={loading}
              onClick={onShowMore}
              className={cn(
                "rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60",
                backlog ? "font-medium text-accent hover:underline" : "hover:text-accent",
              )}
            >
              Show {more} more
            </button>
          </>
        )}
        {onViewAll && (
          <>
            {separator}
            <button
              type="button"
              onClick={onViewAll}
              className="rounded font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              View all →
            </button>
          </>
        )}
      </div>
      <div className="flex items-center gap-3">
        {sizes && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Rows per page"
                className={cn(
                  "flex items-center gap-1 border border-border bg-surface px-2 py-0.5 text-xs transition-colors hover:border-outline-variant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                  backlog ? "rounded text-foreground-soft" : "rounded-full",
                )}
              >
                <span>{pageSize}</span>
                {backlog ? (
                  <MaterialSymbol name={ms.expand_more} size={12} />
                ) : (
                  <MaterialSymbol name={ms.arrow_drop_down_opsz24} size={14} />
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[5rem]">
              {PAGE_SIZE_OPTIONS.map((size) => (
                <DropdownMenuItem key={size} onSelect={() => onPageSize(size)}>
                  {size}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <nav
          aria-label="Pages"
          className={cn("flex items-center gap-1 text-xs", !backlog && "font-medium")}
        >
          <PageButton
            label="Previous page"
            className={arrowClass}
            disabled={pageStart === 0 || loading}
            onClick={() => onPage(pageStart - 1)}
          >
            ‹
          </PageButton>
          {pageWindow(current, reachable).map((n, i) =>
            n === null ? (
              <span key={`gap-${i}`} aria-hidden className="px-1">
                …
              </span>
            ) : n - 1 >= pageStart && n - 1 <= lastShown ? (
              <span
                key={n}
                aria-current="page"
                className={cn(
                  "bg-accent-tint font-semibold text-accent",
                  backlog
                    ? "flex size-6 items-center justify-center rounded tabular-nums"
                    : "rounded-[6px] px-2 py-0.5",
                )}
              >
                {n}
              </span>
            ) : (
              <PageButton
                key={n}
                label={`Page ${n}`}
                className={pageClass}
                disabled={loading}
                onClick={() => onPage(n - 1)}
              >
                {n}
              </PageButton>
            ),
          )}
          <PageButton
            label="Next page"
            className={arrowClass}
            disabled={!nextCursor || loading}
            onClick={() => onPage(lastShown + 1)}
          >
            ›
          </PageButton>
        </nav>
      </div>
    </div>
  );
}

/** Nothing beyond what is shown and nothing before it: no footer to speak of. */
export function footerShown({ items, pageStart, pageSize, total }: GroupState): boolean {
  return items.length > 0 && !(pageStart === 0 && pageStart * pageSize + items.length >= total);
}

function PageButton({
  label,
  className,
  disabled,
  onClick,
  children,
}: {
  label: string;
  className: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex size-6 items-center justify-center tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:pointer-events-none",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Clicks on these inside a row act on themselves, not on the row. */
const OWN_CLICK = "a, button, input, [role=checkbox], [role=menu], [role=menuitem], [role=dialog]";

/** Shared with the Backlog, which wraps it to make it draggable. */
export function IssueRow({
  item,
  selectable,
  selected,
  onSelect,
  thisYear,
  look = "issues",
}: {
  item: IssueListItemDto;
  selectable: boolean;
  selected: boolean;
  onSelect: (id: string, on: boolean) => void;
  thisYear: number;
  /** `backlog` is Stitch 08's row: fixed columns, 12px title, 10px chips. */
  look?: Exclude<IssueListLook, "board">;
}) {
  // Opens the drawer over the list (04_issues BR-15); its "Open full page"
  // carries this list's query, so the page's arrows walk it (BR-14).
  const open = useIssueDrawerLink()(item.key);
  const backlog = look === "backlog";
  const labels = item.labels ?? [];
  // Stitch 08 lists every label; 06 stops at two and counts the rest.
  const shownLabels = backlog ? labels : labels.slice(0, 2);
  const chip = backlog
    ? "shrink-0 rounded px-1.5 py-0.5 text-[10px]"
    : "shrink-0 rounded-[6px] px-1.5 py-0.5 text-[11px]";

  const checkbox = selectable && (
    <button
      type="button"
      role="checkbox"
      aria-checked={selected}
      aria-label={`Select ${item.key}`}
      onClick={() => onSelect(item.id, !selected)}
      className={cn(
        "flex size-4 shrink-0 items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-1",
        // 06b ticks a rounded square; 08b fills the circle.
        selected
          ? cn("bg-brand text-white", backlog ? "rounded-full" : "rounded-md")
          : cn("rounded-full border border-control-off bg-surface", backlog && "hover:border-brand"),
      )}
    >
      {selected && <MaterialSymbol name={ms.check_wght700_opsz24} size={backlog ? 10 : 13} />}
    </button>
  );

  const title = (
    <Link
      href={open.href}
      onClick={open.onClick}
      className={cn(
        "truncate rounded font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
        backlog ? "min-w-0 text-xs" : "max-w-[340px] text-sm min-[1600px]:max-w-[600px]",
      )}
    >
      {item.title}
    </Link>
  );

  const chips = (
    <>
      {(item.blockedBy ?? 0) > 0 &&
        (backlog ? (
          <span className={cn(chip, "flex items-center gap-1 bg-danger-tint font-medium text-danger-text")}>
            <MaterialSymbol name={ms.warning} size={10} />
            Blocked by {item.blockedBy}
          </span>
        ) : (
          <span className={cn(chip, "flex items-center gap-1 bg-danger-tint font-medium text-danger-ink")}>
            <MaterialSymbol name={ms.link_off_opsz24} size={12} />
            Blocked by {item.blockedBy}
          </span>
        ))}
      {shownLabels.map((label) => (
        <span key={label.id} className={cn(chip, "bg-muted text-muted-foreground")}>
          {label.name}
        </span>
      ))}
      {labels.length > shownLabels.length && (
        <span
          title={labels.slice(2).map((l) => l.name).join(", ")}
          className="shrink-0 text-[11px] text-muted-foreground"
        >
          +{labels.length - 2}
        </span>
      )}
      {item.epicTitle && (
        <span
          title={item.epicKey}
          className={cn(chip, "max-w-[160px] truncate bg-cat-violet-tint font-medium text-cat-violet-ink")}
        >
          {item.epicTitle}
        </span>
      )}
      {item.subtaskProgress && (
        <span
          title="Subtasks done"
          className="flex shrink-0 items-center gap-0.5 text-[11px] text-muted-foreground"
        >
          <MaterialSymbol name={ms.check_box_opsz24} size={13} />
          {item.subtaskProgress.done}/{item.subtaskProgress.total}
        </span>
      )}
      {item.checklistProgress && (
        <ChecklistProgressChip
          done={item.checklistProgress.done}
          total={item.checklistProgress.total}
          className="text-muted-foreground"
        />
      )}
    </>
  );

  const assignee = item.assignee ? (
    <span
      title={item.assignee.name}
      className={cn(
        "flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full text-[10px] font-semibold",
        // 08 draws a solid ground with white letters; 06 a tint with mono ink.
        backlog
          ? cn(stableColour(item.assignee.name), "border border-surface text-white")
          : cn(stableTint(item.assignee.name), "font-mono"),
      )}
    >
      {item.assignee.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- avatars come from the sign-in provider, any host
        <img src={item.assignee.avatarUrl} alt="" className="size-full object-cover" />
      ) : (
        initialsOf(item.assignee.name)
      )}
    </span>
  ) : (
    <span
      title="Unassigned"
      className="size-6 shrink-0 rounded-full border border-dashed border-control-off"
    />
  );

  const due = item.dueDate ? formatDue(item.dueDate, thisYear) : "—";
  // The Issues page and the Backlog edit in place (BR-21, FILT-15); with no
  // provider (the drag overlay) the row is read-only.
  const editing = useRowEditing();
  const backlogPill = (
    <span
      className={cn(
        "inline-block max-w-full truncate rounded-[6px] px-2 py-0.5 align-middle text-xs font-medium",
        statusPillClass(item.workflowStatus?.color ?? "slate"),
      )}
      title={item.workflowStatus?.name}
    >
      {item.workflowStatus?.name ?? item.status}
    </span>
  );
  const statusPill = (
    <span
      className={cn(
        "w-[84px] truncate rounded-[6px] px-2 py-0.5 text-center text-[11px] font-medium",
        statusPillClass(item.workflowStatus?.color ?? "slate"),
      )}
      title={item.workflowStatus?.name}
    >
      {item.workflowStatus?.name ?? item.status}
    </span>
  );

  return (
    <div
      onClick={(event) => {
        if (event.defaultPrevented) return;
        if ((event.target as HTMLElement).closest(OWN_CLICK)) return;
        // Selecting a title to copy it is not a request to open it.
        if (window.getSelection()?.toString()) return;
        window.history.pushState(null, "", open.href);
      }}
      className={cn(
        "flex h-[44px] cursor-pointer items-center whitespace-nowrap border-b px-4 text-xs transition-colors",
        !backlog && "justify-between",
        selected
          ? cn("bg-row-selected hover:bg-accent-tint", backlog ? "border-border" : "border-accent-line")
          : "border-border bg-surface hover:bg-surface-sunken",
      )}
    >
      {backlog ? (
        <>
          <div className={COL.check}>{checkbox}</div>
          <div className={COL.type}>
            <TypeIcon type={item.type} size={18} />
          </div>
          <span className={cn(COL.key, "font-mono text-xs font-medium text-muted-foreground")}>
            {item.key}
          </span>
          <div className={COL.title}>
            {title}
            {chips}
          </div>
          {editing ? (
            // FILT-15: the Backlog edits in place too, in Stitch 08's type.
            <>
              <div className={COL.status}>
                <StatusCell item={item} editing={editing} pill={backlogPill} className="max-w-full" />
              </div>
              <div className={COL.priority}>
                <PriorityCell
                  item={item}
                  editing={editing}
                  mark={<PriorityMark priority={item.priority} look="backlog" />}
                />
              </div>
              <div className={COL.assignee}>
                <AssigneeCell item={item} editing={editing} face={assignee} />
              </div>
              <div className={COL.due}>
                <DueCell item={item} editing={editing} thisYear={thisYear} look="backlog" />
              </div>
            </>
          ) : (
            <>
              <div className={COL.status}>{backlogPill}</div>
              <div className={COL.priority}>
                <PriorityMark priority={item.priority} look="backlog" />
              </div>
              <div className={COL.assignee}>{assignee}</div>
              <span
                className={cn(
                  COL.due,
                  item.dueOverdue ? "font-medium text-danger-text" : "text-muted-foreground",
                )}
                title={item.dueOverdue ? "Overdue" : undefined}
              >
                {due}
              </span>
            </>
          )}
        </>
      ) : (
        <>
          <div className="flex min-w-0 flex-1 items-center gap-3 overflow-hidden">
            {checkbox}
            <TypeIcon type={item.type} />
            <span className="min-w-14 shrink-0 font-mono text-xs font-medium text-muted-foreground">
              {item.key}
            </span>
            {title}
            {chips}
          </div>
          <div className={cn(RIGHT, "text-muted-foreground")}>
            {editing ? (
              <>
                <StatusCell item={item} editing={editing} pill={statusPill} />
                <span className="w-20">
                  <PriorityCell item={item} editing={editing} mark={<PriorityMark priority={item.priority} />} />
                </span>
                <AssigneeCell item={item} editing={editing} face={assignee} />
                {editing.showStart && (
                  <span className="w-14 text-right">
                    {item.startDate ? formatDue(item.startDate, thisYear) : "—"}
                  </span>
                )}
                <DueCell item={item} editing={editing} thisYear={thisYear} />
                {editing.showResolved && (
                  <ResolvedCell item={item} timeZone={editing.showResolved.timeZone} thisYear={thisYear} />
                )}
              </>
            ) : (
              <>
                {statusPill}
                <span className="w-20">
                  <PriorityMark priority={item.priority} />
                </span>
                {assignee}
                <span
                  className={cn("min-w-14 text-right", item.dueOverdue && "font-medium text-danger-ink")}
                  title={item.dueOverdue ? "Overdue" : undefined}
                >
                  {due}
                </span>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Stitch 08's round select box, used by the backlog's header. */
/** The org's day it was finished on (BR-17); "—" while open. */
function ResolvedCell({
  item,
  timeZone,
  thisYear,
}: {
  item: IssueListItemDto;
  timeZone: string;
  thisYear: number;
}) {
  const day = resolvedDay(item.resolvedAt, timeZone);
  return (
    <span className="min-w-[72px] whitespace-nowrap text-right">
      {day ? formatDue(day, thisYear) : "—"}
    </span>
  );
}

function SelectCircle({ on, label, onToggle }: { on: boolean; label: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-1",
        on ? "bg-brand text-white" : "border border-control-off bg-surface hover:border-brand",
      )}
    >
      {on && <MaterialSymbol name={ms.check_wght700_opsz24} size={10} />}
    </button>
  );
}
