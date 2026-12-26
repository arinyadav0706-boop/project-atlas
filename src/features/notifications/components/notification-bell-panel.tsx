"use client";

import Link from "next/link";
import { cn } from "@/shared/lib/utils";
import type { NotificationDto } from "@/features/notifications/types/notification.types";
import { NotificationAvatar, NotificationSentence, timeLabel } from "@/features/notifications/components/notification-parts";

// What the top-bar bell shows when open (Stitch 04b). The bell owns the
// state and the requests; this draws them, and loads only when the bell is
// first wanted (PERF-16).

// Stitch 04b's #2F7EDA links, at the nearest shade that reads at 4.5:1 (UI-48).
const LINK = "text-[13px] font-medium text-[#2373CF] hover:underline dark:text-primary-ink";

export function NotificationBellPanel({
  unread,
  view,
  items,
  failed,
  onView,
  onItemClick,
  onMarkAllRead,
  onClose,
}: {
  unread: number;
  view: "all" | "unread";
  items: NotificationDto[] | null;
  failed: boolean;
  onView: (view: "all" | "unread") => void;
  onItemClick: (n: NotificationDto) => void;
  onMarkAllRead: () => void;
  onClose: () => void;
}) {
  return (
    <>
      <div className="px-4 pt-3.5">
        <div className="flex items-center justify-between">
          <span className="text-[15px] font-semibold text-foreground">Notifications</span>
          {unread > 0 && (
            <button type="button" onClick={onMarkAllRead} className={LINK}>
              Mark all read
            </button>
          )}
        </div>
        <div role="tablist" aria-label="Show" className="mt-2.5 flex items-center gap-4">
          {(["all", "unread"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => onView(v)}
              className={cn(
                "relative flex items-center gap-1.5 pb-2 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                view === v ? "font-semibold text-[#1F63B8] dark:text-primary-ink" : "font-medium text-muted-foreground",
              )}
            >
              {v === "all" ? "All" : "Unread"}
              {v === "unread" && (
                <span className="rounded-full bg-[#FFF0F0] px-1.5 text-[11px] font-semibold text-[#C92A2A] dark:bg-danger-tint dark:text-danger-text">
                  {unread}
                </span>
              )}
              {view === v && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#2F7EDA]" />}
            </button>
          ))}
        </div>
      </div>
      <div className="border-b border-[#ECEEF1] dark:border-border" />
      <div className="max-h-[336px] overflow-y-auto">
        {items === null && !failed && (
          <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">Loading…</p>
        )}
        {failed && (
          <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">Couldn&apos;t load notifications.</p>
        )}
        {items?.length === 0 && (
          <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">You&apos;re all caught up.</p>
        )}
        <ul className="divide-y divide-[#F1F3F5] dark:divide-border">
          {items?.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => onItemClick(n)}
                // H-17: a row whose issue was deleted has nowhere to go, as in the Inbox.
                disabled={!n.link && n.isRead}
                title={n.link ? undefined : "This issue was deleted"}
                className="flex h-14 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[#FAFBFC] focus-visible:bg-[#FAFBFC] focus-visible:outline-none disabled:cursor-default disabled:hover:bg-transparent dark:hover:bg-surface-sunken dark:focus-visible:bg-surface-sunken"
              >
                <span className={cn("size-2 shrink-0 rounded-full", n.isRead ? "" : "bg-[#2F7EDA]")} aria-hidden />
                {!n.isRead && <span className="sr-only">Unread: </span>}
                <NotificationAvatar n={n} />
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate pr-2 text-[12.5px]",
                    n.isRead
                      ? "font-normal text-muted-foreground [&_strong]:font-medium [&_strong]:text-foreground"
                      : "font-medium text-foreground",
                  )}
                >
                  <NotificationSentence n={n} small />
                  {!n.link && <span className="ml-1 text-[11px] font-normal text-muted-foreground">· Issue deleted</span>}
                </span>
                <span className="shrink-0 text-[11px] font-medium tabular-nums text-muted-foreground">
                  {/* Client only: the list loads when the popover opens. */}
                  {timeLabel(n.createdAt, new Date(), true)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex h-11 items-center justify-center border-t border-[#ECEEF1] bg-[#F9FAFB] dark:border-border dark:bg-surface-sunken">
        <Link href="/notifications" onClick={onClose} className={LINK}>
          View all in Inbox →
        </Link>
      </div>
    </>
  );
}
