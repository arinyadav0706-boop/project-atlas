# Module: Notifications

**Status:** v2.4 (comment links and recall notice, ADR-0086; project requests, ADR-0090) · **Owner:** Founding CTO · **Last Updated:** 2026-12-27

## Overview

In-app notifications for the events a user cares about. V1 is in-app only
— no email digest/push (V2 scope). Delivery architecture: **ADR-0019**
(synchronous fan-out at the call site, precomputed per-recipient rows,
pull-based bell; a future outbox/bus seam behind `NotificationService`).

**MVP triggers built:** `ASSIGNED` (issue create/update + component
owner auto-assign), `COMMENT_ADDED`, `STATUS_CHANGED` → each fans out to the
issue's **assignee + reporter** (actor excluded, `notificationsEnabled`
honored). **Deferred (ADR-0019, backlog):** `MENTIONED` (needs comment
`@mention` parsing), commenter-participation recipients, real-time push,
email digest, per-type preferences, explicit watch/follow.

## Business Rules

- BR-1 (PRD FR-5.1, revised 2026-12-15 by ADR-0063): an issue's
  **watchers** get its status changes and new comments. Participants (the
  reporter, the assignee and everyone who has commented) watch by default;
  anyone who can see the issue can watch it with the eye button, and anyone
  can unwatch, participants included. An unwatch outranks participation, so
  commenting again doesn't re-subscribe. A user is also notified when
  they're assigned an issue or `@mentioned` in a comment, whether or not
  they watch it.
- BR-5 (ADR-0063): the audience of an issue is participants plus
  `watching = true` rows minus `watching = false` rows, computed when the
  event happens. Recipients must be active, not deleted, and have
  notifications on; so a deactivated watcher hears nothing.
- BR-2: A user with `notificationsEnabled = false` (their own profile
  setting, `16_profile.md`) generates no new `Notification` rows for
  themselves — checked at the point of creation, not filtered at read
  time.
- BR-3: Notifications are per-recipient rows; one triggering event (e.g. a
  status change) can fan out to multiple `Notification` rows (assignee +
  reporter + commenters), each independently readable/unreadable.
- BR-4: `message` is precomputed and stored at creation time (denormalized
  display text) so the notification list never needs to re-join source
  entities that may have since changed or been deleted.

- BR-6 (ADR-0076): a notification about an issue records that issue and
  its project when it is written (`issueId`, `projectId`), so the Inbox can
  filter by project. The stored `message` stays the fallback: when the issue
  is later deleted, the row shows its message and does not link.
- BR-7 (ADR-0076): Inbox counts (per tab, type and project) cover the
  window shown, the last 14 days; the unread count and the Unread tab are
  never windowed.
- BR-8 (ADR-0086, audit H-9): a `MENTIONED` or `COMMENT_ADDED` row also
  records the comment that caused it (`commentId`), including a mention added
  by an edit. Its link is that comment's permalink, the one Home's mentions
  use (`commentPermalink`): a root comment opens its thread page, a reply
  opens its root's thread at the reply. A row with no comment (any other
  type, or written before ADR-0086) or whose comment was deleted opens the
  issue.
- BR-9 (ADR-0086): timesheet rows link to `/timesheets?timesheet=<id>`, which
  opens the owner's own week or the approver/admin view (37 §5). When an
  owner recalls a week (37 BR-25a), the holders of the slots it skipped get
  `TIMESHEET_RECALLED` ("Ana Rao recalled their timesheet for 1 Dec – 7
  Dec"); a stand-in admin's slot tells every admin, as on submit.
- BR-10 (ADR-0090, 03_projects BR-17/BR-18): **project requests.** A new
  request notifies every active reviewer (admins and holders of
  `CREATE_PROJECTS`) with `PROJECT_REQUESTED` ("Priya Sharma asked for a
  project: Mobile App"), linking to `/projects/requests`. The decision notifies
  the requester: `PROJECT_REQUEST_APPROVED` ("Arin approved your project request:
  Mobile App (MOB). You're its lead."), which records the new project as
  `projectId` and links to it, or `PROJECT_REQUEST_DECLINED` ("Arin declined your
  project request: Mobile App", plus the reason when given), linking to "Your
  requests". Entity type `PROJECT_REQUEST`, entity id the request. These rows
  have no issue, so they show their stored message (BR-4).

## Database

`Notification` — `docs/03_Database/01_Database_Design.md §2.12`, with
`issueId` and `projectId` (ADR-0076) and `commentId` (ADR-0086). ADR-0090 adds the types
`PROJECT_REQUESTED`, `PROJECT_REQUEST_APPROVED`, `PROJECT_REQUEST_DECLINED`
and the entity type `PROJECT_REQUEST` (migration
`20261227130000_project_creation_policy_and_requests`).

## API

`GET /notifications` (filters `view`, `projectId`, `since` — ADR-0076),
`GET /notifications/summary`, `POST /notifications/{notificationId}/read`,
`POST /notifications/read-all`, and for watching
`GET /issues/{issueId}/watchers`, `PUT` and `DELETE /issues/{issueId}/watch`
(ADR-0063) — `docs/04_API/openapi.yaml`.

## UI

Stitch 04, 04b, 04c (ADR-0076). The rail's **Inbox** (`/notifications`):
"N unread" pill, Mark all as read, a ⋯ that opens notification preferences
(Profile). Tabs All / Unread / Mentions / Assigned with counts. The
Notifications card (Last 14 days, a ⋯ that refreshes) groups rows by Today,
Yesterday and Earlier; each row has an unread dot, the actor's avatar with a
type badge (assigned blue, mention violet, status orange, comment cyan,
unblocked green), a sentence naming the actor and the issue key, the issue
title (and the comment's words for mentions and comments), and the time.
Hovering a row swaps the time for Mark read and Open. "Load older
notifications" pages past the window. The right column filters by project
(checkboxes with counts, Clear filters), counts by type, and holds the
In-app notifications switch with a link to Profile. An empty tab says
"You're all caught up" (04c).

The top-bar bell keeps its dot and opens a 400px popover (04b): All /
Unread tabs, the latest six, Mark all read, and "View all in Inbox →".
Clicking a notification marks it read and opens its link: the comment for a
mention or comment (BR-8), else the issue or the timesheet week.

## Acceptance Criteria

- Given a user is assigned an issue, when the assignment happens, then
  they receive one `ASSIGNED` notification (unless `notificationsEnabled
  = false`).
- Given a user has commented on an issue (but isn't assignee/reporter),
  when that issue's status changes, then they receive a
  `STATUS_CHANGED` notification (BR-1's implicit-participation rule).
- Given a user is `@mentioned` in a comment, when the comment is posted,
  then they receive a `MENTIONED` notification even if they've never
  interacted with that issue before.
- Given a user who unwatched an issue they reported, when its status
  changes or someone comments, then they get no notification; when they are
  `@mentioned` on it, they still do.
- Given a user who has never touched an issue watches it, when its status
  changes, then they get a `STATUS_CHANGED` notification.
- Given a watcher is deactivated, when the issue changes, then no
  notification row is written for them.
- Given a user marks all notifications read, when they reload the bell
  dropdown, then the unread badge is cleared.
- Given notifications about two projects, when the user ticks one project
  in the Inbox, then only that project's notifications are listed and the
  tab counts still show the window's totals.
- Given an Inbox row is unread, when the user clicks its Mark read, then
  the dot goes, the unread pill drops by one, and the row stays in All.
- Given no unread notifications, when the user opens the Unread tab, then
  it says "You're all caught up" and offers View all notifications.
- Given someone replies to a comment and mentions a user, when that user
  opens the `MENTIONED` row in the Inbox or bell, then they land on the root
  comment's thread at the reply (BR-8); a row from before ADR-0086 opens the
  issue.
- Given a week with one approver still waiting and one who has approved,
  when its owner recalls it, then only the waiting approver gets
  `TIMESHEET_RECALLED`, and its link opens the (now draft) week, not a 404.
- Given an organization with two admins and a member granted
  `CREATE_PROJECTS`, when a member requests a project, then each of the three
  gets one `PROJECT_REQUESTED` notification and the requester gets none; when one
  approves it, then the requester gets one `PROJECT_REQUEST_APPROVED` that opens
  the new project.

## Validation

No user-authored input beyond the read/unread toggle endpoints (no request
body — action is implied by the route).
The list and summary query strings are parsed by one Zod schema
(`notification.schemas.ts`): `view` one of the four tabs, `take` 1–50, at
most 50 `projectId` values, `since` an ISO date-time. Anything else is 400.

## Future Scope

- Email digest and/or push notifications.
- Per-notification-type preferences (today: one global on/off toggle,
  `16_profile.md`).
- Mute weekends and an email digest (drawn in Stitch 04's settings card,
  left out under ADR-0076).
- Grouping other than by date ("Group by" in Stitch 04, UI-69).
