# ADR-0077: The Stitch 03 command palette — richer results, people, recent

**Status:** Accepted (2026-12-16, under the approved plan: module 18)
**Date:** 2026-12-16
**Deciders:** Founders (Stitch 03, 03b, 03c approved 2026-12-13; plan row 18)
**Amends:** 12_search (BR-6, API, UI; adds BR-7–BR-11)

## Context

The ⌘K palette (ADR-0021) returns up to five issues and five projects with
key and title only. Stitch 03 redraws it as an 880px overlay: scope chips
(All · Issues · Projects · People · Actions) with counts, rows that show an
issue's type and status, a project's star and open count, people, actions,
and a preview pane for the selected issue (status, assignee, priority,
sprint, due, points, two lines of description, Open and Open in new tab).
03b is the empty query (Recent + Quick actions); 03c is no results.

The plan names two traps: a preview must not count as "viewing" the issue
(it would fill Home's Continue working with everything the person arrowed
past), and people search has no doc yet.

## Decision

1. **Issue results carry what the row and the preview draw**, from the
   same search query: type, status name and category, priority, story
   points, due date, assignee (id, name, avatar), active or last sprint
   name, project name, and the first 240 characters of the description as
   plain text. The preview reads these; it never calls `GET /issues/{id}`,
   so browsing results records nothing in `recent_items`.
2. **Project results carry** whether the caller starred the project and its
   open-issue count (status category not DONE, not deleted).
3. **People search (new, BR-9).** Active, non-deleted people whose name or
   email contains the query, limited to whom the caller may see — the same
   rule as the Assignee picker (22_saved_views BR-18): people sharing a
   project in the caller's scope, everyone for an org admin. A person opens
   the Issues workspace filtered to their issues (`/issues?assigneeId=`).
   The row shows the email where Stitch shows a job title; there is no
   title field, and none is added.
4. **Counts (BR-7).** Each group returns at most five rows and a count of
   all matches, capped at 100 ("99+"), as the Issues workspace caps view
   counts (ADR-0069). The All chip is the sum. Actions are counted on the
   client.
5. **Recent (BR-10).** `GET /search/recent` returns the caller's latest
   recent items (Home's `recent_items`, ADR-0012): up to five issues and
   projects, newest first, in the same row shapes, skipping deleted ones.
6. **Actions are client-side**, matched by name: Create issue (opens the
   create dialog; 03c's "Create issue “q”" fills the title), Go to Board
   (the project you are in, else your most recent project; hidden when
   neither), Open my timesheet, Switch project (Projects list), and 03c's
   Search all issues (`/issues?search=q`).
7. **Keyboard.** ↑↓ move, ↵ opens, ⌘↵ / Ctrl↵ opens in a new tab, Tab and
   Shift+Tab cycle the scope chips, Esc closes. The input is a combobox
   over a listbox (WAI-ARIA 1.2), as today.

## Left out

- The shortcut chips beside actions (C, G B, G T, G P): the app has no
  global single-key shortcuts, and adding them needs a way to turn them off
  (WCAG 2.1.4). Logged in UI-70.
- A dashboard in Recent (03b's "Platform health"): `recent_items` records
  issues and projects only.
- A "Blocked" status pill: the row shows the workflow status name in its
  category colour, as everywhere else.

## Consequences

- No migration. Search reads two more joins (assignee, sprint) on at most
  five rows, plus three capped counts; the people query is bounded by the
  organisation (500).
- The palette and the `/search` contract grow; `SearchResponse` keeps
  `issues` and `projects` and adds `people` and `counts`, so an older client
  still reads it.
