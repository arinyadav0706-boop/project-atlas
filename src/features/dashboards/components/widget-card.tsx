"use client";

import { useMemo } from "react";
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
import { describeWidget, statIcon } from "@/features/dashboards/lib/describe-widget";
import type {
  BreakdownSliceDto,
  DashboardWidgetDto,
  WidgetDataDto,
} from "@/features/dashboards/types/dashboard.types";

// One card (25_dashboards §5, Stitch 17).
//
// Every card states what it is counting in its footer. A dashboard number with
// no definition beside it is what makes dashboards untrusted — nobody can tell
// whether "42" is open issues, all issues, or their own.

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

/** Bars keep the colour their value has everywhere else (Stitch 17). */
const BAR_TONE: Record<string, string> = {
  TODO: "bg-[color-mix(in_srgb,hsl(var(--muted-foreground))_55%,transparent)]",
  IN_PROGRESS: "bg-solid-blue",
  IN_REVIEW: "bg-solid-violet",
  DONE: "bg-solid-green",
  HIGHEST: "bg-solid-pink",
  HIGH: "bg-solid-orange",
  MEDIUM: "bg-solid-blue",
  LOW: "bg-[color-mix(in_srgb,hsl(var(--muted-foreground))_55%,transparent)]",
  LOWEST: "bg-[color-mix(in_srgb,hsl(var(--muted-foreground))_55%,transparent)]",
};

/** Status, priority and type read in their own order, as on a board — not by
 *  size. Assignees, the open-ended dimension, stay largest first. */
const NATURAL_ORDER: string[] = [
  "TODO", "IN_PROGRESS", "IN_REVIEW", "DONE",
  "HIGHEST", "HIGH", "MEDIUM", "LOW", "LOWEST",
  "EPIC", "STORY", "TASK", "BUG", "SUBTASK",
];

function inNaturalOrder(slices: BreakdownSliceDto[]): BreakdownSliceDto[] {
  const rank = (key: string) => {
    const i = NATURAL_ORDER.indexOf(key);
    return i === -1 ? NATURAL_ORDER.length : i;
  };
  return [...slices].sort((a, b) => rank(a.key) - rank(b.key));
}

const ICON_BUTTON =
  "inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";

export function WidgetCard({
  widget,
  data,
  editing,
  dragHandle,
  onEdit,
  currentUserId,
  now,
  className,
}: {
  widget: DashboardWidgetDto;
  data: WidgetDataDto | undefined;
  editing: boolean;
  dragHandle?: React.ReactNode;
  onEdit: () => void;
  currentUserId: string;
  /** When the data was read — what each list row's age counts from. */
  now: number;
  className?: string;
}) {
  // The filter that PRODUCED the data, not `widget.filter`: that is empty when
  // the card follows a saved view, and would link to every issue.
  const filter = data && data.kind !== "unavailable" ? data.filter : widget.filter;
  const href = useMemo(() => {
    const q = issueFilterToQuery(filter).toString();
    return `/issues${q ? `?${q}` : ""}`;
  }, [filter]);

  return (
    <section
      aria-label={widget.title}
      className={cn(
        "flex h-full min-h-[9rem] flex-col gap-4 rounded-[14px] bg-surface p-5 shadow-card",
        editing ? "border-[1.5px] border-dashed border-border-strong" : "border border-border",
        className,
      )}
    >
      <div className="flex items-center gap-1.5">
        {dragHandle}
        <h3 className="min-w-0 flex-1 truncate text-[14px] font-semibold text-foreground">
          {widget.title}
        </h3>
        {widget.filterCorrupt && (
          <span title="This card's saved filter could not be read" className="text-warning-ink">
            <MaterialSymbol name="warning" size={16} />
            <span className="sr-only">This card&apos;s saved filter could not be read</span>
          </span>
        )}
        {data?.kind === "breakdown" && (
          <span className="shrink-0 text-[13px] font-medium tabular-nums text-muted-foreground">
            {data.total.toLocaleString()} {data.total === 1 ? "issue" : "issues"}
          </span>
        )}
        {editing ? (
          <button type="button" onClick={onEdit} aria-label={`Edit ${widget.title}`} className={ICON_BUTTON}>
            <MaterialSymbol name="edit" size={18} />
          </button>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label={`More for ${widget.title}`} className={ICON_BUTTON}>
                <MaterialSymbol name="more_horiz" size={18} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link href={href}>Open in Issues</Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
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
    return <p className="text-[13px] text-muted-foreground">{data.reason}</p>;
  }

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
    return widget.breakdownBy === "ASSIGNEE" ? (
      <PeopleBars slices={data.slices} />
    ) : (
      <Bars slices={inNaturalOrder(data.slices)} roomy={widget.width !== "SMALL"} />
    );
  }

  if (data.items.length === 0) return <Empty />;
  return (
    <ul className="self-stretch">
      {data.items.map((item) => (
        <li key={item.id}>
          <Link
            href={`/projects/${item.projectId}/issues/${item.id}`}
            className="flex h-9 items-center justify-between gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus [&:hover_.title]:text-accent"
          >
            <span className="flex min-w-0 items-center gap-2">
              <TypeIcon type={item.type} size={16} />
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
  );
}

/** Whole days since it was created: "41d", or "today". */
export function age(createdAt: string, now: number): string {
  const days = Math.floor((now - new Date(createdAt).getTime()) / 86_400_000);
  return days < 1 ? "today" : `${days}d`;
}

/** Bars are scaled to the largest, so the leading group fills its row. */
function width(count: number, max: number): string {
  return `${max > 0 ? Math.max((count / max) * 100, count > 0 ? 2 : 0) : 0}%`;
}

function Bars({ slices, roomy }: { slices: BreakdownSliceDto[]; roomy: boolean }) {
  const max = Math.max(...slices.map((s) => s.count));
  return (
    <ul className={cn("flex flex-col self-stretch", roomy ? "gap-4" : "gap-2.5")}>
      {slices.map((s) => (
        <li key={s.key} className={cn("flex flex-col", roomy ? "gap-1.5" : "gap-1")}>
          <div className={cn("flex justify-between", roomy ? "text-[13px]" : "text-[12px]")}>
            <span className="truncate font-medium text-foreground-soft">{s.label}</span>
            <span className="font-semibold tabular-nums text-foreground">{s.count.toLocaleString()}</span>
          </div>
          <div className="h-3.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div
              className={cn("h-full rounded-full", BAR_TONE[s.key] ?? "bg-solid-blue")}
              style={{ width: width(s.count, max) }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function PeopleBars({ slices }: { slices: BreakdownSliceDto[] }) {
  const max = Math.max(...slices.map((s) => s.count));
  return (
    <ul className="flex flex-col gap-2 self-stretch">
      {slices.map((s) => (
        <li key={s.key} className="flex items-center gap-2.5">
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
            <span className="block h-full rounded-full bg-solid-blue" style={{ width: width(s.count, max) }} />
          </span>
          <span className="w-8 shrink-0 text-right text-[12px] font-semibold tabular-nums text-foreground">
            {s.count.toLocaleString()}
          </span>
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

  const projects = `${data.projectsInScope} ${data.projectsInScope === 1 ? "project" : "projects"}`;
  const shown =
    data.kind === "list" && data.total > data.items.length
      ? ` · ${data.items.length} of ${data.total.toLocaleString()}`
      : "";
  const text = widget.savedViewName
    ? `saved view: ${widget.savedViewName} · ${projects}${shown}`
    : describeWidget({
        type: widget.type,
        filter: data.filter,
        breakdownBy: widget.breakdownBy,
        sort: widget.sort,
        projectsInScope: data.projectsInScope,
        currentUserId,
      }) + shown;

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
