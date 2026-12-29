"use client";

import { useDeferredTrigger } from "@/shared/hooks/use-deferred-trigger";
import { useUnreadCount } from "@/features/notifications/hooks/use-unread-count";
import { NotificationBellButton } from "./notification-bell-button";

// Top-bar bell (10_notifications.md, ADR-0019). Radix Popover, Popper and
// FocusScope load apart from every page (PERF-19): a plain bell with the
// unread dot first, the real popover once its code is here.
const loadPopover = () => import("./notification-bell-popover");

export function NotificationBell() {
  const unread = useUnreadCount();
  const { swapped, plainProps } = useDeferredTrigger(loadPopover, "popover");
  if (swapped) {
    return <swapped.module.NotificationBellPopover focusTrigger={swapped.focus} initiallyOpen={swapped.open !== null} />;
  }
  return <NotificationBellButton {...plainProps} aria-haspopup="dialog" unread={unread} />;
}
