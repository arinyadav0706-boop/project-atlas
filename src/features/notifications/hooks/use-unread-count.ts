"use client";

import { useSyncExternalStore } from "react";
import { apiRequest } from "@/shared/lib/api-client";

// One unread count for the bell's dot, the rail's Inbox badge and the Inbox
// page (ADR-0076). One poll however many read it, and the page's Mark read
// moves all three at once instead of each waiting for its own next poll.
const POLL_MS = 60_000;

let count = 0;
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function setUnreadCount(next: number | ((current: number) => number)) {
  const value = Math.max(0, typeof next === "function" ? next(count) : next);
  if (value === count) return;
  count = value;
  emit();
}

export async function refreshUnreadCount(): Promise<void> {
  try {
    const { count: fresh } = await apiRequest<{ count: number }>("/api/notifications/unread-count");
    setUnreadCount(fresh);
  } catch {
    // A missed poll is harmless; the next one catches up.
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    void refreshUnreadCount();
    timer = setInterval(refreshUnreadCount, POLL_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) clearInterval(timer);
  };
}

export function useUnreadCount(): number {
  return useSyncExternalStore(
    subscribe,
    () => count,
    () => 0,
  );
}
