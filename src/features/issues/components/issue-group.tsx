"use client";

import Link from "next/link";
import { useIssueDrawerLink } from "@/features/issues/components/drawer/use-issue-drawer-link";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import { initialsOf, stableTinted } from "@/shared/lib/stable-colour";
import { PAGE_SIZE_OPTIONS, pageWindow } from "@/shared/lib/pagination";
import { cn } from "@/shared/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { PriorityMark, TypeIcon, formatDue, statusPillClass } from "./issue-list-parts";
import type { IssueListItemDto } from "@/features/issues/types/issue.types";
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

export function ColumnHeader({ selectable }: { selectable: boolean }) {
  return (
    <div className="flex h-10 select-none items-center justify-between border-b border-border bg-surface-sunken px-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {/* Over the checkbox and the type icon, so Key and Title sit exactly
            over their columns (Stitch's 52px left them 8px off). */}
        <div className={cn("shrink-0 whitespace-nowrap", selectable ? "w-[44px]" : "w-8")}>Type</div>
        <div className="w-14 shrink-0 whitespace-nowrap">Key</div>
        <div className="flex-1 whitespace-nowrap">Title</div>
      </div>
      <div className={RIGHT}>
        <div className="w-[84px] whitespace-nowrap">Status</div>
        <div className="w-20 whitespace-nowrap">Priority</div>
        <div className="w-6 whitespace-nowrap text-center">Assignee</div>
        <div className="w-14 whitespace-nowrap text-right">Due</div>
      </div>
    </div>
  );
}

export function IssueGroup({
  status,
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
  /** Null when the list is not grouped: rows only, no header. */
  status: WorkflowStatusDto | null;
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
      aria-label={status ? `${status.name}, ${state.total} ${state.total === 1 ? "issue" : "issues"}` : "Issues"}
      className={cn("bg-surface", !last && "border-b border-border")}
    >
      {status && (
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
                name={collapsed ? "arrow_right:opsz=24" : "arrow_drop_down:opsz=24"}
                size={16}
              />
            </span>
            <span
              className={cn(
                "rounded-[6px] px-2 py-0.5 text-xs font-medium",
                statusPillClass(status.color),
              )}
            >
              {status.name}
            </span>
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
              <MaterialSymbol name="add:opsz=24" size={16} />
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
}: {
  state: GroupState;
  onShowMore: () => void;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
  onViewAll?: () => void;
  /** The rows-per-page menu; a Backlog sprint card has none (Stitch 08). */
  sizes?: boolean;
}) {
  const { total, items, pageStart, pageSize, cursors, nextCursor, loading } = state;
  if (!footerShown(state)) return null;
  const from = pageStart * pageSize + 1;
  const to = pageStart * pageSize + items.length;

  const more = Math.min(pageSize, Math.max(total - to, 0));
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const loadedPages = Math.max(1, Math.ceil(items.length / pageSize));
  const lastShown = pageStart + loadedPages - 1;
  // Keyset paging: only pages whose cursor is known can be jumped to.
  const reachable = Math.min(pageCount, cursors.length);
  const current = pageStart + 1;

  return (
    <div className="flex h-10 items-center justify-between border-t border-border-subtle bg-surface px-4 text-[13px] text-muted-foreground">
      <div className="flex items-center gap-3">
        <span className="tabular-nums" aria-live="polite">
          Showing {NUMBERS.format(from)}–{NUMBERS.format(to)} of {NUMBERS.format(total)}
        </span>
        {nextCursor && more > 0 && (
          <>
            <span aria-hidden className="text-outline-variant">•</span>
            <button
              type="button"
              disabled={loading}
              onClick={onShowMore}
              className="rounded transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60"
            >
              Show {more} more
            </button>
          </>
        )}
        {onViewAll && (
          <>
            <span aria-hidden className="text-outline-variant">•</span>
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
                className="flex items-center gap-1 rounded-full border border-border bg-surface px-2 py-0.5 text-xs transition-colors hover:border-outline-variant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <span>{pageSize}</span>
                <MaterialSymbol name="arrow_drop_down:opsz=24" size={14} />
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
        <nav aria-label="Pages" className="flex items-center gap-1 text-xs font-medium">
          <PageButton
            label="Previous page"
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
                className="rounded-[6px] bg-accent-tint px-2 py-0.5 font-semibold text-accent"
              >
                {n}
              </span>
            ) : (
              <PageButton
                key={n}
                label={`Page ${n}`}
                disabled={loading}
                onClick={() => onPage(n - 1)}
              >
                {n}
              </PageButton>
            ),
          )}
          <PageButton
            label="Next page"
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
  disabled,
  onClick,
  children,
}: {
  label: string;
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
      className="flex size-6 items-center justify-center rounded-full tabular-nums transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:pointer-events-none disabled:opacity-40"
    >
      {children}
    </button>
  );
}

/** Clicks on these inside a row act on themselves, not on the row. */
const OWN_CLICK = "a, button, input, [role=checkbox], [role=menu]";

/** Shared with the Backlog, which wraps it to make it draggable. */
export function IssueRow({
  item,
  selectable,
  selected,
  onSelect,
  thisYear,
}: {
  item: IssueListItemDto;
  selectable: boolean;
  selected: boolean;
  onSelect: (id: string, on: boolean) => void;
  thisYear: number;
}) {
  // Opens the drawer over the list (04_issues BR-15); its "Open full page"
  // carries this list's query, so the page's arrows walk it (BR-14).
  const open = useIssueDrawerLink()(item.key);
  const labels = item.labels ?? [];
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
        "flex h-[44px] cursor-pointer items-center justify-between whitespace-nowrap border-b px-4 text-xs transition-colors",
        selected
          ? "border-accent-line bg-row-selected hover:bg-accent-tint"
          : "border-border bg-surface hover:bg-surface-sunken",
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3 overflow-hidden">
        {selectable && (
          <button
            type="button"
            role="checkbox"
            aria-checked={selected}
            aria-label={`Select ${item.key}`}
            onClick={() => onSelect(item.id, !selected)}
            className={cn(
              "flex size-4 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-1",
              selected ? "bg-brand text-white" : "border border-control-off bg-surface",
            )}
          >
            {selected && <MaterialSymbol name="check:wght=700,opsz=24" size={13} />}
          </button>
        )}
        <TypeIcon type={item.type} />
        <span className="min-w-14 shrink-0 font-mono text-xs font-medium text-muted-foreground">
          {item.key}
        </span>
        <Link
          href={open.href}
          onClick={open.onClick}
          className="max-w-[340px] truncate rounded text-sm font-medium min-[1600px]:max-w-[600px] text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {item.title}
        </Link>
        {(item.blockedBy ?? 0) > 0 && (
          <span className="flex shrink-0 items-center gap-1 rounded-[6px] bg-danger-tint px-1.5 py-0.5 text-[11px] font-medium text-danger-ink">
            <MaterialSymbol name="link_off:opsz=24" size={12} />
            Blocked by {item.blockedBy}
          </span>
        )}
        {labels.slice(0, 2).map((label) => (
          <span
            key={label.id}
            className="shrink-0 rounded-[6px] bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground"
          >
            {label.name}
          </span>
        ))}
        {labels.length > 2 && (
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
            className="max-w-[160px] shrink-0 truncate rounded-[6px] bg-cat-violet-tint px-1.5 py-0.5 text-[11px] font-medium text-cat-violet-ink"
          >
            {item.epicTitle}
          </span>
        )}
        {item.subtaskProgress && (
          <span
            title="Subtasks done"
            className="flex shrink-0 items-center gap-0.5 text-[11px] text-muted-foreground"
          >
            <MaterialSymbol name="check_box:opsz=24" size={13} />
            {item.subtaskProgress.done}/{item.subtaskProgress.total}
          </span>
        )}
      </div>
      <div className={cn(RIGHT, "text-muted-foreground")}>
        <span
          className={cn(
            "w-[84px] truncate rounded-[6px] px-2 py-0.5 text-center text-[11px] font-medium",
            statusPillClass(item.workflowStatus?.color ?? "slate"),
          )}
          title={item.workflowStatus?.name}
        >
          {item.workflowStatus?.name ?? item.status}
        </span>
        <span className="w-20">
          <PriorityMark priority={item.priority} />
        </span>
        {item.assignee ? (
          <span
            title={item.assignee.name}
            className={cn(
              "flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full font-mono text-[10px] font-semibold",
              stableTinted(item.assignee.name),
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
        )}
        <span
          className={cn(
            "min-w-14 text-right",
            item.dueOverdue && "font-medium text-danger-ink",
          )}
          title={item.dueOverdue ? "Overdue" : undefined}
        >
          {item.dueDate ? formatDue(item.dueDate, thisYear) : "—"}
        </span>
      </div>
    </div>
  );
}
