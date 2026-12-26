"use client";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import { UserAvatar } from "@/shared/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";
import { TypeIcon } from "@/features/issues/components/issue-list-parts";
import { issueFilterToQuery } from "@/features/issues/lib/issue-filter-query";
import { describeDeliveryWidget, describeWidget, statIcon } from "@/features/dashboards/lib/describe-widget";
import { deliveryPageHref } from "@/features/dashboards/lib/delivery-widget";
import type {
  BreakdownByDto,
  BreakdownSliceDto,
  DashboardWidgetDto,
  DeliveryWidgetDataDto,
  WidgetDataDto,
} from "@/features/dashboards/types/dashboard.types";
import type { IssueFilter } from "@/features/issues/types/issue-filter.types";
import type { IssuePriorityDto, IssueStatusDto, IssueTypeDto } from "@/features/issues/types/issue.types";

// One card (25_dashboards §5, Stitch 17).
//
// Every card states what it is counting in its footer. A dashboard number with
// no definition beside it is what makes dashboards untrusted — nobody can tell
// whether "42" is open issues, all issues, or their own.

// Charts and the delivery arithmetic load only when a delivery card is on the
// dashboard (BR-15), as a separate chunk: a dashboard of issue cards pays
// nothing for them (05_Performance budgets).
const DeliveryWidgetBody = dynamic(() => import("./delivery-widget-body"), {
  loading: () => <div className="h-40 animate-pulse rounded-xl bg-muted" />,
});

function isDeliveryData(data: WidgetDataDto | undefined): data is DeliveryWidgetDataDto {
  return data?.kind === "throughput" || data?.kind === "cycleTime" || data?.kind === "rollup";
}

const SPAN_CLASS: Record<DashboardWidgetDto["width"], string> = {
  SMALL: "lg:col-span-1",
  MEDIUM: "lg:col-span-2",
  LARGE: "lg:col-span-3",
};

/**
 * How many of the grid's three columns this card occupies. Owned by the grid:
 * the span sits on the grid's direct child, which is the drag wrapper.
 */
export function widgetSpanClass(width: DashboardWidgetDto["width"]): string {
  return SPAN_CLASS[width];
}

/** Bars keep the colour their value has everywhere else (Stitch 17). They
 *  carry no text, so the bright shades stand; UI-48's darker ones are for words. */
const BAR_TONE: Record<string, string> = {
  TODO: "bg-neutral",
  IN_PROGRESS: "bg-cat-blue",
  IN_REVIEW: "bg-cat-violet",
  DONE: "bg-success",
  HIGHEST: "bg-cat-pink",
  HIGH: "bg-cat-orange",
  MEDIUM: "bg-cat-blue",
  LOW: "bg-neutral",
  LOWEST: "bg-neutral",
};

/** Status, priority and type read in their own order, as on a board — not by
 *  size. Assignees, the open-ended dimension, stay largest first. */
const NATURAL_ORDER: string[] = [
  "TODO", "IN_PROGRESS", "IN_REVIEW", "DONE",
  "HIGHEST", "HIGH", "MEDIUM", "LOW", "LOWEST",
  "EPIC", "STORY", "TASK", "BUG", "SUBTASK",
];

/**
 * The list one slice counts (audit A-12): the card's filter narrowed by that
 * slice's value. "Other" is several values the filter language can't name at
 * once, so it has no link. A status slice replaces any open-only on the card:
 * the specific answer wins (IssueFilter.openOnly).
 */
export function sliceHref(filter: IssueFilter, by: BreakdownByDto, key: string): string | null {
  if (key === "__other__") return null;
  const next: IssueFilter = { ...filter };
  if (by === "STATUS") next.status = key as IssueStatusDto;
  else if (by === "PRIORITY") next.priority = key as IssuePriorityDto;
  else if (by === "TYPE") next.type = key as IssueTypeDto;
  else if (key === "__none__") {
    delete next.assigneeId;
    next.unassigned = true;
  } else {
    delete next.unassigned;
    next.assigneeId = key;
  }
  const q = issueFilterToQuery(next);
  q.set("group", "none");
  return `/issues?${q.toString()}`;
}

function inNaturalOrder(slices: BreakdownSliceDto[]): BreakdownSliceDto[] {
  const rank = (key: string) => {
    const i = NATURAL_ORDER.indexOf(key);
    return i === -1 ? NATURAL_ORDER.length : i;
  };
  return [...slices].sort((a, b) => rank(a.key) - rank(b.key));
}

// Stitch 17 draws an 18px glyph with no box; the negative margin keeps that
// footprint while the hit area stays 28px.
const ICON_BUTTON =
  "-m-[5px] inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";

export function WidgetCard({
  widget,
  data,
  editing,
  canEdit,
  dragHandle,
  onEdit,
  currentUserId,
  now,
  className,
}: {
  widget: DashboardWidgetDto;
  data: WidgetDataDto | undefined;
  editing: boolean;
  /** Stitch 17d: a read-only card has no menu. */
  canEdit: boolean;
  dragHandle?: React.ReactNode;
  onEdit: () => void;
  currentUserId: string;
  /** When the data was read — what each list row's age counts from. */
  now: number;
  className?: string;
}) {
  // The filter that PRODUCED the data, not `widget.filter`: that is empty when
  // the card follows a saved view, and would link to every issue.
  const filter = data && "filter" in data ? data.filter : widget.filter;
  const href = useMemo(() => {
    const q = issueFilterToQuery(filter).toString();
    return `/issues${q ? `?${q}` : ""}`;
  }, [filter]);
  // A delivery card opens the Delivery page under its options, not the Issues list.
  const menuLink = widget.options
    ? { href: deliveryPageHref(widget.options), label: "Open the Delivery page" }
    : { href, label: "Open in Issues" };

  return (
    <section
      aria-label={widget.title}
      className={cn(
        "flex h-full min-h-[9rem] flex-col justify-between gap-2 rounded-[14px] bg-surface p-5 shadow-[0_1px_2px_rgba(11,13,18,0.03)]",
        editing
          ? "border-[1.5px] border-dashed border-[#C9CDD3] dark:border-border-strong"
          : "border border-border",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-1.5">
          {dragHandle}
          <h3 className="truncate text-[14px] font-semibold text-foreground">{widget.title}</h3>
          {widget.filterCorrupt && (
            <span title="This card's saved filter could not be read" className="text-warning-ink">
              <MaterialSymbol name="warning" size={16} />
              <span className="sr-only">This card&apos;s saved filter could not be read</span>
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {/* Stitch 17 totals only the two-column breakdowns; a small card has no room. */}
          {data?.kind === "breakdown" && widget.width !== "SMALL" && (
            <Link
              href={href}
              className="rounded text-[13px] font-medium tabular-nums text-muted-foreground hover:text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {data.total.toLocaleString()} {data.total === 1 ? "issue" : "issues"}
            </Link>
          )}
          {editing ? (
            <button type="button" onClick={onEdit} aria-label={`Edit ${widget.title}`} className={ICON_BUTTON}>
              <MaterialSymbol name="edit" size={18} />
            </button>
          ) : canEdit ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" aria-label={`More for ${widget.title}`} className={ICON_BUTTON}>
                  <MaterialSymbol name="more_horiz" size={18} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild>
                  <Link href={menuLink.href}>{menuLink.label}</Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>

      {/* Scrolls inside the fixed-height card rather than growing it.
          Centred with auto margins, not justify-center: those collapse when
          the content overflows, so a long list starts at its top instead of
          being clipped above the fold. */}
      <div className="scroll-fade flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
        <div className="my-auto flex flex-col">
          <Body widget={widget} data={data} href={href} now={now} />
        </div>
      </div>

      <Footer widget={widget} data={data} currentUserId={currentUserId} />
    </section>
  );
}

function Body({
  widget,
  data,
  href,
  now,
}: {
  widget: DashboardWidgetDto;
  data: WidgetDataDto | undefined;
  href: string;
  now: number;
}) {
  if (!data) return <div className="h-16 animate-pulse rounded-xl bg-muted" />;

  if (data.kind === "unavailable") {
    return (
      <div className="flex flex-col items-center gap-2.5 px-3 text-center">
        <span className="inline-flex size-12 items-center justify-center rounded-[14px] bg-muted text-muted-foreground">
          <MaterialSymbol name="visibility_off" size={22} />
        </span>
        <p className="text-[14px] font-semibold text-foreground">Unavailable</p>
        <p className="text-[12px] leading-[1.45] text-muted-foreground">{data.reason}</p>
      </div>
    );
  }

  if (isDeliveryData(data)) return <DeliveryWidgetBody widget={widget} data={data} />;

  if (data.kind === "stat") {
    const tile = statIcon(data.filter);
    return (
      <Link
        href={href}
        aria-label={`${data.count.toLocaleString()} — open these issues`}
        className="flex items-center gap-4 self-start rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <span className={cn("inline-flex size-10 shrink-0 items-center justify-center rounded-xl", tile.tone)}>
          <MaterialSymbol name={tile.icon} size={20} />
        </span>
        <span className="text-[40px] font-semibold leading-none tabular-nums text-foreground">
          {data.count.toLocaleString()}
        </span>
      </Link>
    );
  }

  if (data.kind === "breakdown") {
    if (data.slices.length === 0) return <Empty />;
    const by = (widget.breakdownBy ?? "STATUS") as BreakdownByDto;
    const linkOf = (key: string) => sliceHref(data.filter, by, key);
    return by === "ASSIGNEE" ? (
      <PeopleBars slices={data.slices} linkOf={linkOf} />
    ) : (
      <Bars
        linkOf={linkOf}
        slices={inNaturalOrder(data.slices)}
        roomy={widget.width !== "SMALL"}
        // Stitch 17: status bars are each group's share of the whole, so they
        // add up to one bar; priority and type are scaled to the largest.
        scale={widget.breakdownBy === "STATUS" ? data.total : Math.max(...data.slices.map((s) => s.count))}
      />
    );
  }

  if (data.items.length === 0) return <Empty />;
  // The whole list in the card's own order: a saved view opens as itself.
  const listHref = widget.savedViewId
    ? `/issues?view=${encodeURIComponent(widget.savedViewId)}`
    : `${href}${href.includes("?") ? "&" : "?"}sort=${widget.sort ?? "UPDATED_DESC"}&group=none`;
  return (
    <>
    <ul className="self-stretch">
      {data.items.map((item) => (
        <li key={item.id}>
          <Link
            href={`/projects/${item.projectId}/issues/${item.id}`}
            className="flex h-9 items-center justify-between gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus [&:hover_.title]:text-accent"
          >
            <span className="flex min-w-0 items-center gap-2">
              {item.type === "BUG" ? (
                // Stitch 17 fills the bug; the shared TypeIcon draws it outlined.
                <span title="Bug" className="inline-flex shrink-0 text-cat-pink">
                  <MaterialSymbol name="bug_report:fill=1" size={16} />
                  <span className="sr-only">Bug</span>
                </span>
              ) : (
                <TypeIcon type={item.type} size={16} />
              )}
              <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{item.key}</span>
              <span className="title truncate text-[12px] font-medium text-foreground">{item.title}</span>
            </span>
            <span
              title={`Created ${new Date(item.createdAt).toLocaleDateString()}`}
              className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground"
            >
              {age(item.createdAt, now)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
    {/* For every viewer, not only an editor's ⋯ menu (audit A-14): the card
        holds the first rows of a longer list, and says so. */}
    <p className="mt-2 flex items-center justify-between text-[12px] text-muted-foreground tabular-nums">
      <span>
        {data.items.length.toLocaleString()} of {data.total.toLocaleString()}
      </span>
      <Link
        href={listHref}
        className="font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        View all
      </Link>
    </p>
    </>
  );
}

/** Whole days since it was created: "41d", or "today". */
export function age(createdAt: string, now: number): string {
  const days = Math.floor((now - new Date(createdAt).getTime()) / 86_400_000);
  return days < 1 ? "today" : `${days}d`;
}

/** A bar's length as a share of `scale`: the total, or the largest group. */
function width(count: number, scale: number): string {
  return `${scale > 0 ? Math.max((count / scale) * 100, count > 0 ? 2 : 0) : 0}%`;
}

/** A slice row: a link to its issues when it has one, else plain. */
function SliceRow({
  href,
  label,
  count,
  className,
  children,
}: {
  href: string | null;
  label: string;
  count: number;
  className: string;
  children: React.ReactNode;
}) {
  if (!href) return <div className={className}>{children}</div>;
  return (
    <Link
      href={href}
      aria-label={`${label}: ${count.toLocaleString()} — open these issues`}
      className={cn(
        className,
        "-mx-1.5 rounded-lg px-1.5 py-0.5 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
      )}
    >
      {children}
    </Link>
  );
}

function Bars({
  slices,
  roomy,
  scale,
  linkOf,
}: {
  slices: BreakdownSliceDto[];
  roomy: boolean;
  scale: number;
  linkOf: (key: string) => string | null;
}) {
  return (
    <ul className={cn("flex flex-col self-stretch", roomy ? "gap-3" : "gap-1.5")}>
      {slices.map((s) => (
        <li key={s.key}>
          <SliceRow
            href={linkOf(s.key)}
            label={s.label}
            count={s.count}
            className={cn("flex flex-col", roomy ? "gap-1.5" : "gap-1")}
          >
            <div className={cn("flex justify-between", roomy ? "text-[13px]" : "text-[12px]")}>
              <span className="truncate font-medium text-foreground-soft">{s.label}</span>
              <span className="font-semibold tabular-nums text-foreground">{s.count.toLocaleString()}</span>
            </div>
            <div className="h-3.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div
                className={cn("h-full rounded-full", BAR_TONE[s.key] ?? "bg-cat-blue")}
                style={{ width: width(s.count, scale) }}
              />
            </div>
          </SliceRow>
        </li>
      ))}
    </ul>
  );
}

function PeopleBars({
  slices,
  linkOf,
}: {
  slices: BreakdownSliceDto[];
  linkOf: (key: string) => string | null;
}) {
  const max = Math.max(...slices.map((s) => s.count));
  return (
    <ul className="flex flex-col gap-1 self-stretch">
      {slices.map((s) => (
        <li key={s.key}>
          <SliceRow href={linkOf(s.key)} label={s.label} count={s.count} className="flex items-center gap-2.5">
          <span className="flex w-[150px] shrink-0 items-center gap-2">
            {s.key.startsWith("__") ? (
              <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <MaterialSymbol name="person" size={14} />
              </span>
            ) : (
              <UserAvatar name={s.label} src={s.avatarUrl} className="size-5 text-[9px]" />
            )}
            <span className="truncate text-[12px] font-medium text-foreground-soft">{s.label}</span>
          </span>
          <span className="h-3.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
            <span className="block h-full rounded-full bg-cat-blue" style={{ width: width(s.count, max) }} />
          </span>
          <span className="w-6 shrink-0 text-right text-[12px] font-semibold tabular-nums text-foreground">
            {s.count.toLocaleString()}
          </span>
          </SliceRow>
        </li>
      ))}
    </ul>
  );
}

function Empty() {
  return <p className="text-[13px] text-muted-foreground">Nothing matches this filter.</p>;
}

/**
 * What this card counts, and over how many projects. The scope is not
 * decoration: a shared dashboard shows every viewer their own slice, so two
 * people can legitimately see different numbers and this is what explains it.
 * A saved-view card names only its view, as Stitch 17 does.
 */
function Footer({
  widget,
  data,
  currentUserId,
}: {
  widget: DashboardWidgetDto;
  data: WidgetDataDto | undefined;
  currentUserId: string;
}) {
  if (!data || data.kind === "unavailable") return null;

  const text = isDeliveryData(data)
    ? describeDeliveryWidget(data)
    : widget.savedViewName
    ? `saved view: ${widget.savedViewName}`
    : describeWidget({
        type: widget.type,
        filter: data.filter,
        breakdownBy: widget.breakdownBy,
        sort: widget.sort,
        projectsInScope: data.projectsInScope,
        currentUserId,
      });

  return (
    <p
      title={text}
      className="flex items-center gap-1.5 truncate border-t border-border pt-3 text-[12px] text-muted-foreground"
    >
      {widget.savedViewName && <MaterialSymbol name="bookmark" size={14} />}
      <span className="truncate">{text}</span>
    </p>
  );
}
