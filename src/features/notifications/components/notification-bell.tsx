"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import type { NotificationDto, NotificationListDto } from "@/features/notifications/types/notification.types";
import { setUnreadCount, useUnreadCount } from "@/features/notifications/hooks/use-unread-count";
import { NotificationAvatar, NotificationSentence, timeLabel } from "@/features/notifications/components/notification-parts";

// Top-bar bell (10_notifications.md, ADR-0019) as Stitch 04b draws it: a
// 400px popover with All / Unread, the latest six, and a way into the Inbox.
// Pull-based: the shared count polls; the list loads when opened.
const LATEST = 6;
// Stitch 04b's #2F7EDA links, at the nearest shade that reads at 4.5:1 (UI-48).
const LINK = "text-[13px] font-medium text-[#2373CF] hover:underline dark:text-primary-ink";

export function NotificationBell() {
  const router = useRouter();
  const unread = useUnreadCount();
  const [view, setView] = useState<"all" | "unread">("all");
  const [items, setItems] = useState<NotificationDto[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  async function load(next: "all" | "unread") {
    setView(next);
    try {
      const data = await apiRequest<NotificationListDto>(`/api/notifications?take=${LATEST}&view=${next}`);
      setItems(data.items);
      setUnreadCount(data.unreadCount);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }

  async function onItemClick(n: NotificationDto) {
    if (!n.isRead) {
      // Navigation is the important part; the read flag reconciles on reload.
      await apiRequest(`/api/notifications/${n.id}/read`, { method: "POST" }).catch(() => undefined);
      setUnreadCount((c) => c - 1);
      setItems((prev) => prev?.map((i) => (i.id === n.id ? { ...i, isRead: true } : i)) ?? prev);
    }
    setOpen(false);
    if (n.link) router.push(n.link);
  }

  async function markAllRead() {
    try {
      await apiRequest("/api/notifications/read-all", { method: "POST" });
      setUnreadCount(0);
      setItems((prev) => (view === "unread" ? [] : (prev?.map((i) => ({ ...i, isRead: true })) ?? prev)));
    } catch {
      // The count reconciles on the next poll.
    }
  }

  return (
    // A popover, not a menu: it holds tabs, rows and a link, and a menu would
    // keep Tab from reaching them.
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void load(view);
      }}
    >
      <PopoverTrigger asChild>
        <button
          aria-label={`Notifications${unread > 0 ? ` (${unread} unread)` : ""}`}
          className="relative flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-sunken hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <MaterialSymbol name="notifications" size={20} />
          {/* A dot, as Stitch draws it; the number is in the label. */}
          {unread > 0 && <span className="absolute right-2 top-2 size-1.5 rounded-full bg-brand" />}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Notifications"
        className="w-[400px] overflow-hidden rounded-[14px] border-[#E8EAED] p-0 shadow-[0_16px_40px_rgba(16,24,40,0.14)] dark:border-border"
      >
        <div className="px-4 pt-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[15px] font-semibold text-foreground">Notifications</span>
            {unread > 0 && (
              <button type="button" onClick={() => void markAllRead()} className={LINK}>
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
                onClick={() => void load(v)}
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
                  onClick={() => void onItemClick(n)}
                  className="flex h-14 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[#FAFBFC] focus-visible:bg-[#FAFBFC] focus-visible:outline-none dark:hover:bg-surface-sunken dark:focus-visible:bg-surface-sunken"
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
          <Link href="/notifications" onClick={() => setOpen(false)} className={LINK}>
            View all in Inbox →
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
