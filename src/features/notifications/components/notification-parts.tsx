"use client";

import { cn } from "@/shared/lib/utils";
import { initialsOf, stableTint } from "@/shared/lib/stable-colour";
import type {
  NotificationDto,
  NotificationTypeDto,
} from "@/features/notifications/types/notification.types";

// The pieces of a Stitch 04 notification row, shared by the Inbox page and the
// bell's popover (04b) so both say the same thing the same way (ADR-0076).

// Stitch 04's badge glyphs, 10px white strokes on the type's colour.
const GLYPH = {
  person: (
    <>
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </>
  ),
  arrows: (
    <>
      <polyline points="17 1 21 5 17 9" />
      <path d="M3 11V9a4 4 0 0 1 4-4h14" />
      <polyline points="7 23 3 19 7 15" />
      <path d="M21 13v2a4 4 0 0 1-4 4H3" />
    </>
  ),
  bubble: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  check: <polyline points="20 6 9 17 4 12" />,
} as const;

// The type's badge. Decorative: the sentence beside it says the same in words,
// so the glyph needs no contrast of its own (WCAG 1.4.11 covers what is needed
// to understand the content).
const BADGE: Partial<Record<NotificationTypeDto, { bg: string; glyph?: keyof typeof GLYPH; width?: number }>> = {
  ASSIGNED: { bg: "bg-[#2F7EDA]", glyph: "person", width: 2.5 },
  MENTIONED: { bg: "bg-[#7950F2]" },
  STATUS_CHANGED: { bg: "bg-[#F76707]", glyph: "arrows", width: 3 },
  COMMENT_ADDED: { bg: "bg-[#15AABF]", glyph: "bubble", width: 2.5 },
  UNBLOCKED: { bg: "bg-[#40C057]", glyph: "check", width: 3 },
};

/** Labels for the By type card, in Stitch 04's order. */
export const TYPE_ROWS: { type: NotificationTypeDto; label: string; bar: string }[] = [
  { type: "ASSIGNED", label: "Assigned", bar: "bg-[#2F7EDA]" },
  { type: "MENTIONED", label: "Mentions", bar: "bg-[#7950F2]" },
  { type: "STATUS_CHANGED", label: "Status changes", bar: "bg-[#F76707]" },
  { type: "COMMENT_ADDED", label: "Comments", bar: "bg-[#15AABF]" },
  { type: "UNBLOCKED", label: "Unblocked", bar: "bg-[#40C057]" },
];

export function NotificationAvatar({ n }: { n: NotificationDto }) {
  const badge = BADGE[n.type];
  // No person to show: Stitch 04's green system tile (a briefcase) for an
  // unblocked issue, and a plain tile for a row with no actor.
  const system = n.type === "UNBLOCKED" || !n.actor;
  return (
    <div className="relative size-8 shrink-0" aria-hidden>
      {system ? (
        <div
          className={cn(
            "flex size-8 items-center justify-center rounded-lg",
            n.type === "UNBLOCKED"
              ? "bg-[#EBFBEE] text-[#2B8A3E] dark:bg-[color-mix(in_srgb,#40C057_16%,transparent)] dark:text-[#69DB7C]"
              : "bg-surface-sunken text-muted-foreground",
          )}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
            <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
          </svg>
        </div>
      ) : n.actor?.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- a user's own photo URL, any host
        <img src={n.actor.avatarUrl} alt="" className="size-8 rounded-full object-cover" />
      ) : (
        <div
          className={cn(
            "flex size-8 items-center justify-center rounded-full text-[12px] font-semibold",
            stableTint(n.actor?.name ?? "?"),
          )}
        >
          {initialsOf(n.actor?.name ?? "?")}
        </div>
      )}
      {badge && (
        <div
          className={cn(
            "absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full border-[1.5px] border-surface text-[10px] font-bold text-white",
            badge.bg,
          )}
        >
          {badge.glyph ? (
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={badge.width} strokeLinecap="round" strokeLinejoin="round">
              {GLYPH[badge.glyph]}
            </svg>
          ) : (
            "@"
          )}
        </div>
      )}
    </div>
  );
}

/** Stitch 04's `.key-badge`: JetBrains Mono on a pale blue. */
export function KeyBadge({ children, small = false }: { children: React.ReactNode; small?: boolean }) {
  return (
    <span
      className={cn(
        "inline-block rounded font-mono font-medium tracking-[-0.01em] text-[#1F63B8] dark:text-primary-ink",
        small
          ? "text-[11.5px] font-semibold"
          : "bg-[#EEF4FC] px-1.5 py-px text-[12px] dark:bg-accent-tint",
      )}
    >
      {children}
    </span>
  );
}

/**
 * "Priya Sharma mentioned you in VWP-12". Falls back to the stored message
 * (BR-4) when the issue is gone or the type has no sentence of its own.
 */
export function NotificationSentence({ n, small = false }: { n: NotificationDto; small?: boolean }) {
  const key = n.issue ? <KeyBadge small={small}>{n.issue.key}</KeyBadge> : null;
  const who = n.actor ? <strong className="font-semibold">{n.actor.name}</strong> : null;
  if (key && n.type === "UNBLOCKED" && n.detail) {
    return (
      <>
        <KeyBadge small={small}>{n.detail}</KeyBadge> is done — {key} is unblocked
      </>
    );
  }
  if (key && who) {
    switch (n.type) {
      case "ASSIGNED":
        return <>{who} assigned {key} to you</>;
      case "MENTIONED":
        return <>{who} mentioned you in {key}</>;
      case "COMMENT_ADDED":
        return <>{who} commented on {key}</>;
      case "STATUS_CHANGED":
        if (n.detail) return <>{who} moved {key} to {n.detail}</>;
        break;
    }
  }
  return <>{n.message}</>;
}

/** The grey second line: the issue's title, and the comment's words. */
export function secondLine(n: NotificationDto): string | null {
  if (!n.issue) return null;
  const quoted = n.type === "MENTIONED" || n.type === "COMMENT_ADDED";
  return quoted && n.detail ? `${n.issue.title} — “${n.detail}”` : n.issue.title;
}

/**
 * The project tile's two letters. Stitch 04 draws a name's initials ("DS" for
 * Design System); names here share words ("VERUS Web Platform", "VERUS Data
 * Platform" are both "VP"), so the tile takes the project's key, which is unique.
 */
export function projectLetters(key: string): string {
  return key.slice(0, 2).toUpperCase() || "?";
}

// --- Days and times, in the reader's own timezone (so client only) ---

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

const DAY = 86_400_000;

export type DayGroup = "Today" | "Yesterday" | "Earlier this week" | "Earlier";

export function dayGroup(iso: string, now: Date): DayGroup {
  const at = new Date(iso);
  const today = startOfDay(now);
  const day = startOfDay(at);
  if (day >= today) return "Today";
  if (day >= today - DAY) return "Yesterday";
  // The week starts on Monday, as the Timesheets week does.
  const sinceMonday = (now.getDay() + 6) % 7;
  return day >= today - sinceMonday * DAY ? "Earlier this week" : "Earlier";
}

/**
 * "12m", "2h", "Yesterday 6:10 PM", "Tue", "Dec 3" — Stitch 04's times. The
 * bell's popover (04b) says just "Yesterday" (`short`).
 */
export function timeLabel(iso: string, now: Date, short = false): string {
  const at = new Date(iso);
  const group = dayGroup(iso, now);
  if (group === "Today") {
    const mins = Math.max(0, Math.floor((now.getTime() - at.getTime()) / 60_000));
    if (mins < 1) return "now";
    return mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h`;
  }
  const clock = at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (group === "Yesterday") return short ? "Yesterday" : `Yesterday ${clock}`;
  if (group === "Earlier this week") return at.toLocaleDateString("en-US", { weekday: "short" });
  return at.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}
