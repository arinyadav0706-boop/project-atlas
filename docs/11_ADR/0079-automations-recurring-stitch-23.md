# ADR-0079: The Stitch 23 Automations and Recurring work, and a deactivated assignee fails a run

**Status:** Accepted (2026-12-16, under the approved plan: module 20)
**Date:** 2026-12-16
**Deciders:** Founders (Stitch 23, 23b–23g approved 2026-12-13; plan row 20)
**Amends:** 31_automations (API, UI), 32_recurring (BR-13, UI)

## Context

Module 19 (ADR-0078) moved Automations and Recurring work to their own
settings URLs, `/projects/:id/settings/automations` and `/settings/recurring`,
unchanged. Stitch 23 redraws both:

- **23:** the rule list. Each row has an enable switch, the rule as a
  When / If / Then sentence, and the last outcome pill (Ran, Skipped or
  Failed) with its time. The header shows "5 of 20 rules".
- **23b:** the builder. When, If and Then are cards joined by a periwinkle
  connector. A "2 of 10 conditions" / "2 of 5 actions" counter sits on each,
  and an "In plain words" card on the right.
- **23c:** the run log. It replaces the card and has a rule filter. Each row
  links its issue, and a failed row expands. It shows pages of 25 over the
  latest 100 runs.
- **23d:** the recurring list. It leads with Next run, then the created
  count and the latest issue keys. A failed run shows a coral pill and its
  reason. Paused rows are dimmed.
- **23e:** the schedule dialog, with sections Schedule, The issue it creates
  and Stop after. A summary on the right shows the next three runs.
- **23f:** read-only for a member, under the settings banner.
- **23g:** the empty states.

Three things in the design aren't true of the data today:

1. A run in the log can't link its issue. The run DTO carries `issueKey`
   but not the issue id, although `automation_runs.issueId` exists.
2. 23d's failed reason reads "Vikram Rao is deactivated and can't be
   assigned". That can't happen today:
   - deactivating a user doesn't remove their project memberships;
   - `IssueService` checks only membership, so a recurrence keeps assigning
     its issues to a deactivated person, and so does saving one.
3. The plan asked that a schedule's recent issues be limited per schedule.
   They already are: one query, at most 5 per schedule
   (`RecurrenceRepository.recentIssues`).

## Decision

1. **The run DTO gains `issueId`** (nullable). It is null when the run had
   no issue, or when the issue has since been deleted, so the log never links
   to a 404. The key is still shown for a deleted issue. The log builds the
   link from the project and the id; there's no `href` field. No migration.
2. **A deactivated assignee fails the occurrence; we make 23d's text true.**
   - When a schedule fires and its template's assignee is deactivated, the
     firing throws "{name} is deactivated and can't be assigned." BR-13
     records that as `lastError`, and the schedule still advances.
   - The list shows it as "Couldn't create the issue — {reason}".
   - Saving a schedule with a deactivated assignee is refused: "{name} is
     deactivated and can't be assigned." That way a typo is a form error now
     and not a failure next Monday.
   - We chose failing over silently creating an unassigned issue because
     BR-13 already says a template that no longer builds a legal issue fails
     visibly. An unassigned standup nobody notices is the silent gap BR-13
     exists to prevent.
3. **No other new fields:**
   - "Created 14 issues" is `occurrences`.
   - "Last run failed {date}" is `lastRunAt` with `lastError`.
   - The keys are the first three of `recentIssues`.
4. **The run log is a view inside the Automations section**, not a dialog:
   23c draws it in place of the card with a "‹ Automations" link back. It
   reads the latest 100 (the API's cap) once, and again when the rule filter
   changes. It pages 25 at a time in the browser.
5. **Settings nav:**
   - "Automations →" and "Recurring work →" lose the arrow and take Stitch
     23's icons, bolt and event_repeat.
   - The nav shows each section's count, read by a new server-side
     `count()` on each service. No API change.
6. **The sections load on the server**, like every other settings section
   (ADR-0078):
   - the rules, statuses and labels for Automations;
   - the schedules for Recurring work.
   They refetch through the existing API after each change.
7. **Rules don't change:** limits (20 rules, 10 conditions, 5 actions, 25
   schedules), validation and RBAC are as before. A member or viewer sees
   23f: switches disabled; no New rule, edit or delete; the run log still
   open.
8. **Motion:**
   - cards fade and rise 8px;
   - rows stagger by 30ms;
   - the switch thumb takes 150ms;
   - a turned-off row dims over 200ms;
   - an added condition or action, and an expanded failed run, open over
     180ms;
   - all of it as CSS, off under `prefers-reduced-motion`.

## Left out

- **Stitch's sample-only details:**
  - the failed row's rewritten explanation (the log shows the run's own
    sentence in full);
  - a "since Aug 17" date on the created count;
  - the 23g recurring tile's slightly different teal (23d's is used for
    both).
- **"Stop after":** stays able to hold a date and a count at once (BR-11).
  Stitch draws a three-way Never / On a date / After a number choice; here
  the date and count segments each toggle on and off, and Never clears both.
- Everything else that differs is in backlog UI-72.

## Consequences

- A schedule assigned to someone who leaves now shows "Last run failed" with
  the reason, where before it quietly kept assigning their work to an
  inactive account.
- `GET /automations/runs` and the rule list's `lastRun` both carry `issueId`;
  clients that ignore it are unaffected.
- No migration.
