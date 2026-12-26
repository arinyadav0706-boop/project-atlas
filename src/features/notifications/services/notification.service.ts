import { NotificationRepository } from "@/features/notifications/repositories/notification.repository";
import { logSwallowed } from "@/shared/lib/swallowed";
import { IssueRepository } from "@/features/issues/repositories/issue.repository";
import { commentPermalink } from "@/features/comments/lib/permalink";
import type { Actor } from "@/shared/types/actor";
import type {
  NotificationDto,
  NotificationListDto,
  NotificationSummaryDto,
  NotificationTypeDto,
  NotificationEntityTypeDto,
} from "@/features/notifications/types/notification.types";
import type { NotificationListQuery } from "@/features/notifications/validation/notification.schemas";

// Notification generation + reads (ADR-0019). Trigger services call the typed
// helpers below right after their own successful write; this service owns all
// fan-out. Failures here must NEVER fail the user's action, so `notify` is
// best-effort (swallows its own errors).

const STATUS_LABELS: Record<string, string> = {
  TODO: "To Do",
  IN_PROGRESS: "In Progress",
  IN_REVIEW: "In Review",
  DONE: "Done",
};

function truncate(text: string, max = 60): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

// The one fact a row's sentence needs beyond the issue, cut from the stored
// message: the comment's words, the new status, or the finished blocker's key.
// Each pattern is the inverse of a template in this file, not a parse of user
// text; a message that doesn't match (an older wording) gets null and the row
// shows its message instead.
const DETAIL_PATTERN: Partial<Record<NotificationTypeDto, RegExp>> = {
  MENTIONED: /^You were mentioned on \S+: ([\s\S]+)$/,
  COMMENT_ADDED: /^New comment on \S+: ([\s\S]+)$/,
  STATUS_CHANGED: /^\S+ moved to (.+)$/,
  UNBLOCKED: /^(\S+) is done — /,
};

export function detailOf(type: NotificationTypeDto, message: string): string | null {
  return DETAIL_PATTERN[type]?.exec(message)?.[1] ?? null;
}

// BR-8: reviewers go to the list; the requester to their project once it
// exists, else to their own requests.
function projectRequestLink(type: NotificationTypeDto, projectId: string | null): string {
  if (type === "PROJECT_REQUESTED") return "/projects/requests?view=review";
  if (type === "PROJECT_REQUEST_APPROVED" && projectId) return `/projects/${projectId}`;
  return "/projects/requests?view=mine";
}

// Stitch 04's "Last 14 days" (ADR-0076, BR-7).
const INBOX_WINDOW_DAYS = 14;

function encodeCursor(row: { createdAt: Date; id: string }): string {
  return `${row.createdAt.toISOString()}__${row.id}`;
}

function decodeCursor(raw: string | undefined): { createdAt: Date; id: string } | null {
  if (!raw) return null;
  const [iso, id] = raw.split("__");
  if (!iso || !id) return null;
  const createdAt = new Date(iso);
  if (Number.isNaN(createdAt.getTime())) return null;
  return { createdAt, id };
}

// Core fan-out: dedupe recipients, drop the actor (never notify yourself),
// keep only those who accept notifications (BR-2), then one bounded createMany.
async function notify(
  actor: Actor,
  input: {
    recipientIds: (string | null | undefined)[];
    type: NotificationTypeDto;
    entityType: NotificationEntityTypeDto;
    entityId: string;
    message: string;
    // The comment that caused it, so the row opens the comment (ADR-0086).
    commentId?: string;
    /** A project the row is about when there is no issue (ADR-0090). */
    projectId?: string;
  },
): Promise<void> {
  try {
    const candidates = [...new Set(input.recipientIds)].filter(
      (id): id is string => Boolean(id) && id !== actor.userId,
    );
    // Bail before touching the database. `commentPosted` calls this twice — once
    // per type — and on most comments one of those two lists is empty.
    if (candidates.length === 0) return;
    const recipients = await NotificationRepository.enabledRecipients(candidates);
    if (recipients.length === 0) return;
    // Every issue trigger names the issue as its entity, so the Inbox's issue
    // and project come from it here, once per event (ADR-0076, BR-6).
    const issueId = input.entityType === "ISSUE" ? input.entityId : null;
    const projectId = issueId
      ? ((await IssueRepository.findProjectIdsByIds([issueId]))[0]?.projectId ?? null)
      : (input.projectId ?? null);
    await NotificationRepository.createMany(
      recipients.map((userId) => ({
        userId,
        type: input.type,
        entityType: input.entityType,
        entityId: input.entityId,
        message: input.message,
        createdBy: actor.userId,
        issueId: projectId ? issueId : null,
        projectId,
        commentId: input.commentId ?? null,
      })),
    );
  } catch (error) {
    // Best-effort (ADR-0019): a notification failure must not break the action.
    // Named and prefixed so a silent outage is greppable — this exact path ate
    // a broken enum insert for a whole commit (backlog DEP-7).
    logSwallowed(`notifications.fanOut(${input.type})`, error);
  }
}

export const NotificationService = {
  // --- Trigger helpers (called by issue/comment/component services) ---

  issueAssigned(
    actor: Actor,
    input: { issueId: string; issueKey: string; issueTitle: string; assigneeId: string | null },
  ) {
    if (!input.assigneeId) return Promise.resolve();
    return notify(actor, {
      recipientIds: [input.assigneeId],
      type: "ASSIGNED",
      entityType: "ISSUE",
      entityId: input.issueId,
      message: `You were assigned ${input.issueKey}: ${truncate(input.issueTitle)}`,
    });
  },

  /**
   * A comment was posted (or edited to name someone new) — ADR-0038 §3.
   *
   * Two audiences, and the precedence between them is the point: someone who is
   * both mentioned and a participant gets **one** notification, typed
   * `MENTIONED`. A mention is strictly more urgent than "there was activity",
   * and two rows for one comment is the behaviour that makes people switch
   * notifications off.
   *
   * No cap on `mentionedIds` (ADR-0038 §2) — the fan-out is one batched insert
   * per type, and mutations are rate limited upstream.
   */
  async commentPosted(
    actor: Actor,
    input: {
      issueId: string;
      issueKey: string;
      commentId: string;
      preview: string;
      mentionedIds: string[];
      participantIds: (string | null | undefined)[];
    },
  ): Promise<void> {
    const mentioned = new Set(input.mentionedIds);

    await notify(actor, {
      recipientIds: input.mentionedIds,
      type: "MENTIONED",
      entityType: "ISSUE",
      entityId: input.issueId,
      message: `You were mentioned on ${input.issueKey}: ${input.preview}`,
      commentId: input.commentId,
    });

    // Everyone else with a stake in the thread. Filtered before `notify` so the
    // mentioned are excluded by identity, not by luck of ordering.
    const others = input.participantIds.filter(
      (id): id is string => typeof id === "string" && id.length > 0 && !mentioned.has(id),
    );
    await notify(actor, {
      recipientIds: others,
      type: "COMMENT_ADDED",
      entityType: "ISSUE",
      entityId: input.issueId,
      message: `New comment on ${input.issueKey}: ${input.preview}`,
      commentId: input.commentId,
    });
  },

  issueStatusChanged(
    actor: Actor,
    input: {
      issueId: string;
      issueKey: string;
      status: string;
      recipientIds: (string | null | undefined)[];
    },
  ) {
    return notify(actor, {
      recipientIds: input.recipientIds,
      type: "STATUS_CHANGED",
      entityType: "ISSUE",
      entityId: input.issueId,
      message: `${input.issueKey} moved to ${STATUS_LABELS[input.status] ?? input.status}`,
    });
  },

  /**
   * A blocker finished, so this issue can start (ADR-0046 §6, BR-9).
   *
   * Its own type rather than a STATUS_CHANGED about the blocker: the recipient
   * does not care that VWP-12 moved, they care that THEIR issue is now free.
   * The entity is the unblocked issue, so the bell links where the reader wants
   * to go — their work, not somebody else's.
   */
  issueUnblocked(
    actor: Actor,
    input: {
      issueId: string;
      issueKey: string;
      issueTitle: string;
      blockerKey: string;
      recipientIds: (string | null | undefined)[];
    },
  ) {
    return notify(actor, {
      recipientIds: input.recipientIds,
      type: "UNBLOCKED",
      entityType: "ISSUE",
      entityId: input.issueId,
      message: `${input.blockerKey} is done — ${input.issueKey} is no longer blocked: ${truncate(input.issueTitle)}`,
    });
  },

  /**
   * An automation rule's `NOTIFY` action (ADR-0050).
   *
   * The message names the rule, because "VWP-12 needs attention" from nobody in
   * particular is the notification people learn to ignore. Its own type, so the
   * bell can say an automation sent this rather than implying a colleague did.
   */
  automationNotified(
    actor: Actor,
    input: {
      issueId: string;
      issueKey: string;
      ruleName: string;
      recipientIds: (string | null | undefined)[];
    },
  ) {
    return notify(actor, {
      recipientIds: input.recipientIds,
      type: "AUTOMATION",
      entityType: "ISSUE",
      entityId: input.issueId,
      message: `${input.issueKey} — flagged by the rule "${truncate(input.ruleName, 40)}"`,
    });
  },

  // --- Timesheets (ADR-0059, 37_timesheets BR-35) ---

  timesheetSubmitted(
    actor: Actor,
    input: { timesheetId: string; approverIds: string[]; ownerName: string; periodLabel: string },
  ) {
    return notify(actor, {
      recipientIds: input.approverIds,
      type: "TIMESHEET_SUBMITTED",
      entityType: "TIMESHEET",
      entityId: input.timesheetId,
      message: `${input.ownerName} submitted their timesheet for ${input.periodLabel}`,
    });
  },

  /**
   * The owner recalled a week (37 BR-25a, ADR-0086): its pending slots were
   * skipped, so those approvers hear why it left their inbox.
   */
  timesheetRecalled(
    actor: Actor,
    input: { timesheetId: string; approverIds: string[]; ownerName: string; periodLabel: string },
  ) {
    return notify(actor, {
      recipientIds: input.approverIds,
      type: "TIMESHEET_RECALLED",
      entityType: "TIMESHEET",
      entityId: input.timesheetId,
      message: `${input.ownerName} recalled their timesheet for ${input.periodLabel}`,
    });
  },

  timesheetReturned(
    actor: Actor,
    input: { timesheetId: string; ownerId: string; approverName: string; periodLabel: string; lineCount: number },
  ) {
    const lines = input.lineCount === 1 ? "1 line" : `${input.lineCount} lines`;
    return notify(actor, {
      recipientIds: [input.ownerId],
      type: "TIMESHEET_RETURNED",
      entityType: "TIMESHEET",
      entityId: input.timesheetId,
      message: `${input.approverName} returned ${lines} of your timesheet for ${input.periodLabel}`,
    });
  },

  timesheetApproved(actor: Actor, input: { timesheetId: string; ownerId: string; periodLabel: string }) {
    return notify(actor, {
      recipientIds: [input.ownerId],
      type: "TIMESHEET_APPROVED",
      entityType: "TIMESHEET",
      entityId: input.timesheetId,
      message: `Your timesheet for ${input.periodLabel} was approved`,
    });
  },

  timesheetUnlocked(
    actor: Actor,
    input: { timesheetId: string; ownerId: string; adminName: string; periodLabel: string; reason: string },
  ) {
    return notify(actor, {
      recipientIds: [input.ownerId],
      type: "TIMESHEET_UNLOCKED",
      entityType: "TIMESHEET",
      entityId: input.timesheetId,
      message: `${input.adminName} unlocked your timesheet for ${input.periodLabel}: ${truncate(input.reason, 80)}`,
    });
  },

  workLogRemoved(
    actor: Actor,
    input: { issueId: string; issueKey: string; authorId: string; leadName: string; minutes: number; workDate: string },
  ) {
    const h = Math.floor(input.minutes / 60);
    const m = input.minutes % 60;
    const duration = [h ? `${h}h` : "", m ? `${m}m` : ""].filter(Boolean).join(" ") || "0m";
    return notify(actor, {
      recipientIds: [input.authorId],
      type: "WORKLOG_REMOVED",
      entityType: "ISSUE",
      entityId: input.issueId,
      message: `${input.leadName} removed ${duration} you logged on ${input.issueKey} (${input.workDate})`,
    });
  },

  // --- Project requests (ADR-0090, BR-8) ---

  projectRequested(
    actor: Actor,
    input: { requestId: string; reviewerIds: string[]; requesterName: string; projectName: string },
  ) {
    return notify(actor, {
      recipientIds: input.reviewerIds,
      type: "PROJECT_REQUESTED",
      entityType: "PROJECT_REQUEST",
      entityId: input.requestId,
      message: `${input.requesterName} asked for a project: ${truncate(input.projectName)}`,
    });
  },

  projectRequestApproved(
    actor: Actor,
    input: {
      requestId: string;
      requesterId: string;
      reviewerName: string;
      projectId: string;
      projectKey: string;
      projectName: string;
    },
  ) {
    return notify(actor, {
      recipientIds: [input.requesterId],
      type: "PROJECT_REQUEST_APPROVED",
      entityType: "PROJECT_REQUEST",
      entityId: input.requestId,
      projectId: input.projectId,
      message: `${input.reviewerName} approved your project request: ${truncate(input.projectName)} (${input.projectKey}). You're its lead.`,
    });
  },

  projectRequestDeclined(
    actor: Actor,
    input: { requestId: string; requesterId: string; reviewerName: string; projectName: string; reason: string | null },
  ) {
    const why = input.reason ? `: ${truncate(input.reason, 80)}` : "";
    return notify(actor, {
      recipientIds: [input.requesterId],
      type: "PROJECT_REQUEST_DECLINED",
      entityType: "PROJECT_REQUEST",
      entityId: input.requestId,
      message: `${input.reviewerName} declined your project request: ${truncate(input.projectName)}${why}`,
    });
  },

  // --- Reads (the bell + notifications page) ---

  async list(
    actor: Actor,
    options: Partial<NotificationListQuery> = {},
  ): Promise<NotificationListDto> {
    const cursor = decodeCursor(options.cursor);
    const take = options.take ?? 20;
    const rows = await NotificationRepository.listByUser(actor.userId, cursor, take, {
      view: options.view ?? "all",
      projectIds: options.projectIds ?? [],
      since: options.since ? new Date(options.since) : undefined,
    });

    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    const nextCursor = hasMore ? encodeCursor(page[page.length - 1]!) : null;

    const actorIds = [...new Set(page.map((r) => r.createdBy).filter((id): id is string => Boolean(id)))];
    const [unreadCount, actors] = await Promise.all([
      NotificationRepository.unreadCount(actor.userId),
      NotificationRepository.actorsByIds(actorIds),
    ]);
    const actorById = new Map(actors.map((a) => [a.id, a]));

    const items = page.map((r): NotificationDto => {
      // A deleted issue keeps its row but loses its link (BR-6).
      const issue = r.issue && !r.issue.deletedAt ? r.issue : null;
      // A deleted comment, or a row older than ADR-0086, opens the issue.
      const comment = r.comment && !r.comment.deletedAt ? r.comment : null;
      return {
        id: r.id,
        type: r.type,
        entityType: r.entityType,
        entityId: r.entityId,
        message: r.message,
        isRead: r.isRead,
        createdAt: r.createdAt.toISOString(),
        link:
          r.entityType === "TIMESHEET"
            ? `/timesheets?timesheet=${r.entityId}`
            : r.entityType === "PROJECT_REQUEST"
              ? projectRequestLink(r.type, r.project?.id ?? null)
              : issue
                ? comment
                  ? commentPermalink(issue.projectId, issue.id, comment)
                  : `/projects/${issue.projectId}/issues/${issue.id}`
                : null,
        actor: r.createdBy ? (actorById.get(r.createdBy) ?? null) : null,
        issue: issue ? { id: issue.id, key: issue.key, title: issue.title } : null,
        project: r.project,
        detail: detailOf(r.type, r.message),
      };
    });

    return { items, nextCursor, unreadCount };
  },

  /** Start of the Inbox's opening window, the last 14 days (BR-7). */
  inboxSince(now: Date = new Date()): string {
    return new Date(now.getTime() - INBOX_WINDOW_DAYS * 86_400_000).toISOString();
  },

  async summary(actor: Actor, since?: string): Promise<NotificationSummaryDto> {
    const [unread, counts] = await Promise.all([
      NotificationRepository.unreadCount(actor.userId),
      NotificationRepository.summary(actor.userId, since ? new Date(since) : undefined),
    ]);
    const of = (type: NotificationTypeDto) =>
      counts.byType.find((r) => r.type === type)?.count ?? 0;
    return {
      unread,
      views: {
        all: counts.byType.reduce((sum, r) => sum + r.count, 0),
        unread,
        mentions: of("MENTIONED"),
        assigned: of("ASSIGNED"),
      },
      byType: counts.byType,
      byProject: counts.byProject.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    };
  },

  unreadCount(actor: Actor): Promise<number> {
    return NotificationRepository.unreadCount(actor.userId);
  },

  // Idempotent; scoped to the owner (a non-owned/again id is a silent no-op).
  async markRead(actor: Actor, notificationId: string): Promise<void> {
    await NotificationRepository.markRead(notificationId, actor.userId);
  },

  async markAllRead(actor: Actor): Promise<void> {
    await NotificationRepository.markAllRead(actor.userId);
  },
};
