import type { ApiScope, DeveloperSettingsDto } from "@/features/public-api/types/public-api.types";

// How the Developer page (Stitch 26, ADR-0082) writes times and counts. `now`
// is a parameter so the page reads one clock, computed only in the browser.

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "Oct 2", or "Oct 2 2025" when it isn't this year. */
function shortDate(at: Date, now: Date): string {
  const year = at.getFullYear() === now.getFullYear() ? "" : ` ${at.getFullYear()}`;
  return `${MONTH[at.getMonth()]} ${at.getDate()}${year}`;
}

/** Last used / a delivery's When: "just now", "12m ago", "2h ago", "9d ago", "Oct 2". */
export function ago(iso: string, now: Date): string {
  const at = new Date(iso);
  const seconds = Math.max(0, (now.getTime() - at.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return shortDate(at, now);
}

/** An expiry, always with its year: "Feb 15 2027". */
export function fullDate(iso: string): string {
  const at = new Date(iso);
  return `${MONTH[at.getMonth()]} ${at.getDate()} ${at.getFullYear()}`;
}

/** A clock time: "10:45". */
export function clock(iso: string): string {
  const at = new Date(iso);
  return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

/** A delivery's Created: "Today 07:31", "Yesterday 18:02", "Nov 12 09:15". */
export function stamp(iso: string, now: Date): string {
  const at = new Date(iso);
  const days = Math.round((startOfDay(now) - startOfDay(at)) / 86_400_000);
  const day = days === 0 ? "Today" : days === 1 ? "Yesterday" : shortDate(at, now);
  return `${day} ${clock(iso)}`;
}

/** Past its expiry: it no longer authenticates, so it is neither active nor revocable (S-17). */
export function isExpired(token: { expiresAt: string | null }, now: Date | null): boolean {
  return token.expiresAt !== null && now !== null && new Date(token.expiresAt).getTime() <= now.getTime();
}

export interface DeveloperCounts {
  /** Neither revoked nor expired — what the 20-token cap counts. */
  activeTokens: number;
  webhooks: number;
  /** Webhooks switched off automatically after repeated failures (BR-10). */
  needsAttention: number;
}

export function developerCounts(data: DeveloperSettingsDto, now: Date | null): DeveloperCounts {
  return {
    activeTokens: data.tokens.filter((t) => t.revokedAt === null && !isExpired(t, now)).length,
    webhooks: data.webhooks.length,
    needsAttention: data.webhooks.filter((w) => !w.active && w.disabledReason !== null).length,
  };
}

export type ScopeTone = "read" | "write" | "manage";

/** Stitch 26 tints scopes by what they risk: reads blue, writes orange, webhooks violet. */
export function scopeTone(scope: ApiScope): ScopeTone {
  if (scope === "webhooks:manage") return "manage";
  return scope.endsWith(":write") ? "write" : "read";
}
