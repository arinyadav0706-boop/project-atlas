// DTOs returned to the client — never the raw Prisma model.

/**
 * Every notification type, as a runtime list.
 *
 * A `const` array with the union derived from it, rather than a hand-written
 * union: this list is what an integration test compares against the Postgres
 * enum, and a type alone cannot be iterated at runtime. Adding a value in one
 * place and forgetting the other is precisely the failure that shipped
 * `UNBLOCKED` dead (backlog DEP-7).
 */
export const NOTIFICATION_TYPES = [
  "ASSIGNED",
  "MENTIONED",
  "STATUS_CHANGED",
  "COMMENT_ADDED",
  /** A blocker finished and this issue can start (ADR-0046 §6). */
  "UNBLOCKED",
  /** An automation rule's `NOTIFY` action (ADR-0050). */
  "AUTOMATION",
  // Timesheets (ADR-0059, 37_timesheets BR-35).
  "TIMESHEET_SUBMITTED",
  "TIMESHEET_RETURNED",
  "TIMESHEET_APPROVED",
  "TIMESHEET_UNLOCKED",
  /** A project LEAD removed your time from a DRAFT week (ADR-0059 Q8). */
  "WORKLOG_REMOVED",
  /** The owner recalled a week you were asked to approve (ADR-0086). */
  "TIMESHEET_RECALLED",
  // Project requests (ADR-0090, 10_notifications BR-10).
  "PROJECT_REQUESTED",
  "PROJECT_REQUEST_APPROVED",
  "PROJECT_REQUEST_DECLINED",
] as const;

export type NotificationTypeDto = (typeof NOTIFICATION_TYPES)[number];

export type NotificationEntityTypeDto = "ISSUE" | "COMMENT" | "SPRINT" | "TIMESHEET" | "PROJECT_REQUEST";

export interface NotificationDto {
  id: string;
  type: NotificationTypeDto;
  entityType: NotificationEntityTypeDto;
  entityId: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  // Resolved server-side where possible: a mention or comment opens the
  // comment (ADR-0086), any other issue row the issue's page. Null when the target can't be located (e.g. deleted) — the row
  // still renders, just isn't clickable.
  link: string | null;
  // For the Inbox's sentence (ADR-0076). Display only: `message` stays the
  // source of truth (BR-4) and is what a row shows when these are null.
  actor: { id: string; name: string; avatarUrl: string | null } | null;
  // Null for timesheets and for an issue deleted since.
  issue: { id: string; key: string; title: string } | null;
  project: { id: string; key: string; name: string } | null;
  // What the sentence needs beyond the issue: the comment's words (MENTIONED,
  // COMMENT_ADDED), the new status (STATUS_CHANGED) or the blocker's key
  // (UNBLOCKED). Null otherwise.
  detail: string | null;
}

/** The Inbox's counts for one window (ADR-0076, BR-7). */
export interface NotificationSummaryDto {
  // Every unread notification, whatever the window.
  unread: number;
  views: { all: number; unread: number; mentions: number; assigned: number };
  byType: { type: NotificationTypeDto; count: number }[];
  byProject: { id: string; key: string; name: string; count: number }[];
}

export interface NotificationListDto {
  items: NotificationDto[];
  // Keyset cursor for "load more"; null on the last page.
  nextCursor: string | null;
  unreadCount: number;
}
