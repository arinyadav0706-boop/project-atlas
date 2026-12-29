"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { TypeIcon } from "@/features/issues/components/issue-list-parts";
import { DateField } from "@/features/timeline/components/date-field";
import { addDays, toDayString } from "@/features/timeline/lib/scale";
import { startOfWeek } from "@/shared/lib/day";
import { useOrgToday } from "@/shared/hooks/use-org-today";
import { useIssueDrawerLink } from "@/features/issues/components/drawer/use-issue-drawer-link";
import type { TimelineRowDto } from "@/features/timeline/types/timeline.types";

// Issues with no due date, and the fastest route onto the chart (BR-12) —
// Stitch 14's table.
//
// Date inputs and a button rather than drag-and-drop from the tray onto a
// horizontally-scrolling axis. That gesture is the flashy one, but it is also
// the one that needs auto-scroll at the edges, a drop preview, and a keyboard
// equivalent built separately — and none of that makes it faster than typing a
// date. This is keyboard-operable for free and testable without a browser.
// Drag-from-tray is tracked as a refinement (backlog TL-3), not pretended.

/** Rows shown before "View all" (Stitch 14). */
const SHOWN = 4;

const TH = "px-3 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground";

export function UnscheduledTray({
  items,
  total,
  canEdit,
  onScheduled,
  listHref,
}: {
  items: TimelineRowDto[];
  /** The true count (BR-17); `items` holds at most the first 50. */
  total: number;
  canEdit: boolean;
  onScheduled: () => void;
  /** The project's Issues list of these same undated issues. */
  listHref: string;
}) {
  const [expanded, setExpanded] = useState(false);
  if (items.length === 0) return null;

  const shown = expanded ? items : items.slice(0, SHOWN);

  return (
    <section
      aria-labelledby="unscheduled-heading"
      className="overflow-hidden rounded-[14px] border border-border bg-surface"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-sunken px-5 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 id="unscheduled-heading" className="text-[14px] font-semibold text-foreground">
            Unscheduled
          </h2>
          <span className="rounded-full bg-[#E9ECEF] px-2 py-0.5 text-[11px] font-semibold text-foreground-soft dark:bg-muted">
            {total.toLocaleString()}
          </span>
          <span className="ml-1 text-[12px] text-muted-foreground">
            Issues with no due date are not drawn on the timeline.
          </span>
        </div>
        <span className="hidden items-center gap-1 text-[12px] text-muted-foreground md:flex">
          <MaterialSymbol name={ms.info} size={16} />
          Assign dates to populate Gantt bars
        </span>
      </div>

      <div className="overflow-x-auto py-1">
        <table className="w-full min-w-[760px] border-collapse text-left">
          <thead>
            <tr className="h-10 border-b border-border bg-surface-sunken">
              <th scope="col" className={cn(TH, "w-16 px-5")}>
                Type
              </th>
              <th scope="col" className={cn(TH, "w-24")}>
                Key
              </th>
              <th scope="col" className={TH}>
                Title
              </th>
              <th scope="col" className={cn(TH, "w-[130px]")}>
                Start
              </th>
              <th scope="col" className={cn(TH, "w-[130px]")}>
                Due
              </th>
              <th scope="col" className={cn(TH, "w-[210px] pr-5 text-right")}>
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {shown.map((item) => (
              <TrayRow key={item.id} item={item} canEdit={canEdit} onScheduled={onScheduled} />
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between border-t border-border bg-surface-sunken px-5 py-2.5 text-[12px]">
        <span className="text-muted-foreground">
          Showing {shown.length} of {total.toLocaleString()} unscheduled{" "}
          {total === 1 ? "issue" : "issues"}
        </span>
        {/* "View all 236" opened 50 (audit P-18): the button says how many it
            shows, and the rest are a link to the list. */}
        <span className="flex items-center gap-4">
          {items.length > SHOWN && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="flex items-center gap-1 font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {expanded ? "Show fewer" : `Show ${items.length.toLocaleString()}`}
            </button>
          )}
          {total > items.length && (
            <Link
              href={listHref}
              className="flex items-center gap-1 font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              All {total.toLocaleString()} in Issues →
            </Link>
          )}
        </span>
      </div>
    </section>
  );
}

function TrayRow({
  item,
  canEdit,
  onScheduled,
}: {
  item: TimelineRowDto;
  canEdit: boolean;
  onScheduled: () => void;
}) {
  // BR-18: a start already set is kept — only the due date is missing.
  const [start, setStart] = useState(item.startDate ?? "");
  const today = useOrgToday();
  const [due, setDue] = useState("");
  const [saving, setSaving] = useState(false);

  async function schedule(startDate: string | null, dueDate: string) {
    setSaving(true);
    try {
      await apiRequest(`/api/issues/${item.id}/schedule`, {
        method: "PATCH",
        body: { startDate, dueDate, expectedVersion: item.version },
      });
      onScheduled();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't schedule that.");
    } finally {
      setSaving(false);
    }
  }

  /**
   * "This week", in one click: due on this week's Sunday, the end of the
   * week the button names (audit P-19). A start already set is kept (BR-18);
   * otherwise the work starts today. A start after this week makes it due
   * that day instead, so the dates never cross.
   */
  function thisWeek() {
    const sunday = toDayString(addDays(startOfWeek(today), 6));
    const begin = item.startDate ?? toDayString(today);
    void schedule(begin, begin > sunday ? begin : sunday);
  }
  const link = useIssueDrawerLink()(item.key);

  const valid = due !== "" && (start === "" || start <= due);

  return (
    <tr className="h-11 whitespace-nowrap hover:bg-muted">
      <td className="px-5">
        <TypeIcon type={item.type} size={17} />
      </td>
      {/* Key and title open the issue, in the drawer (audit P-5). */}
      <td className="px-3 font-mono text-[12px] font-medium text-muted-foreground">
        <a href={link.href} onClick={link.onClick} tabIndex={-1} className="hover:text-accent hover:underline">
          {item.key}
        </a>
      </td>
      <td className="max-w-0 truncate px-3 text-[13px] font-medium text-foreground">
        <a
          href={link.href}
          onClick={link.onClick}
          className="hover:text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {item.title}
        </a>
      </td>
      <td className="px-3">
        {canEdit ? (
          <DateField
            value={start}
            onChange={setStart}
            placeholder="Pick date"
            icon={ms.calendar_today}
            label={`Start date for ${item.key}`}
          />
        ) : (
          <span className="text-[12px] text-muted-foreground">{item.startDate ?? "—"}</span>
        )}
      </td>
      <td className="px-3">
        {canEdit ? (
          <DateField
            value={due}
            onChange={setDue}
            placeholder="Pick date"
            icon={ms.event}
            label={`Due date for ${item.key}`}
          />
        ) : (
          <span className="text-[12px] text-muted-foreground">—</span>
        )}
      </td>
      <td className="pr-5 text-right">
        {canEdit && (
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={thisWeek}
              className="h-7 rounded-full border border-border px-3 text-[12px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60"
            >
              This week
            </button>
            <button
              type="button"
              disabled={!valid || saving}
              onClick={() => schedule(start || null, due)}
              className="h-8 rounded-full bg-accent px-3.5 text-[12px] font-medium text-accent-foreground hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-60"
            >
              Schedule
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}
