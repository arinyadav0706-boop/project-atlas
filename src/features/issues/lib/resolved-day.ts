import { zonedDayString, type IsoDay } from "@/shared/lib/org-day";

/**
 * The day an issue was resolved on, on the organization's clock (BR-17,
 * ADR-0095) — the same day `completedFrom`/`completedTo` and Home's Completed
 * count it on, so "Resolved Dec 21" and the Completed filter never disagree.
 * Null while the issue is open.
 */
export function resolvedDay(resolvedAt: string | null | undefined, timeZone: string): IsoDay | null {
  if (!resolvedAt) return null;
  const at = new Date(resolvedAt);
  return Number.isNaN(at.getTime()) ? null : zonedDayString(timeZone, at);
}
