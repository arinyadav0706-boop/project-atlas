"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { stableTint } from "@/shared/lib/stable-colour";
import { toast } from "@/shared/lib/toast";
import { Switch } from "@/shared/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { useIsClient } from "@/features/timesheets/hooks/use-is-client";
import { setUnreadCount } from "@/features/notifications/hooks/use-unread-count";
import {
  NotificationAvatar,
  NotificationSentence,
  TYPE_ROWS,
  dayGroup,
  projectLetters,
  secondLine,
  timeLabel,
  type DayGroup,
} from "@/features/notifications/components/notification-parts";
import type {
  NotificationDto,
  NotificationListDto,
  NotificationSummaryDto,
} from "@/features/notifications/types/notification.types";
import type { NotificationView } from "@/features/notifications/validation/notification.schemas";

// Stitch 04 / 04c, the Inbox (ADR-0076). The list opens on the last 14 days
// (`since`); "Load older notifications" drops the window. Counts come from the
// summary for the same window; Unread is never windowed (BR-7).

const TABS: { view: NotificationView; label: string }[] = [
  { view: "all", label: "All" },
  { view: "unread", label: "Unread" },
  { view: "mentions", label: "Mentions" },
  { view: "assigned", label: "Assigned" },
];

const PAGE = 20;

// Stitch 04's links are #2F7EDA (4.1:1 on white); this is the nearest shade of
// the same hue at 4.5:1 (UI-48).
const LINK = "text-[#2373CF] hover:underline dark:text-primary-ink";
const CARD =
  "rounded-[14px] border border-[#E8EAED] bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-border";
const PILL_BUTTON =
  "flex h-[34px] items-center gap-1.5 rounded-full border border-[#D2D6DB] bg-surface px-3.5 text-[13px] font-medium text-[#2E3440] transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50 dark:border-border dark:text-foreground-soft";

function listUrl(view: NotificationView, projectIds: string[], since: string | null, cursor?: string, take = PAGE) {
  const q = new URLSearchParams({ view, take: String(take) });
  for (const id of projectIds) q.append("projectId", id);
  if (since) q.set("since", since);
  if (cursor) q.set("cursor", cursor);
  return `/api/notifications?${q.toString()}`;
}

export function Inbox({
  initial,
  initialSummary,
  since,
  notificationsEnabled,
}: {
  initial: NotificationListDto;
  initialSummary: NotificationSummaryDto;
  /** ISO start of the 14-day window, from the server's clock. */
  since: string;
  notificationsEnabled: boolean;
}) {
  const router = useRouter();
  const isClient = useIsClient();
  const [view, setView] = useState<NotificationView>("all");
  const [projectIds, setProjectIds] = useState<string[]>([]);
  const [windowed, setWindowed] = useState(true);
  const [items, setItems] = useState<NotificationDto[]>(initial.items);
  const [nextCursor, setNextCursor] = useState<string | null>(initial.nextCursor);
  const [summary, setSummary] = useState<NotificationSummaryDto>(initialSummary);
  const [loading, setLoading] = useState(false);
  const [enabled, setEnabled] = useState(notificationsEnabled);
  const [savingSwitch, setSavingSwitch] = useState(false);
  // Only the newest request may write the list: a slow answer for the old
  // filter must not replace the one for the filter now ticked.
  const requestId = useRef(0);

  useEffect(() => setUnreadCount(initialSummary.unread), [initialSummary.unread]);

  const load = useCallback(
    async (next: { view: NotificationView; projectIds: string[]; windowed: boolean; take?: number }) => {
      const id = ++requestId.current;
      setLoading(true);
      try {
        const page = await apiRequest<NotificationListDto>(
          listUrl(next.view, next.projectIds, next.windowed ? since : null, undefined, next.take),
        );
        if (id !== requestId.current) return;
        setItems(page.items);
        setNextCursor(page.nextCursor);
        setSummary((s) => ({ ...s, unread: page.unreadCount, views: { ...s.views, unread: page.unreadCount } }));
        setUnreadCount(page.unreadCount);
      } catch (error) {
        if (id === requestId.current) {
          toast.error(error instanceof Error ? error.message : "Couldn't load notifications.");
        }
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [since],
  );

  const loadSummary = useCallback(async () => {
    try {
      const fresh = await apiRequest<NotificationSummaryDto>(
        `/api/notifications/summary?since=${encodeURIComponent(since)}`,
      );
      setSummary(fresh);
      setUnreadCount(fresh.unread);
    } catch {
      // The counts are a guide; the list is what matters, and it has its own error.
    }
  }, [since]);

  function changeView(next: NotificationView) {
    setView(next);
    void load({ view: next, projectIds, windowed });
  }

  function toggleProject(id: string) {
    const next = projectIds.includes(id) ? projectIds.filter((p) => p !== id) : [...projectIds, id];
    setProjectIds(next);
    void load({ view, projectIds: next, windowed });
  }

  function clearFilters() {
    setProjectIds([]);
    void load({ view, projectIds: [], windowed });
  }

  function showAll() {
    setView("all");
    setProjectIds([]);
    void load({ view: "all", projectIds: [], windowed });
  }

  async function loadOlder() {
    if (windowed) {
      // Past the window: the same list without `since`, one page longer.
      setWindowed(false);
      await load({ view, projectIds, windowed: false, take: Math.min(50, items.length + PAGE) });
      return;
    }
    if (!nextCursor) return;
    const id = ++requestId.current;
    setLoading(true);
    try {
      const page = await apiRequest<NotificationListDto>(listUrl(view, projectIds, null, nextCursor));
      if (id !== requestId.current) return;
      setItems((prev) => [...prev, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't load older notifications.");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }

  function noteRead(ids: Set<string> | "all") {
    const was = items.filter((i) => !i.isRead && (ids === "all" || ids.has(i.id))).length;
    setItems((prev) =>
      view === "unread"
        ? prev.filter((i) => !(ids === "all" || ids.has(i.id)))
        : prev.map((i) => (ids === "all" || ids.has(i.id) ? { ...i, isRead: true } : i)),
    );
    const unread = ids === "all" ? 0 : Math.max(0, summary.unread - was);
    setSummary((s) => ({ ...s, unread, views: { ...s.views, unread } }));
    setUnreadCount(unread);
  }

  async function markRead(n: NotificationDto) {
    try {
      await apiRequest(`/api/notifications/${n.id}/read`, { method: "POST" });
      noteRead(new Set([n.id]));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't mark it read.");
    }
  }

  async function markAllRead() {
    try {
      await apiRequest("/api/notifications/read-all", { method: "POST" });
      noteRead("all");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't mark them read.");
    }
  }

  async function open(n: NotificationDto) {
    if (!n.link) return;
    if (!n.isRead) {
      // Navigation matters more than the flag; the next load reconciles it.
      await apiRequest(`/api/notifications/${n.id}/read`, { method: "POST" }).catch(() => undefined);
      setUnreadCount((c) => c - 1);
    }
    router.push(n.link);
  }

  async function toggleNotifications(next: boolean) {
    setEnabled(next);
    setSavingSwitch(true);
    try {
      await apiRequest("/api/users/me", { method: "PATCH", body: { notificationsEnabled: next } });
      toast.success(next ? "Notifications on." : "Notifications off.");
    } catch (error) {
      setEnabled(!next);
      toast.error(error instanceof Error ? error.message : "Couldn't update notifications.");
    } finally {
      setSavingSwitch(false);
    }
  }

  // Grouped by the reader's own day, which only the browser knows; the
  // server's pass draws one ungrouped list.
  const now = new Date();
  const groups: { label: DayGroup | null; rows: NotificationDto[] }[] = [];
  for (const n of items) {
    const label = isClient ? dayGroup(n.createdAt, now) : null;
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.rows.push(n);
    else groups.push({ label, rows: [n] });
  }

  const typeCounts = TYPE_ROWS.map((row) => ({
    ...row,
    count: summary.byType.find((t) => t.type === row.type)?.count ?? 0,
  }));
  const typeMax = Math.max(1, ...typeCounts.map((t) => t.count));
  const counts: Record<NotificationView, number> = summary.views;

  return (
    <div className="flex flex-col px-2">
      {/* Header row */}
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-foreground">Inbox</h1>
          <span className="rounded-full bg-[#EAF3FD] px-2.5 py-[3px] text-[12px] font-semibold tracking-[-0.01em] text-[#1F63B8] dark:bg-accent-tint dark:text-primary-ink">
            {summary.unread} unread
          </span>
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={markAllRead} disabled={summary.unread === 0} className={PILL_BUTTON}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="text-[#2F7EDA]" aria-hidden>
              <polyline points="20 6 9 17 4 12" />
            </svg>
            Mark all as read
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="Inbox options"
              className="flex size-[34px] items-center justify-center rounded-full border border-[#D2D6DB] bg-surface text-[16px] font-bold text-muted-foreground transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-border"
            >
              ⋯
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-48">
              <DropdownMenuItem onSelect={() => router.push("/profile")}>Notification preferences</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-4 flex items-center border-b border-[#EEF0F3] dark:border-border">
        <div role="tablist" aria-label="Show" className="flex items-center gap-6">
          {TABS.map((tab) => {
            const active = view === tab.view;
            return (
              <button
                key={tab.view}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => changeView(tab.view)}
                className={cn(
                  "-mb-px flex items-center gap-1.5 border-b-2 px-0.5 py-2.5 text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
                  active
                    ? "border-[#2F7EDA] font-semibold text-[#1F63B8] dark:text-primary-ink"
                    : "border-transparent font-medium text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
                {tab.view === "unread" ? (
                  <span className="rounded-full bg-[#EAF3FD] px-1.5 py-px text-[11px] font-semibold text-[#1F63B8] dark:bg-accent-tint dark:text-primary-ink">
                    {counts.unread}
                  </span>
                ) : (
                  <span className={cn("text-[12px]", active ? "font-semibold opacity-90" : "text-muted-foreground")}>
                    {counts[tab.view]}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
        {/* Notifications card */}
        <section aria-labelledby="inbox-list-title" className={cn(CARD, "overflow-hidden lg:col-span-2")}>
          <div className="flex items-center justify-between border-b border-[#EEF0F3] px-5 py-4 dark:border-border">
            <div className="flex items-baseline gap-2.5">
              <h2 id="inbox-list-title" className="text-[15px] font-semibold text-foreground">
                Notifications
              </h2>
              <span className="text-[13px] text-muted-foreground">
                {windowed || view === "unread" ? "Last 14 days" : "All time"}
              </span>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="Notifications options"
                className="rounded-md px-1.5 py-0.5 text-[16px] text-muted-foreground hover:bg-surface-sunken hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                ⋯
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-40">
                <DropdownMenuItem
                  onSelect={() => {
                    void load({ view, projectIds, windowed });
                    void loadSummary();
                  }}
                >
                  Refresh
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div aria-busy={loading || undefined} className={cn(loading && "opacity-60 transition-opacity")}>
            {items.length === 0 ? (
              <EmptyInbox onShowAll={view !== "all" || projectIds.length > 0 ? showAll : undefined} />
            ) : (
              groups.map((group, index) => (
                <div key={`${group.label ?? "all"}-${index}`}>
                  {group.label && (
                    <div className="bg-[#FAFAFB] px-4 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground dark:bg-surface-sunken">
                      {group.label}
                    </div>
                  )}
                  <ul>
                    {group.rows.map((n) => (
                      <InboxRow
                        key={n.id}
                        n={n}
                        time={isClient ? timeLabel(n.createdAt, now) : ""}
                        onOpen={() => void open(n)}
                        onMarkRead={() => void markRead(n)}
                      />
                    ))}
                  </ul>
                </div>
              ))
            )}
          </div>

          {items.length > 0 && view !== "unread" && (windowed || nextCursor) && (
            <div className="p-4 text-center">
              <button
                type="button"
                onClick={() => void loadOlder()}
                disabled={loading}
                className={cn("text-[13px] font-medium", LINK)}
              >
                Load older notifications
              </button>
            </div>
          )}
        </section>

        {/* Right column */}
        <div className="flex flex-col gap-4">
          <section aria-labelledby="inbox-projects-title" className={cn(CARD, "p-5")}>
            <div className="mb-3.5 flex items-center justify-between">
              <h3 id="inbox-projects-title" className="text-[14px] font-semibold text-foreground">
                Filter by project
              </h3>
              <button
                type="button"
                onClick={clearFilters}
                disabled={projectIds.length === 0}
                className={cn("text-[12px] font-medium disabled:cursor-default disabled:no-underline", LINK)}
              >
                Clear filters
              </button>
            </div>
            {summary.byProject.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">No project notifications in the last 14 days.</p>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {summary.byProject.map((p) => {
                  const checked = projectIds.includes(p.id);
                  return (
                    <li key={p.id}>
                      <label className="flex cursor-pointer select-none items-center justify-between">
                        <span className="flex min-w-0 items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleProject(p.id)}
                            className="size-4 cursor-pointer rounded accent-[#2F7EDA]"
                          />
                          <span
                            aria-hidden
                            className={cn(
                              "flex size-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold",
                              stableTint(p.key),
                            )}
                          >
                            {projectLetters(p.key)}
                          </span>
                          <span
                            className={cn(
                              "truncate text-[14px]",
                              checked ? "font-medium text-foreground" : "text-[#2E3440] dark:text-foreground-soft",
                            )}
                          >
                            {p.name}
                          </span>
                        </span>
                        <span className="text-[12px] font-medium text-muted-foreground">{p.count}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="inbox-types-title" className={cn(CARD, "p-5")}>
            <h3 id="inbox-types-title" className="mb-3.5 text-[14px] font-semibold text-foreground">
              By type
            </h3>
            <ul className="flex flex-col gap-3">
              {typeCounts.map((t) => (
                <li key={t.type}>
                  <div className="mb-[5px] flex items-center justify-between">
                    <span className="text-[13px] font-medium text-[#2E3440] dark:text-foreground-soft">{t.label}</span>
                    <span className="text-[12px] font-semibold text-foreground">{t.count}</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F1F3F5] dark:bg-surface-sunken" aria-hidden>
                    <div className={cn("h-full rounded-full", t.bar)} style={{ width: `${(t.count / typeMax) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="inbox-settings-title" className={cn(CARD, "p-5")}>
            <h3 id="inbox-settings-title" className="mb-3.5 text-[14px] font-semibold text-foreground">
              Notification settings
            </h3>
            <div className="flex flex-col gap-3.5">
              <div className="flex items-center justify-between">
                <span id="inbox-switch-label" className="text-[13px] font-medium text-[#2E3440] dark:text-foreground-soft">
                  In-app notifications
                </span>
                <Switch
                  checked={enabled}
                  onCheckedChange={(next) => void toggleNotifications(next)}
                  disabled={savingSwitch}
                  aria-labelledby="inbox-switch-label"
                />
              </div>
              <div className="mt-1 border-t border-[#EEF0F3] pt-2.5 dark:border-border">
                <Link href="/profile" className={cn("flex items-center gap-1 text-[13px] font-medium", LINK)}>
                  Open preferences →
                </Link>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function InboxRow({
  n,
  time,
  onOpen,
  onMarkRead,
}: {
  n: NotificationDto;
  time: string;
  onOpen: () => void;
  onMarkRead: () => void;
}) {
  const sub = secondLine(n);
  return (
    <li
      className={cn(
        "group flex h-16 items-center gap-3 border-b border-[#EEF0F3] px-4 transition-colors hover:bg-[#F5F6F8] focus-within:bg-[#F5F6F8] dark:border-border dark:hover:bg-surface-sunken dark:focus-within:bg-surface-sunken",
        n.isRead ? "bg-surface" : "bg-[#F8FBFF] dark:bg-accent-tint/40",
      )}
    >
      <span
        className={cn("size-2 shrink-0 rounded-full", n.isRead ? "" : "bg-[#2F7EDA]")}
        aria-hidden
      />
      <NotificationAvatar n={n} />
      <button
        type="button"
        onClick={onOpen}
        disabled={!n.link}
        className="min-w-0 flex-1 text-left focus-visible:outline-none disabled:cursor-default"
      >
        {!n.isRead && <span className="sr-only">Unread: </span>}
        <span
          className={cn(
            "block truncate text-[14px] text-foreground",
            n.isRead ? "font-normal" : "font-medium",
          )}
        >
          <NotificationSentence n={n} />
        </span>
        {sub && <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">{sub}</span>}
      </button>
      <span className="ml-2 whitespace-nowrap text-[12px] text-muted-foreground group-focus-within:hidden group-hover:hidden">
        {time}
      </span>
      {/* Stitch 04's hover actions; also shown while a row has focus, so a
          keyboard reaches them. */}
      <div className="ml-2 hidden items-center gap-2 group-focus-within:flex group-hover:flex">
        {!n.isRead && (
          <button
            type="button"
            onClick={onMarkRead}
            className="h-7 whitespace-nowrap rounded-full border border-[#D2D6DB] bg-surface px-2.5 text-[12px] font-medium text-[#2E3440] hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-border dark:text-foreground-soft"
          >
            Mark read
          </button>
        )}
        {n.link && (
          <button
            type="button"
            onClick={onOpen}
            tabIndex={-1}
            className="h-7 whitespace-nowrap rounded-full bg-action-stitch-diagonal px-3 text-[12px] font-semibold text-white shadow-[0_1px_3px_rgba(37,105,201,0.25)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            Open
          </button>
        )}
      </div>
    </li>
  );
}

function EmptyInbox({ onShowAll }: { onShowAll?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-[72px] text-center">
      <div className="flex size-16 items-center justify-center rounded-full bg-[#EAF3FD] text-[#2F7EDA] dark:bg-accent-tint dark:text-primary-ink" aria-hidden>
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
          <path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
          <polyline points="9 8 12 11 16 6" strokeWidth="2.2" />
        </svg>
      </div>
      <h3 className="mt-4 text-[16px] font-semibold text-foreground">You’re all caught up</h3>
      <p className="mt-1.5 max-w-[320px] text-[13px] leading-normal text-muted-foreground">
        New mentions, assignments and status changes will show up here.
      </p>
      {onShowAll && (
        <button
          type="button"
          onClick={onShowAll}
          className="mt-5 rounded-full border border-[#D0D5DD] bg-surface px-[18px] py-2 text-[13px] font-medium text-[#344054] transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:border-border dark:text-foreground-soft"
        >
          View all notifications
        </button>
      )}
    </div>
  );
}
