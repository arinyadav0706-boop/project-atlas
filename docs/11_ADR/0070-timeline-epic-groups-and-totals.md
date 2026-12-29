# ADR-0070: The Stitch 14 Timeline — epic groups, true totals, the tray as a table

**Status:** Accepted (2026-12-16, under the approved plan: module 11)
**Date:** 2026-12-16
**Deciders:** Founders (Stitch 14, 14b–14e approved 2026-12-04; plan module 11 lists the data below)
**Amends:** ADR-0047 (timeline)

## Context

The Timeline (28_timeline, ADR-0047) works: bars by date, drag and resize,
BLOCKS arrows with conflicts, sprint bands, an unscheduled tray. Its look is
pre-Stitch: the old filter bar, a flat list of rows in due-date order, a
plain list for the tray, and a red banner for conflicts.

Stitch 14 groups rows under their epic, counts what is drawn ("ISSUE · 10
items", "200 OF 236" when the cap bites), puts the conflict count in a red
pill beside the filters, names the sprint bands, says "Overdue (Nov 12)"
beside a late bar, and turns the tray into a table that shows four issues of
"Unscheduled 12" with "View all 12 →".

Two of those numbers do not exist: the response says `truncated` but not how
many issues matched, and the tray holds at most 50 without saying how many
there are.

The plan asked for browser tests before the restyle; they are in
`e2e/timeline.spec.ts` (0a7968a).

## Decision

### 1. Rows are grouped under their epic

- Each row carries its `epicId`. On the page, an epic that is drawn (own
  dates or rolled up, BR-6) is followed by its drawn children, indented. An
  issue whose epic is not drawn, or that has none, follows the groups, as in
  the design.
- Groups are ordered by the epic's start; children keep the service's order
  (soonest due). The 200-bar cap still picks bars by soonest due (BR-10); the
  grouping only orders what was picked.

### 2. Two true totals (capped counts)

- `scheduledTotal`: how many issues with a due date match the filter, plus
  the rolled-up epics drawn without one (BR-6), so the rail header and the
  truncation notice can say "200 of 236" counting what the chart draws. Capped at
  10,000 like every list count (22_saved_views BR-9a).
- `unscheduledTotal`: how many have no due date — less the rolled-up epics,
  which are drawn and so are not offered in the tray too — so the tray says
  "Unscheduled 12" even when it holds only the first 50.
- Same where-builder as the rows, in the same request.

### 3. The tray is a table

Type · Key · Title · Start · Due · Actions (This week, Schedule). Four rows
first; "View all N →" shows every loaded row (up to 50). Past 50 the footer
says "Showing 50 of N unscheduled issues" and points at the filters. An issue
with a **start but no due date** is unscheduled (BR-2) and its start is
already filled in, so only the due date is needed.

### 4. The header and the chart follow the design

- The Stitch 13 filter row without Project and Sort: search, Type, Assignee
  (the project's members), "+ More filters". The conflict count becomes a red
  pill beside them; Day · Week · Month and a **Today** button (scrolls the
  chart to today) sit on the right.
- A month row with a calendar icon over the day or week ticks; sprint bands
  named in a pill: "Sprint 24 · Active".
- Bars are coloured by status category: To do grey, In progress blue, In
  review violet, Done a green tint with its rail row struck through. An epic with its own dates
  is a violet tint; a rolled-up epic stays dashed, with a lock.
- A late bar (due before today, not done) has "Overdue (Nov 12)" beside it.
- A short bar puts its key outside, to the right, instead of squeezing it.
- The truncation notice is amber, says which 200 are shown, and offers
  Clear filters.
- The scale follows the design: 24px a day at Week and 9px at Month, with
  week-start ticks ("Nov 2") under the month row at both.

## Consequences

- One more count query per load for each total; both are bounded by the cap.
- The response grows by `epicId` per row and two integers.
- No migration.

## Alternatives considered

- **Group on the server.** The page already holds every drawn row and their
  epics; ordering them is presentation, and a server order would tie the
  cap's choice of bars to the grouping.
- **Page the tray.** Fifty is enough to act on; the total says when there are
  more, and the filter narrows them.

## Amendment — 2026-12-29: the undated-epic roll-up runs in the database (PERF-31)

The chart read every undated epic under the filter, every dated child of
those epics, rolled each epic up in JavaScript and only then cut to the 200
due soonest, because an undated epic's due date is not known until it is
rolled up. The roll-up is now one grouped read: per undated epic, the min
start and min/max due of its live dated children (any type), ordered by the
rolled-up due date and limited to 201 in the database, plus every epic whose
roll-up is due on the same day as the 201st, so the service's same-day
tie-break by key picks exactly the bars it picked before. Only those epics
are read whole. "200 of N" counts rolled-up epics with a capped count, and
the tray asks which of its own (at most 50) epics have a dated child, so a
rolled-up epic that misses the 200 is still not offered as unscheduled. The
bars, the tray and both totals are unchanged; an integration test keeps the
old implementation as its oracle on a project with more than 200 epics. The
children read still scans for `epicId`, which has no index (PERF-35).
28_timeline §3.
