# 28 — Timeline

- **Status:** v2.0 — Stitch 14 (module 11, 2026-12-16)
- **ADR:** `docs/11_ADR/0047-timeline.md`, `docs/11_ADR/0070-timeline-epic-groups-and-totals.md`
- **Depends on:** 27_dependencies (arrows), 07_sprints (bands),
  04_issues (dates), 22_saved_views (the shared filter)

## 1. Overview

A Gantt chart for one project: horizontal bars on a zoomable time axis,
dependency arrows between them, sprint bands behind them, and drag to
reschedule.

Scope: bars, arrows, conflicts, sprint bands, zoom, drag-move/resize, an
unscheduled tray. Not: auto-rescheduling dependents, critical path, portfolio
(cross-project) timelines, baselines.

## 2. Business Rules

| # | Rule |
|---|---|
| BR-1 | `Issue.startDate` is new; `dueDate` already exists. The bar runs `startDate → dueDate`. |
| BR-2 | An issue is drawn only if it has a **due date**. Neither date = unscheduled, and unscheduled work is never given an invented position. |
| BR-3 | Due date but no start renders as a **one-day bar** on the due date — what we actually know is the deadline. |
| BR-4 | `startDate` may not be after `dueDate` (422). Checked on every write path, including a drag. |
| BR-5 | Dates snap to whole days. A Gantt with times on it implies a precision nobody is planning to. |
| BR-6 | An **Epic with no dates of its own** spans `min(child start) … max(child due)` and is **read-only** — dragging a computed number is a control that cannot do what it looks like. An Epic with its own dates uses them and drags normally. |
| BR-7 | Arrows are `BLOCKS` links (ADR-0046). No new storage; the link table is the source. |
| BR-8 | A `BLOCKS` link whose **blocker's due date is after the dependent's start** is a **scheduling conflict**: drawn red, counted in the header. A warning, never a refusal — a plan being wrong is information. |
| BR-9 | Sprints with dates are drawn as bands behind the bars (ADR-0014). |
| BR-10 | At most **200 bars**, chosen by **soonest due date** — a rule that is total (every drawn row has a due date) and statable ("the next 200 things due"). Deliberately not "earliest start": the chart *displays* by effective start (`startDate ?? dueDate`), which SQL cannot order by without COALESCE, so selecting on start would make the database's 200 a different set from the one displayed and silently drop rows the chart had decided to draw. The UI says when it truncated. |
| BR-11 | Rescheduling is version-checked (ADR-0011) and needs the same write access as any issue edit. Moving an issue **never** moves anything else (ADR-0047 §7). |
| BR-12 | The unscheduled tray lists undated issues, capped at 50 (BR-22). Scheduling one uses **date inputs plus a one-click "This week"** (BR-23), not drag-from-tray-onto-axis: that gesture needs edge auto-scroll, a drop preview and a separate keyboard path, and none of it is faster than typing a date. Drag-from-tray is a tracked refinement (backlog TL-3), not a claim. |
| BR-13 | A bar is never drawn narrower than **30px**, whatever the zoom's pixels-per-day says, and resize handles are on **every** draggable bar regardless of width. A one-day bar (BR-3, the shape of most real data) is 24px at Week and 9px at Month (Stitch 14's scale; 14px and 4.5px before it) — unclickable, and with nowhere to put handles, so the only gesture that can turn it into a multi-day bar is unavailable exactly where it is needed. At Month zoom this overstates a one-day bar's width; the row and the tooltip carry the real dates. See ADR-0047 §9. |
| BR-14 | When there are rows but no `BLOCKS` links among them, the view says arrows come from Blocks links rather than showing nothing. No arrows and broken arrows look the same on screen. |
| BR-15 | **A press is a click only if the pointer did not travel** (4px threshold, measured in pixels). A drag that resolves to zero days — shorter than one column at this zoom, or an edge clamped at the one-day minimum — is still a drag: it commits nothing and leaves you on the chart. It must never open the issue. The gesture is recorded in a ref as it happens, not in React state, because the release handler must reason about what the hand did rather than about what has finished rendering. See ADR-0047 §10. |
| BR-16 | **Rows are grouped under their epic** (ADR-0070 §1). A drawn epic is followed by its drawn children; an issue whose epic is not drawn, or that has none, comes after the groups. Grouping orders the bars the cap chose (BR-10); it never changes which. |
| BR-17 | **Totals are true and capped** (ADR-0070 §2). The response says how many issues the chart would draw — dated issues plus rolled-up epics (BR-6) — (`scheduledTotal`) and how many are undated and not rolled up (`unscheduledTotal`; a rolled-up epic is drawn, so the tray does not offer it too), each capped at 10,000, so the page can say "200 of 236" and "Unscheduled 12". |
| BR-18 | **An issue with a start but no due date waits in the tray with its start filled in** (ADR-0070 §3): only the due date is missing. |
| BR-19 | **Every bar opens its issue** (audit P-1, P-15), including a viewer's bar and a rolled-up epic, which can't be dragged: only the drag is gated by write access, never the click. A click opens the project drawer (`?issue=KEY`, 04_issues BR-15), so Back closes it, as on Board and Backlog; the left rail's rows and the tray's key and title are drawer links too (P-5). After an edit in the drawer the chart reads itself again. |
| BR-20 | **The view is its address** (audit P-16): the filter, and the zoom when not Week, are in the URL, so a reload or a shared link draws the same chart. An emptied filter writes `all=1`, because no filter at all would otherwise reload as the default "Open only". The address is replaced, not pushed: a filter change is not a step for Back. It is written only once the user changes something — the address they arrived on already describes the first chart, and a write during the first render (before Next records its own history state) left an entry Back could not return to. |
| BR-21 | **The cap cuts by due date, then the chart sorts by start** (audit P-17, BR-10 as written): the server orders by due date (key as tiebreak), keeps the first 200, and only then orders those by effective start. Sorting by start before the cut dropped issues due soon that started late. When the chart is cut, the banner links to the Issues list under the same filter, sorted by due date, rather than offering "Clear filters", which also cleared "Open only" and made the cut worse (P-6). |
| BR-22 | **The tray says what it holds and where the rest is** (audit P-18): it shows the first 50 with "Show 50", and when more are undated, "All N in Issues →" opens the list under the page's filter with no due date. |
| BR-23 | **"This week" keeps a start the issue already has** (audit P-19): start = the existing start, or today; due = this week's Sunday, or the start if that is later. It used to overwrite the start with Monday. |
| BR-24 | **"Today" is the organization's day** (ADR-0095, replacing the viewer's local day of audit P-20). Day arithmetic stays on calendar dates (29_calendar BR-11). Which day is today comes from the organization's clock (the timesheet policy's time zone, UTC when there is none), through `useOrgToday`. The marker, "This week" in the unscheduled tray, the `THIS_WEEK` filter and the overdue flags therefore name the same day for everyone, the same day timesheets do. In India before 05:30 the marker is on today, not yesterday. It moves at the organization's midnight when the tab is next looked at. |
| BR-25 | **"N scheduling conflicts" steps through them** (audit P-21): each press scrolls to and focuses the next conflicting dependent bar, wrapping round. |

## 3. Database

```prisma
model Issue {
  // …existing…
  /// Timeline bar start (ADR-0047 §1). `dueDate` is the other end.
  startDate DateTime?
  @@index([projectId, startDate])
}
```

One column. Arrows, conflicts and sprint bands all read tables that exist.

**The undated-epic roll-up runs in the database** (PERF-31, 2026-12-29). One
grouped read over the children of the undated epics that match the filter
(live, dated, any type): per epic `min(startDate)`, `min(dueDate)`,
`max(dueDate)`, ordered by the rolled-up due date and limited to 201, plus
every epic whose roll-up falls due on the same day as the 201st (the service
breaks a same-day tie by key, which no collation is promised to match). The
service turns each into BR-6's span (`rollUpSpan`: the earliest start or due
date, to the latest due date, as days) and reads whole rows only for those
epics. A capped count of rolled-up epics feeds BR-17's totals, and the tray
asks which of its own epics have a dated child. Same bars, tray and totals as
the old read, which rolled up every undated epic in JavaScript; proven against
it in `timeline-rollup.integration.test.ts`.

**The roll-up is read from the epics** (PERF-38, 2026-12-31). The grouped
read joined the undated epics against a scan of every live dated issue in the
table, since children may sit in any project (BR-6), and ran twice (the cut,
then the boundary-day ties). It is now one raw SQL statement in
`TimelineRepository.epicRollUps`: the epics that match the filter (through
`issueWhereSql`, or by id from Prisma for a filter that translation doesn't
know), a `LATERAL` per epic over `issues_epicId_idx` for its live dated
children, and a window that keeps the first 201 plus every epic due on the
201st's day (`date_trunc('day', …)` on the UTC column, zone-free per RP-26).
The work grows with the project's epics and their children, not with the
table. Same results as the `groupBy`, which `timeline-rollup.integration.test.ts`
keeps as its oracle for every cut on a fixture of boundary-day ties.

## 4. API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/projects/{id}/timeline` | Bars, unscheduled issues, sprint bands, links, conflicts — one response. |
| `PATCH` | `/api/issues/{id}/schedule` | Set `startDate` / `dueDate`. Version-checked. |

`GET` takes the shared `IssueFilter` query string, so the timeline narrows with
the same controls as every other list.

## 5. UI

Route `/projects/{id}/timeline`, a tab beside Board and Backlog. Built to
Stitch 14 and 14b–14e (ADR-0070; departures UI-62).

- **Header** — the Stitch filter row (search, Type, Assignee, "+ More
  filters"), a red "N scheduling conflicts" pill (BR-8), and Day · Week ·
  Month with a **Today** button that scrolls to today.
- **Axis** — a month row with a calendar icon over the day or week ticks;
  today marked with a line and a TODAY flag; sprint bands named in a pill
  ("Sprint 24 · Active").
- **Rows** — grouped by epic (BR-16): the epic with an EPIC badge, its
  children indented; type icon, key and title on a fixed rail headed "ISSUE ·
  N items" ("200 OF 236" when capped); the bar on the scrolling right.
- **Bars** — coloured by status category (Done a green tint, its rail row
  struck through), a violet
  tint for an epic's own dates and dashed with a lock when rolled up (BR-6).
  A late bar has "Overdue (date)" beside it. A short bar's key sits outside.
  Drag the body to shift, the edges to resize; the edge handles are always
  present and always at least 8px of grab area, on a bar that is always at
  least 30px wide (BR-13).
- **Arrows** — SVG overlay from blocker's right edge to dependent's left;
  **red when the plan is impossible** (BR-8). When there are none, a line says
  where they come from (BR-14).
- **Unscheduled** — a table: Type, Key, Title, Start, Due and Actions (This
  week, Schedule). Four rows, then "View all N →"; the total is true (BR-17)
  and a start already set is filled in (BR-18). Keyboard-operable.
- **Truncation notice** — amber: "Showing 200 of 236 issues — the 200 due
  soonest", with Clear filters.

## 6. Acceptance Criteria

1. An issue with a start and due date renders a bar of the right length at the
   right offset for all three zoom levels.
2. An issue with only a due date renders as a one-day bar on that day.
3. An issue with no dates does not appear on the axis but does appear in the
   tray, and scheduling it from there moves it onto the chart.
4. An Epic with no dates spans its children and cannot be dragged.
5. `A blocks B` draws an arrow; when A's due date is after B's start, it is red
   and the header counts one conflict.
6. Dragging a bar persists both dates, snapped to whole days, and survives
   reload; a stale version is a 409.
7. `startDate` after `dueDate` is a 422 on every path.
8. Sprint bands appear at their real dates.
9. A project over the cap renders 200 bars and says it truncated.
10. A one-day bar is grabbable and resizable at **every** zoom: at Day, Week and
    Month it is at least 30px wide and carries both edge handles, and dragging
    its left edge sets a `startDate` where there was none.
11. Clicking a bar opens the issue. **Dragging one never does** — including a
    drag too short to cross a day boundary, and including an attempt to shrink a
    one-day bar, both of which commit nothing and leave you on the chart.

## 7. Validation

`scheduleIssueSchema` — `startDate` / `dueDate` nullable ISO dates,
`expectedVersion`; refuses `startDate > dueDate`.

## 8. Future Scope

Auto-reschedule dependents on a drag (with consent + undo — backlog TL-2),
critical path, cross-project portfolio timeline, baselines ("what we said in
January"), milestones as a first-class entity, export to image, and
dependency-aware sprint warnings.
