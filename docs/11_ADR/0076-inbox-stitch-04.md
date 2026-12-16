# ADR-0076: The Stitch 04 Inbox — issue and project on each notification

**Status:** Accepted (2026-12-16, under the approved plan: module 17)
**Date:** 2026-12-16
**Deciders:** Founders (Stitch 04, 04b, 04c approved 2026-12-13; plan row 17;
Arin chose "Add columns" on 2026-12-16)
**Amends:** 10_notifications (Database, API, UI), Database Design §2.12

## Context

The notifications page (`/notifications`, "Inbox" in the rail) is a plain
list of stored messages with an All | Unread switch. Stitch 04 redraws it as
an inbox: an "N unread" pill, All / Unread / Mentions / Assigned tabs with
counts, rows grouped Today / Yesterday / Earlier that name who did it, the
issue key and the issue's title, and a right column that filters by project
and counts by type. 04b is the bell's popover (latest six, "View all in
Inbox"); 04c is the empty Unread tab.

A notification row stores only `entityType`, `entityId` and a precomputed
`message` (BR-4). That is enough to draw a sentence, not to filter by
project: the list is keyset-paginated per user, so "this project's
notifications" cannot be a filter applied after the page is read, and
`entityId` is polymorphic (a timesheet, an issue).

## Decision

1. **Two nullable columns on `notifications`:** `issueId` (FK → issues) and
   `projectId` (FK → projects), filled when the row is written. Every issue
   notification today is written with `entityType = ISSUE` and the issue as
   `entityId`, so `notify` sets `issueId = entityId` and reads the issue's
   project in the same fan-out (one primary-key read per event, not per
   recipient). Timesheet notifications leave both null.
2. **Backfill in the migration:** `issueId = entityId` where `entityType =
   'ISSUE'` and the issue exists; `projectId` from that issue. A `COMMENT`
   or `SPRINT` entity is not written by any trigger today, so nothing else
   needs filling.
3. **Index `[userId, projectId, createdAt, id]`** for the project filter's
   keyset read; the existing `[userId, createdAt, id]` serves the rest.
4. **The list joins live for display only.** Each item carries the actor
   (from `createdBy`), the issue's key and title, and the project's name and
   key. The stored `message` stays the source of truth (BR-4): when the
   issue was deleted the row falls back to it. A project name is shown to
   someone who has since left the project: they already received the
   notification, and the name is not more than the key it already showed.
5. **Filters and counts.** `GET /notifications` takes `view` (all, unread,
   mentions, assigned), `projectId` (repeatable) and `since`. A new
   `GET /notifications/summary` returns, for the window, the count per tab,
   per type and per project, plus the all-time unread count. The page opens
   on the last 14 days, as Stitch's card says; "Load older notifications"
   drops the window and pages on. Unread is never windowed: an unread
   notification is something still to do.
6. **One real action per ⋯** (as Arin decided for Home, Backlog and Reports
   on 2026-12-16): the header ⋯ opens notification preferences (Profile);
   the card ⋯ refreshes the list.

## Left out

- Status pills in the row (UI-31): the row says "moved VWP-12 to In Review"
  in words, as 04b does.
- "Group by: Date" — date is the only grouping, so a control with one choice
  is not drawn (UI-69).
- Email digest and Mute weekends in the settings card: there is no email
  channel or quiet-hours rule (future scope, 10_notifications). The card
  keeps the one real switch, In-app notifications, and links to Profile.

## Consequences

- One migration, which runs on prod at the next push. Old rows are
  backfilled; a row whose issue was deleted keeps null and shows its message.
- Adding a new issue trigger needs nothing extra: `notify` fills the
  columns from the entity. A future non-issue entity with a project (a
  sprint) must fill `projectId` itself.
- The bell and the page read the same DTO, so the popover gets the same
  sentence and badge.
