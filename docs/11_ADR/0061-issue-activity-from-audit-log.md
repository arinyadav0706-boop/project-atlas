# ADR-0061: An issue's Activity tab reads the audit log by issue id

**Status:** Accepted
**Date:** 2026-12-15
**Deciders:** Founders (Arin chose the issue-id column on 2026-12-15)
**Related:** ADR-0049 (status changes in the audit log), ADR-0050 §4 (automation
attribution), 13_admin BR-2 (append-only audit), 04_issues BR-13, Stitch 10d

## Context

The approved issue drawer and page (Stitch 10d, 11) have an **Activity** tab:
one issue's history, newest first, grouped by day, filtered by All, Status,
Comments, Files or Time, with "Show older activity" paging.

The history is already in `audit_logs`, but not all under the issue:

- Status, assignee, sprint, labels, components and estimate rows use
  `entityType = "Issue"` and `entityId = <issue id>`, so the
  `(entityType, entityId, createdAt)` index finds them.
- Comment, attachment and work-log rows use their **own** id as `entityId`.
  The issue id is only inside `afterData` (`{ issueId, … }`), so the index
  can't find them for an issue.

Several edits aren't recorded at all: title, description, priority, type, due
date, start date, epic and story points, plus the creation of the issue.
Automation writes are recorded under the rule's id as `actorId` (ADR-0050),
with nothing else marking them as automated.

## Decision

Add a nullable **`issueId`** column to `audit_logs` with an index on
`(issueId, createdAt)`, fill it on every write that concerns an issue, and
backfill the existing rows. The Activity tab reads by that index.

1. **Write side, in one place.** `AuditLogService.record` and `recordMany`
   set `issueId` themselves: the entity id when `entityType` is `Issue`,
   otherwise `afterData.issueId` when it is a string. Every caller passes one
   or the other, except the timesheet grid, whose work-log rows named only the
   timesheet; they now also carry `issueId` (null for a log against an
   activity, which belongs to no issue and never appears). The flip side: an
   event that doesn't say which issue it is about is simply absent from the
   tab, with no error, so a new event about an issue needs a test that it
   shows there.
2. **Backfill in the migration**, in plain SQL, so it runs wherever
   migrations run:
   `issueId = entityId` for `Issue` rows, and `issueId = afterData->>'issueId'`
   for `Comment`, `Attachment` and `WorkLog` rows; old timesheet `WorkLog`
   rows take it from the work log itself. Rows with none stay null.
   The audit trail stays append-only (13_admin BR-2): the backfill copies a
   value the row already holds; it changes no recorded fact.
3. **Edits not recorded today start now** (04_issues BR-13): `ISSUE_CREATED`,
   and `ISSUE_FIELDS_CHANGED` with only the changed fields before and after.
   Title, priority, type, due date, start date, epic and story points keep
   their values; a description edit records only that it changed, since the
   text can be long and lives on the issue. Older edits never appear, and the
   tab doesn't pretend otherwise.
4. **Read:** `GET /issues/{issueId}/activity` for anyone who can see the
   issue, keyset-paged by `(createdAt, id)` newest first, with a `type`
   filter: Status is `ISSUE_STATUS_CHANGED`; Comments is `COMMENT_*`; Files is
   `ATTACHMENT_*`; Time is `WORKLOG_*` and `ISSUE_ESTIMATE_SET`. An actor id
   that matches an automation rule in the organization, deleted or not, is
   shown as that rule with an "Automation" badge, never as a person
   (31_automations BR-3). Comment text is never copied into the audit log, so
   a comment event links to the comment rather than quoting it.

No foreign key on `issueId`: audit rows must outlive anything they describe,
and `entityId` has none either.

## Alternatives Considered

| Option | Rejected because |
|---|---|
| Look up the issue's comment, file and work-log ids, then fetch their rows by `(entityType, entityId)` | No migration, but an issue with hundreds of comments means a query with hundreds of ids per page, and every new child type must be added to the lookup by hand |
| Filter on `afterData->>'issueId'` with no column | No index can serve it without a JSON expression index, and the read would differ per event type |
| Change each writer to use the issue as `entityId` | Breaks the admin audit view's meaning of `entityType`/`entityId` and rewrites history |

## Consequences

- Positive: one indexed read serves the whole tab at any size; the admin audit
  log is unchanged; new issue events appear without touching the read.
- Negative / trade-offs accepted: one more nullable column and index on the
  largest append-only table; the backfill rewrites every old Issue, Comment,
  Attachment and WorkLog row once, in the migration's transaction, then
  builds the index (writes to the table wait meanwhile). At this
  organization's size that is seconds; before the release that carries it,
  count `audit_logs` in production, and batch the backfill if it is past a
  few million rows (backlog DB-10).
- Follow-up: dependency links, code links and custom-field values still
  aren't recorded (custom fields on purpose, 24_custom_fields). Logged as
  API-12 in the backlog.
