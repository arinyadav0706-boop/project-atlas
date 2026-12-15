# ADR-0071: The Stitch 15 Calendar — one header line, a true Unscheduled total, start-only issues

**Status:** Accepted (2026-12-16, under the approved plan: module 12)
**Date:** 2026-12-16
**Deciders:** Founders (Stitch 15, 15b, 15c v2 and 15d v2 approved 2026-12-13; plan module 12 lists the data below)
**Amends:** ADR-0048 (calendar)

## Context

The Calendar (29_calendar, ADR-0048) works: month and week grids, bars that
span days and wrap across weeks, lanes, "+N more", drag to move, a panel of
undated work beside the grid. Its look is pre-Stitch: a page title, the old
two-line filter bar, a small month label under it, a dialog for a crowded day,
and a panel whose date input hides behind a button.

Stitch 15 puts everything on one line: the month in large type with round
‹ › buttons and Today, then the Issues filter row (search, Type, Assignee,
"+ More filters", the "Open (not done)" chip), then Month · Week. Today is a
violet circle. The panel says "Unscheduled 12", shows four issues each with a
due-date field always visible, and ends "Showing 4 of 12 · View all 12 →". A
crowded day's "+3 more" opens a popover inside the row: "Wed, Nov 25 · 15
issues", each with its status.

Two things the design needs are missing:

- The panel holds at most 50 issues and does not say how many there are.
- An issue with a start but no due date appears nowhere: not on the grid
  (BR-1, no due date) and not in the panel (which asks for both dates empty).
  The Timeline had the same gap and closed it (ADR-0070 §3).

The plan asked for browser tests before the restyle; they are in
`e2e/calendar.spec.ts` (042889a).

## Decision

### 1. A true Unscheduled total

`GET /api/projects/{id}/calendar` gains `unscheduledTotal`: how many issues
match the filter and have no due date, capped at 10,000 like every list count
(22_saved_views BR-9a). Same where-builder as the panel, in the same request.

### 2. Start-only issues wait in the panel

The panel holds every matching issue with **no due date**, whatever its
start. Picking a due date (or dropping it on a day) sets only the due date and
keeps the start. A day **before** the start is refused in the browser with the
start named ("Starts Nov 3 — pick that day or later"); the schedule endpoint
refuses it too (28_timeline BR-4), so the rule holds without the browser.

### 3. The page follows the design

- One header line: the month (or "Nov 16 – 22, 2026") as the page heading,
  round Previous and Next, Today; the Issues filter row without Project and
  Sort; Month · Week on the right.
- Weekday header row; day numbers dimmed outside the month; weekends tinted;
  today a filled violet circle. In week view the header carries the dates
  ("TUE 17") and today's column is tinted.
- Bars keep their rule (BR-15): a pale status tint, a 3px status accent, dark
  text, mono key; ← and → mark a bar cut by a week boundary.
- "+N more" opens a popover anchored to the day: "Wed, Nov 25 · 15 issues",
  every issue with type, key, title and status, each opening the issue.
- The panel: count pill, "Drag onto a day, or pick a due date.", four rows
  with grip, type, key, title and a due-date field; "Showing 4 of N · View all
  N →" lists the rest that were loaded.

## Consequences

- One more count query per load, bounded by the cap.
- The response grows by one integer.
- No migration.

## Alternatives considered

- **Show start-only issues on the grid on their start day.** BR-1 says a bar
  needs a due date, and a bar drawn on a guessed day is the thing the
  calendar promises not to do.
- **Keep the dialog for "+N more".** The approved 15d opens beside the day,
  so the reader keeps the week in view; a centred dialog hides it.
