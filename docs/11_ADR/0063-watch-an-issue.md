# ADR-0063: Watching an issue: participants watch by default and can unwatch

**Status:** Accepted
**Date:** 2026-12-15
**Deciders:** Founders (Arin chose the three rules below on 2026-12-15)
**Related:** ADR-0019 (notification fan-out), ADR-0038 §3 (comment
participants), 10_notifications BR-1 and BR-5, 04_issues BR-15, Stitch 10 and
11, implementation plan module 5b

## Context

The approved issue page and drawer (Stitch 10, 11) have an eye button. Until
now "watching" was implicit (10_notifications BR-1): the assignee and reporter
got status changes, and they plus earlier commenters got new comments. Nobody
could follow an issue they hadn't touched, and nobody could silence one they
had.

## Decision

Add an **`issue_watchers`** table: one row per (issue, person) with a
`watching` flag. The people who hear about an issue, its **audience**, are:

> participants (reporter, assignee, everyone who has commented)
> **plus** rows with `watching = true`
> **minus** rows with `watching = false`

1. **Participants watch by default and can unwatch.** No row is written when
   someone becomes a participant; the rule above counts them. Unwatching
   writes `watching = false`, which outranks participation, so commenting
   again doesn't re-subscribe someone who opted out. Watching again sets it
   back to `true`.
2. **Watchers get status changes and new comments**, the two events
   participants got before. A status change now also reaches commenters,
   which BR-1 always said and the code didn't do. Mentions, assignment,
   "unblocked" and automation notifications keep their own recipients, so
   an unwatch never hides a mention or an assignment.
3. **The control is an eye button with the count**, which toggles watching
   and opens the list of watchers' names, on the issue page and the drawer.
4. **Anyone who can see the issue can watch it**, viewers included. Seeing
   is org-wide (03_projects BR-7), so a watcher stops hearing about the issue
   when they are deactivated or removed. Notification recipients now also
   require `isActive`, which before this change only checked deletion and
   the person's on/off switch.
5. Toggling is idempotent: `PUT /issues/{id}/watch` and
   `DELETE /issues/{id}/watch` set the flag to a value, and
   `GET /issues/{id}/watchers` returns `{ watching, count, watchers }`.
   Watching is not recorded in the issue's Activity: it is a personal
   setting, not a change to the issue.

## Alternatives Considered

| Option | Rejected because |
|---|---|
| Write a watcher row for every participant (backfill, then on assign, report and comment) | Every write path that makes a participant would have to remember to add the row, and the backfill touches every issue. The rule above gives the same audience with no writes |
| Participants always notified; Watch only adds people | Arin's choice was that people can silence a noisy issue |
| Only explicit watchers (plus the assignee) | Reporters would miss updates on what they raised unless they opted in |
| Notify watchers of every recorded change | Too noisy on busy issues; status and comments are what people act on |

## Consequences

- Positive: follow any issue, silence any issue, no backfill, one rule
  applied in one place (`IssueWatchService.audience`).
- Negative / trade-offs accepted: the audience is computed per event (one
  query for comment authors plus one for watcher rows), not read from a
  single list. An issue's watcher list includes everyone who ever commented.
- Follow-up actions required: notification preferences per type stay future
  scope (10_notifications).
