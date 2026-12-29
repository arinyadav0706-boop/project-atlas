"use client";

import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/shared/lib/api-client";
import { preload, preloadWhenIdle } from "@/shared/lib/preload";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import type { NotificationDto, NotificationListDto } from "@/features/notifications/types/notification.types";
import { setUnreadCount, useUnreadCount } from "@/features/notifications/hooks/use-unread-count";
import { NotificationBellButton } from "./notification-bell-button";

// Top-bar bell (10_notifications.md, ADR-0019) as Stitch 04b draws it: a
// 400px popover with All / Unread, the latest six, and a way into the Inbox.
// Pull-based: the shared count polls; the list loads when opened. This
// module replaces the plain bell once loaded (`NotificationBell`, PERF-19),
// and what the open popover draws loads apart again (PERF-16).
const LATEST = 6;

const loadPanel = () => import("./notification-bell-panel");
const NotificationBellPanel = lazy(() =>
  loadPanel().then((m) => ({ default: m.NotificationBellPanel })),
);

export function NotificationBellPopover({
  focusTrigger,
  initiallyOpen,
}: {
  focusTrigger: boolean;
  // Clicked before this code arrived: open now, and fetch as opening would.
  initiallyOpen: boolean;
}) {
  const router = useRouter();
  const unread = useUnreadCount();
  const [view, setView] = useState<"all" | "unread">("all");
  const [items, setItems] = useState<NotificationDto[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(initiallyOpen);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstOpen = useRef(initiallyOpen);

  useEffect(() => preloadWhenIdle(loadPanel), []);

  // Before the popover's own focus handling, so closing it hands focus back here.
  useLayoutEffect(() => {
    if (focusTrigger) triggerRef.current?.focus();
  }, [focusTrigger]);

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
    // A deleted issue's row only marks itself read; the panel stays open.
    if (!n.link) return;
    setOpen(false);
    router.push(n.link);
  }

  // Once, for the open replayed at mount; later opens load in onOpenChange.
  useEffect(() => {
    if (!firstOpen.current) return;
    firstOpen.current = false;
    void load("all");
  }, []);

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
      <PopoverTrigger ref={triggerRef} asChild>
        <NotificationBellButton
          unread={unread}
          onPointerEnter={() => {
            preload(loadPanel).catch(() => {
              // Opening the bell retries the import.
            });
          }}
        />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Notifications"
        className="w-[400px] overflow-hidden rounded-[14px] border-[#E8EAED] p-0 shadow-[0_16px_40px_rgba(16,24,40,0.14)] dark:border-border"
      >
        <Suspense fallback={<p className="px-4 py-6 text-center text-[13px] text-muted-foreground">Loading…</p>}>
          <NotificationBellPanel
            unread={unread}
            view={view}
            items={items}
            failed={failed}
            onView={(v) => void load(v)}
            onItemClick={(n) => void onItemClick(n)}
            onMarkAllRead={() => void markAllRead()}
            onClose={() => setOpen(false)}
          />
        </Suspense>
      </PopoverContent>
    </Popover>
  );
}
