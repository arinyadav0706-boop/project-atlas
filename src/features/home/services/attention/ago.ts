import { relativeTime } from "@/shared/lib/relative-time";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// Attention rows show "12m", "3h", "1d" (Stitch 02): the activity feed's
// wording without "ago", so the two never describe a moment differently.
// Past a week relativeTime falls back to the server's locale date
// ("12/6/2026"); the row's narrow time column reads "6 Dec" instead.
export function shortAgo(at: Date, now: number): string {
  if (now - at.getTime() >= WEEK_MS) {
    return at.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  }
  return relativeTime(at.toISOString(), now).replace(/ ago$/, "");
}
