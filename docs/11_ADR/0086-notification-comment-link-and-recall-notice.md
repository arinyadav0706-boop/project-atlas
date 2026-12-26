# ADR-0086: Notifications open the comment, and a recalled week tells its approvers

**Status:** Accepted (2026-12-26). Founder approved both schema changes ("I give
you go ahead for all this").
**Date:** 2026-12-26
**Deciders:** Founders (Arin, 2026-12-26)
**Amends:** ADR-0076 (the Inbox row's link), ADR-0059 §6.3 / 37 BR-35 (who is
notified, now including on recall), 37 BR-25a ("no notification is sent yet").
**Implements:** backlog UX-14 (audit H-9) and the deferred part of UX-22.
Migration `20261227100000_notification_comment_and_recall`.

## Context

1. **H-9 / UX-14.** Home's attention mentions open the comment itself, through
   `commentPermalink` (`src/features/comments/lib/permalink.ts`): a root opens
   `/projects/{p}/issues/{i}/comments/{c}`, a reply opens its root's thread at
   the reply (`…/comments/{root}#comment-{reply}`, ADR-0038 §4). The Inbox and
   the bell could not: a `notifications` row stored only the issue
   (ADR-0076), so a mention or comment row opened the top of the issue and the
   reader had to hunt for the comment.
2. **Recall (37 BR-25a, UX-22).** Recalling a submitted week marks the round's
   pending approval slots SKIPPED and the week silently leaves those
   approvers' inboxes. An approver who was told "Ana submitted…" and then
   finds nothing to approve has no way to know why. UX-22 deferred the notice
   because it needs a new `NotificationType` value.

## Decision

Add a nullable `notifications.commentId` (FK → `comments`, ON DELETE SET NULL)
written by the comment notifiers, so mention and comment rows link to the
comment's permalink; and add `NotificationType.TIMESHEET_RECALLED`, sent on
recall to the holders of the slots it skipped.

### 1. `notifications.commentId`

- `NotificationService.commentPosted` is the only comment-caused notifier: it
  writes `MENTIONED` and `COMMENT_ADDED` for a new comment (and an automation's
  `ADD_COMMENT`, which posts through `CommentService.create`), and `MENTIONED`
  for an edit that names someone new. Each row records the comment.
- `GET /notifications` builds `link` with the same `commentPermalink` Home
  uses, never a second format. The read joins the comment by primary key
  (`id`, `parentCommentId`, `deletedAt`).
- Falls back to the issue's page when the row has no comment (every other
  type, and every row written before this migration) or the comment has since
  been deleted. A deleted issue still drops the link (10 BR-6).
- **Not backfilled.** An old row's message holds only an 80-character
  preview; matching it back to a comment could pick the wrong one. Older rows
  keep linking to the issue, as the task allowed.
- No index: nothing looks notifications up by comment, and comments are
  soft-deleted, so the FK's SET NULL only matters for a manual purge.
- `entityType` stays `ISSUE` for these rows. The Inbox's project filter and
  counts key on the issue (ADR-0076), and the comment is a refinement of the
  link, not a different subject.
- The `NotificationDto` shape is unchanged; only what `link` points at moves.

### 2. `TIMESHEET_RECALLED`

- **Who:** the holders of the slots the recall skipped, which are the round's
  slots still PENDING. The repository returns them from the same
  `UPDATE … RETURNING` that skips them, so a slot approved concurrently (a
  non-final approval moves no version) is never named. A slot an admin holds
  as a stand-in tells every org admin, the same rule submit uses (ADR-0059
  §6.3, now one helper, `slotAudience`, for both). Never the owner (the actor),
  and only people with notifications on who are active (10 BR-2, BR-5).
- **Who not:** approvers who already decided this round. Their decision stays
  in history and they have nothing to do until the week comes back. The
  resubmission notifies them as usual.
- **Copy:** `"{owner} recalled their timesheet for {period}"`, in the voice of
  `TIMESHEET_SUBMITTED` ("… submitted their timesheet for …"), with the same
  fixed period label.
- **Link:** `/timesheets?timesheet={id}`, like every timesheet notification.
  A skipped slot's holder still passes `requireViewer` (`isApproverOf` counts
  any slot, skipped included), and an admin stand-in has `VIEW_TIME_REPORTS`.
  So the link opens the week read-only, now a draft, and does not 404.
- No per-type preferences exist (10 Future Scope); the one global switch is
  honoured at write time like every other type.

## Alternatives Considered

| Option | Rejected because |
|---|---|
| `entityType = COMMENT`, `entityId = commentId` instead of a new column | Breaks ADR-0076's invariant that issue rows carry the issue as entity; the project filter, counts and "issue deleted" fallback would each need a second path. |
| Parse the comment id out of the message, or backfill old rows by matching the preview | Messages hold a truncated preview, not an id; a match could open the wrong comment. |
| Store the finished permalink string on the row | A second format to keep in step with `commentPermalink`, and it would keep pointing at a deleted comment. |
| Recall notifies every approver of the round, decided ones too | Asks people who already approved to act when there is nothing to act on; the resubmission tells them. |
| Recall reuses `TIMESHEET_SUBMITTED` or `TIMESHEET_RETURNED` | Wrong meaning in the Inbox's counts by type, and a returned week is the approver's act, not the owner's. |

## Consequences

- Positive: Inbox and bell mention/comment rows land on the comment, and
  replies land inside their thread, exactly as Home's mentions do. Approvers
  learn why a week left their inbox.
- Negative / trade-offs accepted: rows written before this migration still
  open the issue. One more enum value to keep in step across Prisma, the
  `NOTIFICATION_TYPES` list (checked against Postgres by an integration test)
  and OpenAPI.
- Follow-up actions required: none. The Inbox shows the stored message for
  `TIMESHEET_RECALLED`, as for every timesheet type. It has no badge or
  "By type" row of its own, like the other timesheet types (UI-69 territory).
