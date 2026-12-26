# 29 — Calendar

- **Status:** v2.0 — V2 module (Stitch 15, 2026-12-16)
- **ADR:** `docs/11_ADR/0048-calendar.md`, amended by `0071-calendar-stitch-15.md`
- **Depends on:** 28_timeline (the dates and the write path), 04_issues,
  22_saved_views (the shared filter)

## 1. Overview

A month and week calendar for one project: issues as bars on the days they
occupy, drag to reschedule, and a panel of undated work to drop onto a day.

Scope: month grid, week grid, multi-day bars, overflow, drag-to-reschedule,
drag-from-panel, the shared filter. Not: a day view, resizing, calendar sync,
recurring issues.

## 2. Business Rules

| # | Rule |
|---|---|
| BR-1 | An issue appears only if it has a **due date** (28_timeline BR-2). No due date = it belongs in the unscheduled panel, never on a guessed day. |
| BR-2 | Due date with no start is a **one-day** event on the due date (28_timeline BR-3). The same `spanOf` both views use — one definition, in `shared/lib/day.ts`. |
| BR-3 | An issue spanning several days is **one bar**, not a copy per day. Across a week boundary it becomes one segment per week row, each marked so the reader can see it continues. |
| BR-4 | Within a week row, overlapping bars take **distinct lanes**, assigned earliest-start-first then longest-first, so a long bar does not get stranded under short ones. Lanes are stable for a given set of events — the grid must not reshuffle on an unrelated re-render. |
| BR-5 | A day cell shows up to **12 bars** in month view (**30** in week view), and each week row **sizes itself to what it actually holds** — the grid grows and the page scrolls rather than the month staying one screen tall and hiding work to manage it. Beyond the cap the rest collapse into **"+N more"**, which opens that day and lists it **in full**. The cap exists only because a cell must be bounded somewhere; it is a door, not a wall. See ADR-0048 §12. |
| BR-6 | Dragging a bar to another day **moves the whole span**, preserving duration (ADR-0048 §5). Resizing is not offered here. |
| BR-7 | Dropping an issue from the unscheduled panel onto a day sets **`dueDate` = that day** and leaves `startDate` as it was — null for most issues, so a one-day event. The person said when it is due, not how long it takes. (A start already set is kept, BR-18.) |
| BR-8 | Every write goes through `PATCH /api/issues/{id}/schedule` (ADR-0048 §7), so version checks (ADR-0011), RBAC, the archived-project refusal and BR-4 of 28_timeline all apply unchanged. |
| BR-9 | Reading needs only same-organization; a project in another org is a **404**, never a 403 (F-1). Writing needs MEMBER or LEAD on the project, or org ADMIN (ADR-0024), enforced **server-side**. |
| BR-10 | Weeks start **Monday**, consistently with the Timeline's week ticks. |
| BR-11 | All day arithmetic is **UTC**. A day is a day; local time puts an issue due the 14th into the 13th's cell for half the org. Which day is *today* — the highlighted cell, the Today button — is the **organization's** calendar day (the timesheet policy's time zone, UTC when none), carried as that UTC date (ADR-0095, 28_timeline BR-24; it replaces audit P-20's viewer-local day). |
| BR-12 | At most **500 events** in the visible window. Beyond that the view says it truncated and points at the filter, rather than quietly showing a subset. |
| BR-13 | A rolled-up Epic is **not** drawn. The Timeline computes an epic's span from its children because a Gantt is about hierarchy; a calendar is about what lands on a day, and a derived six-week band across every cell is noise. Epics with their own dates appear normally. |
| BR-14 | Clicking a bar opens the issue; **dragging one never does** (28_timeline BR-15, same rule, same reason). |
| BR-15 | A bar is a **tinted pill with a 3px leading accent and foreground text**, with a gutter each side so the cell borders stay visible — never a saturated block with white text, which turns a dense month into unreadable stripes. Only HIGHEST and HIGH priority carry a dot. See ADR-0048 §11. |
| BR-16 | The calendar opens on the **whole project's open work** (`openOnly`), never on a narrowed scope. It briefly defaulted to assigned-to-me to thin out a crowded month; that reads as an app losing data and was reverted. Density is solved in the layout (BR-5), not by quietly changing what the page is about. `openOnly` stays because a month of finished work is the archive, and it is written on the filter bar, one click from off. See ADR-0048 §12. |
| BR-17 | **The Unscheduled total is true and capped** (ADR-0071 §1). The response says how many matching issues have no due date (`unscheduledTotal`), capped at 10,000, so the panel can say "Unscheduled 12" while holding the first 50. |
| BR-18 | **An issue with a start but no due date waits in the panel** (ADR-0071 §2). Picking a due date, or dropping it on a day, sets only the due date and keeps the start; a day before the start is refused, naming the start. |
| BR-19 | **Every bar opens its issue, by mouse or keyboard** (audit P-2, P-3, P-15): a viewer's bar opens on click (only the drag is gated), Enter or Space on a focused bar opens it, and "+N more" lists links. All open the project drawer (`?issue=KEY`), so Back closes it; the Unscheduled panel's titles are drawer links (P-4). After an edit in the drawer the calendar reads itself again. |
| BR-20 | **The view is its address** (audit P-16): the filter, `mode=WEEK` when not Month, and `date` once the user has stepped away from today are in the URL. An emptied filter writes `all=1` (28_timeline BR-20). Until the user steps, the calendar follows today. |
| BR-21 | **The panel says what it holds and where the rest is** (audit P-18): "Show 50", and "All N in Issues →" to the list under the page's filter with no due date when more exist. |
| BR-22 | **Every bar shows who owns it** (V2 Epic 5, "what's due, and by whom"): the assignee's photo or initials on their stable colour at the bar's trailing end, a dashed empty circle when unassigned. The bar's tooltip and accessible name end with the person ("assigned to Priya Sharma", or "unassigned"), so the face is never the only carrier of the name. Read from the event's existing `assignee` — no new field. |

## 3. Database

None. The Calendar reads `Issue.startDate` and `Issue.dueDate`, added by
ADR-0047, and writes them through the Timeline's endpoint.

## 4. API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/projects/{id}/calendar` | Events in a window, plus the unscheduled panel. |
| `PATCH` | `/api/issues/{id}/schedule` | **Existing** (28_timeline §4). Every calendar write uses it. |

`GET` takes `from` and `to` (`YYYY-MM-DD`, inclusive) plus the shared
`IssueFilter` query string, so the calendar narrows with the same controls as
every other view.

## 5. UI

Route `/projects/{id}/calendar`, a tab beside Timeline. Built to Stitch 15,
15b, 15c v2 and 15d v2 (ADR-0071; departures UI-63).

- **Header** — one line: the month ("November 2026", or "Nov 16 – 22, 2026"
  in week view) as the page heading, round `‹` `›` buttons and **Today**; the
  Issues filter row without Project and Sort (search, Type, Assignee, "+ More
  filters", the "Open only" chip, BR-16); Month · Week on the right.
- **Month grid** — a weekday header row; seven columns from Monday; six week
  rows; days outside the month dimmed; weekends tinted; today a filled violet
  circle. **Week view** — the header carries the dates ("TUE 17") and today's
  column is tinted.
- **Bars** — a pale status tint with a 3px status accent and dark text
  (BR-15), the key in mono then the title; a dot for HIGHEST and HIGH only;
  ← and → when a week boundary cuts the bar; struck through when Done; the
  assignee's avatar (16px, 18px in week view) after the title, or a dashed
  circle when unassigned, with the name in the tooltip (BR-22).
- **Overflow** — "+N more" opens a popover beside the day: "Wed, Nov 25 · 15
  issues", each with type, key, title and status, each opening the issue.
- **Unscheduled panel** — a **sidebar beside the grid**, not below it: a
  six-week month is taller than a laptop viewport, and a drop target you have to
  scroll to mid-drag is not a drop target. "Unscheduled N" with the true total
  (BR-17), "Drag onto a day, or pick a due date.", four rows each with a grip,
  type, key, title and a due-date field that schedules on pick — a drag-only
  control is unusable without a mouse. A start already set is kept (BR-18).
  "Showing 4 of N · View all N →".
- **Drop feedback** — the target cell highlights while a drag is over it.
- **Truncation notice** — when the cap bites, say so and point at the filter.

## 6. Acceptance Criteria

1. An issue with a due date and no start renders as a one-day bar in that day's
   cell, in both month and week view.
2. An issue spanning five days renders as ONE bar covering five columns, not
   five bars.
3. An issue spanning a week boundary renders as one segment per week row, each
   marked as continuing.
4. Two overlapping issues occupy different lanes and never draw on top of each
   other.
5. A day with more issues than the cap shows exactly the cap plus a "+N more"
   that opens the rest, and only the crowded day says so — a busy Wednesday must
   not put "+2 more" on an empty Friday.
6. Dragging a three-day bar onto a new day moves both dates and preserves the
   three-day duration; it survives reload.
7. Dropping an issue from the unscheduled panel onto a day sets its due date to
   that day and removes it from the panel.
8. Clicking a bar opens the issue; a drag never does.
9. A VIEWER (and a non-member of the same org) sees the calendar and cannot
   drag anything; the API refuses their schedule call with 403.
10. A project in another organization is a 404.
11. An archived project is read-only (409), and a stale version is a 409.
12. Month navigation moves by whole months — 31 January plus one month is 28
    February, not 3 March — and Today returns to the current one.
13. The calendar opens on the whole project's open work; the filter bar shows
    "Open (not done)" and one click clears it.
14. Every issue the API returns for the window is either drawn on the grid or
    counted in a "+N more" — and opening that day lists it in full. Nothing is
    unreachable.
15. The panel's count is the true number of undated issues under the filter,
    even when it holds only the first 50 (BR-17).
16. An issue with a start and no due date is in the panel; picking a due date
    on or after its start draws it with the start kept, and a day before the
    start is refused with the start named (BR-18).
17. Every bar carries its assignee's avatar or initials, or a dashed circle
    when unassigned; hovering it names the person, and a screen reader hears
    "…, assigned to <name>" or "…, unassigned" on the focused bar (BR-22).

## 7. Validation

`calendarWindowSchema` — `from` / `to` as `YYYY-MM-DD`, `to` on or after
`from`, and a window no wider than 62 days (a six-week month view plus slack;
wider is a report, not a calendar).

Writes reuse `scheduleIssueSchema` (28_timeline §7) unchanged.

## 8. Future Scope

Day view, drag-to-resize, configurable week start, showing sprints as all-day
banners, Google/Outlook sync, an iCal subscription feed, recurring issues, and
a personal cross-project calendar ("everything assigned to me").
