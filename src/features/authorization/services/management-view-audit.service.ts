import type { Actor } from "@/shared/types/actor";
import { AuditAction } from "@/features/admin/audit/audit-actions";
import { AuditLogService } from "@/features/admin/services/audit-log.service";

// Management reads are audited (ADR-0032, V2 §1; ADR-0096 §4): when someone
// opens ANOTHER person's work because the people-visibility rule lets them —
// as their manager or as an org-wide viewer — the trail says who looked at
// whom, where, and on which day.
//
// Once per viewer, person, surface and UTC day. A manager paging through a
// report's issues or flicking between weeks would otherwise write a row per
// request and bury every other event in the log. UTC rather than the org's
// zone because the day here only bounds the rate; the row keeps its own
// timestamp. Two simultaneous first opens can both write — a rare duplicate
// is cheaper than a lock on every read.

/** Where the work was opened. Stored in the row's afterData. */
export type ManagementSurface = "WORKLOAD" | "TIMESHEET" | "TIME_REPORT" | "ISSUES";

function startOfUtcDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export const ManagementViewAudit = {
  /**
   * Record that `actor` opened `subjectUserId`'s work on `surface`. Opening
   * your own work is not a management read and writes nothing. Awaited by
   * callers, so a read the trail could not record fails rather than going
   * unseen — the same posture as the time export's row.
   */
  async record(
    actor: Actor,
    subjectUserId: string,
    surface: ManagementSurface,
    detail: Record<string, string> = {},
    now: Date = new Date(),
  ): Promise<void> {
    if (subjectUserId === actor.userId) return;
    const seen = await AuditLogService.existsSince({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.MANAGEMENT_VIEW,
      entityType: "User",
      entityId: subjectUserId,
      since: startOfUtcDay(now),
      afterKey: { path: "surface", equals: surface },
    });
    if (seen) return;
    await AuditLogService.record({
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action: AuditAction.MANAGEMENT_VIEW,
      entityType: "User",
      entityId: subjectUserId,
      afterData: { ...detail, surface },
    });
  },
};
