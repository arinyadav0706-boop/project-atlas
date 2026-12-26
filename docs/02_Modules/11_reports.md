# Module: Reports

**Status:** v3.1 (committed scope, ADR-0091) · **Owner:** Founding CTO · **Last Updated:** 2026-12-27

## Overview

Five reports per project: velocity, sprint burndown, status breakdown, cycle time and work flow (v3.0). The first three were the baseline: velocity, status breakdown, and cycle
time. Status reads existing `Issue` data; cycle time reads the
`ISSUE_STATUS_CHANGED` entries already written to `AuditLog` for this purpose
(`docs/03_Database/01_Database_Design.md §2.13`). Velocity and burndown also
read **`sprint_scope_issues`** (v3.1, ADR-0091): a sprint's committed scope,
recorded when it starts, and each issue's outcome, recorded when it completes —
written by the sprint lifecycle (07_sprint BR-3a), read-only here.

Architecture: **ADR-0020** — a pluggable **report registry** (`REPORTS` map of
`ReportDefinition`s). The API dispatches by report id; the UI renders by
`chartType`. Adding a future report (burndown, CFD, cycle/lead distributions,
workload, epic progress, release, custom) is a new registry entry — no refactor.
Reports compute on demand from live data (no aggregate tables); a compute-cache
is the documented scale seam.

## Business Rules

- BR-1 (Velocity, v3.1 ADR-0091): the **8 most recently completed** sprints,
  "most recent" by `completedAt` — when it was actually completed, not its
  planned end; sprints completed before 2026-12-27 have no `completedAt` and
  come before every recorded one, by planned end. Each reports **committed vs
  completed** and what **carried over**, in points and issues, plus scope
  `added` and `removed`, from the scope rows: committed = rows written at start;
  completed = rows `DONE`; carried over = rows `CARRIED_OVER`; added =
  `committed = false`; removed = committed rows `REMOVED`. Identity: committed +
  added − removed = completed + carried over. Sizes are those frozen in the rows,
  so a tracked sprint's figures stop moving when its issues are later edited.
  A sprint that started before scope tracking (`scopeTracking: NONE`) keeps the
  v1 figure — Done issues in it now — and null committed fields.
- BR-2 (Status Breakdown): live count of non-deleted issues per `status`
  for the project, computed on read (no caching needed at V1 scale).
- BR-3 (Cycle Time): for issues that reached `DONE` within a trailing
  window (default 30 days, `windowDays` in the response), compute the time
  between their first `AuditLog` entry transitioning *into*
  `IN_PROGRESS` and their first entry transitioning *into* `DONE`;
  average across the sample, report `sampleSize` alongside so a
  small-sample average isn't presented as if it were statistically solid.
  Also returned (audit A-10): `medianDays`, shown beside the mean because a
  few long-lived issues drag the mean up; and `doneCount`, every issue that
  reached Done in the window, so an empty sample says why — "12 reached Done
  but none has a recorded move into In Progress" is not "nothing was done".
  The card's ⋯ says "Open all done issues, recently updated first": the list
  has no done-date filter (UX-15), so it does not pretend to be the sample.
- BR-4 (Sprint Burndown, **ADR-0037**, v2 **ADR-0091**): remaining work at the
  sprint's start and at the end of each UTC day, against a straight ideal line.
  - **Scope (v2):** starts from the **committed scope** recorded at start.
    Membership is replayed from `ISSUE_SPRINT_CHANGED` after the snapshot (and
    issue creation into the sprint, and soft deletion), so each point carries
    `scope`, `added` and `removed` that day and `remaining = committed + added −
    removed − done`. A **completed** sprint's last point is read from the
    outcome rows, so it ends at what **carried over**, not at zero.
  - **Scope tracking** travels with the result: `AT_START`; `LATE` — a sprint
    running when the 2026-12-27 migration ran, snapshotted then
    (`scopeRecordedOn`), holding that scope on earlier days; `NONE` — started
    before scope tracking: v1's cohort, the issues in the sprint **now**, and the
    chart says "Started before scope tracking; shows current contents."
  - **Subtasks** are not scope in v2 (26_subtasks BR-5); v1 counts them as before.
  - **Status is replayed exactly**, not approximated: `ISSUE_STATUS_CHANGED`
    rows carry `beforeData` as well as `afterData`, so the state before the
    first recorded change is known rather than assumed. History is read by
    status category, so renamed statuses count (12_Metrics §Shared vocabulary).
  - **Unit is the viewer's choice** — `points` (default, matching velocity) ·
    `issues` (always populated, for teams that don't estimate) · `hours`.
    Nulls contribute 0 and are counted, never imputed.
  - **Two counters always travel with the result:** `unsized` (no value for the
    chosen unit — the line is a floor) and `untrackedDone` (Done now with no
    recorded DONE transition, so replay counts them done from day one).
  - A sprint that has not started, or has no dates, returns **no series and a
    reason** — never a flat line presented as progress.
  - **Dates and the planned end (v3.0, ADR-0066; v3.1, ADR-0091):** the result
    carries the sprint's `startDate` and `endDate`. `points` are a **start
    point** (`start: true`) then each day's end to the planned end; days after
    today have `remaining: null`. The ideal runs from scope at the start point
    to zero at the end of the last planned day, so even a one-day sprint's
    ideal reaches zero. An active sprint past its end runs on to today ("overdue
    by N days"); a completed one runs to its completion day — on past the end
    if closed late (ideal at zero), stopping short if closed early.
  - **Before any sprint has run** the next planned sprint (head of the
    Backlog queue) is selected, with its dates and `reasonCode`
    `NOT_STARTED` (or `NO_DATES`; `NO_SPRINT` when there is none), so the
    card can say "Sprint 1 hasn't started — the burndown begins on Mon Dec 7".
  - `ISSUE_SPRINT_CHANGED` is audited on single moves, and since 2026-12-14 on
    bulk edit, sprint completion and sprint deletion; v2 replays it. The
    completion's own moves are not removals: the outcome rows decide the end.
- BR-6 (**Work flow**, v3.0, ADR-0066, 12_Metrics §9): a Sankey from every
  live issue → its type → its path (Not started, Straight through, Sent back)
  → its stage now, for the project or one sprint (`sprintId`). "Sent back" is
  any recorded move to an earlier stage, Done → anything included. Issues
  outside To do with no recorded change are `untracked`: counted as straight
  through and stated on the card. The stage column equals the status
  breakdown for the same scope. Grouped in Postgres; never loads history
  into the app.
- BR-7 (**KPI strip and header chip**, v3.0): four tiles, each read from a
  report already on the page and never computed separately: sprint progress
  (burndown's last drawn day against the scope in the sprint that day, points,
  or issues when the sprint has no points), average velocity (mean of the bars shown), cycle time, and open
  issues (status breakdown). The header chip names the burndown's sprint and
  dates, or "planned · starts Mon Dec 7".
- BR-9 (**Click-through**, audit A-9, A-11, A-18; 05_UI/03 rule 11): a
  velocity bar (anywhere in its column) opens that sprint's done issues, and
  the ⋯ menu lists the same link per sprint, newest first — not every done
  issue in the project. A status slice or legend row opens that status's
  issues. Work flow's type and stage nodes are hit across their label and bar,
  at least 24px tall, so a pointer reaches them (they were keyboard-only).
  The velocity response carries each sprint's `id` for this.
- BR-8 (**Motion**, v3.0, ADR-0066): charts draw in once on first paint
  (700 ms at most, never on refetch); Work flow's dots drift along its
  ribbons. All motion stops under reduced motion, off screen and in print.
- BR-5: reports are read-only and respect the same project-visibility
  rules as everything else (any authenticated employee can view, per
  `03_projects.md` BR-7).

## Database

Reads `Issue`, `Sprint` (`completedAt`, `scopeSnapshotAt`, `scopeSnapshotLate`),
`SprintScopeIssue` and `AuditLog` (`ISSUE_STATUS_CHANGED`, `ISSUE_SPRINT_CHANGED`)
— see `docs/03_Database/01_Database_Design.md §2.6a, §2.13`. Reports write
nothing; the scope rows are written by the sprint lifecycle (ADR-0091).

## API

`GET /projects/{projectId}/reports/velocity`,
`GET /projects/{projectId}/reports/status-breakdown`,
`GET /projects/{projectId}/reports/cycle-time` — `docs/04_API/openapi.yaml`.
Every report also runs through `GET /projects/{projectId}/reports/{reportId}`:
`burndown` takes `sprintId` and `unit`, `work-flow` takes `sprintId`
(v3.0). v3.1 adds to `VelocityReport` (`completedAt`, committed / carried-over /
added / removed, `scopeTracking`) and to `BurndownReport` (`start`, `scope`,
`added`, `removed` per point; series `committed`, `added`, `removed`,
`carriedOver`; `scopeTracking`, `scopeRecordedOn`).

## UI

Screen #12 in `docs/05_UI/02_Screens_and_Information_Architecture.md`. Every
chart is built from the shared ECharts option builders (**ADR-0036**) — the
Recharts candidate noted here originally was superseded.

- **Velocity** — bar, completed points per finished sprint, with committed
  as a dashed ghost bar behind it where scope was recorded (ADR-0091).
- **Sprint burndown** — line, remaining vs. ideal (ADR-0037). The only
  interactive report: a **sprint picker** and a **Points / Issues / Hours**
  toggle, both refetching this card alone rather than reloading the page.
  Beneath it, in the same place the workload page states its unestimated
  warning, sit the scope note (how the sprint's scope is known: at start, late,
  or "Started before scope tracking; shows current contents") and the two
  honesty counters. A sprint that
  cannot be plotted renders the reason, not an empty chart.
- **Status breakdown** — donut over every live issue, Done included.
- **Cycle time** — a single stat card with its sample size; not a canvas,
  because one number is not a chart.

### Stitch 16 (v3.0)

- **Header:** "Live from this project's issues and sprints" and a chip with
  the burndown's sprint ("Sprint 24 · Nov 10–21", or "Sprint 1 · planned ·
  starts Mon Dec 7").
- **KPI strip** (BR-7): four tiles with a 40px duotone icon tile each:
  progress (blue, with a bar), average velocity (violet), cycle time
  (orange), open issues (green). A tile with no data shows "—" and why.
- **Work flow** (BR-6), full width under the strip: "All live issues" or the
  active sprint; column heads ("148 issues · by type · 19% sent back · 50
  done · 98 open"); hovering a ribbon highlights its path; type and stage
  nodes link to the issue list with that filter; "View as table"; the table
  replaces the chart below 900 px, where the toggle is hidden. Footer: the definition of "sent back" and
  the scope, plus the untracked count when it isn't zero.
- **Sprint burndown:** a small progress ring by the title; sprint picker and
  Points / Issues / Hours; a gradient area under Remaining, a dashed ideal to
  the sprint's end and a "Today · 20 pts left" marker; the first x label is
  "Start". When scope moved, a violet **Scope** step line with each day's net
  change ("+5", "−3") and a Scope legend chip; the tooltip says "scope 18 pts
  (+5 pts added)". The scope note and the counters as chips; the basis line
  "Sprint 24 · Nov 10–21 · 13 pts committed · +5 pts added · 10 pts carried
  over" (v1: "… · 62 pts in the sprint now").
  Not started: an icon, "Sprint 1 hasn't started" and the start date (16b).
- **Status breakdown:** a thick donut with the total in the hole, a legend
  with counts and percentages, a 100% bar under it, and "All live issues,
  Done included".
- **Velocity:** gradient bars with value labels, the latest sprint in full
  colour and tagged "Latest", the average as a dashed line whose label never
  covers a bar's value; "Completed points · N completed sprints, by
  completion", then "outlined = committed: 3 of 13 pts done, 10 carried over"
  across the sprints that recorded scope (and "(2 of 8 sprints recorded scope)"
  when not all did). The tooltip: "Sprint 5 · 3 of 13 pts committed · 10
  carried over · 2 issues". Empty: "No
  completed sprints yet". On a phone (under 640 px) the sprint names are
  angled and the average moves from the callout to the footer ("dashed line
  = avg 242 pts").
- **Cycle time:** the number in an orange ring, "Average In Progress → Done",
  "based on N issues done in the last 30 days"; "Trailing 30 days · from
  status history". Empty: a grey ring and "Not enough data".
- **⋯ on each of the four cards** (Stitch 16; 2026-12-16, Arin: every ⋯
  gets one real action) opens the project Issues list with the card's
  question as its filter: Sprint burndown → **Open sprint in Issues** (the
  chosen sprint); Status breakdown → **Open in Issues** (every issue, by
  status); Velocity and Cycle time → **Open done issues** (`status=DONE`).
  No new filter or API: these are the list's existing URL parameters.

## Acceptance Criteria

- Given issues whose history moved In review → In progress, Done → To do,
  and To do → To do (another To do status), when Work flow is requested, then
  the first two are Sent back and the third is Not started.
- Given an issue in progress with no recorded status change, when Work flow is
  requested, then it counts as Straight through and in `untracked`.
- Given any project, when Work flow and the status breakdown are requested,
  then the stage totals equal the status counts.
- Given a project whose only sprint is planned with a start date, when the
  burndown is requested, then it selects that sprint, returns its dates, no
  series and `reasonCode = NOT_STARTED`.

- Given a project with 3 completed sprints, when the velocity report is
  requested, then it returns committed vs. completed points per sprint in
  chronological order of completion (ADR-0091).
- Given a sprint started with 13 points, of which 3 were done and 10 were still
  open at completion, when the burndown and velocity are requested, then the
  burndown starts at 13 and ends at 10 (`carriedOver = 10`), and velocity shows
  13 committed, 3 completed, 10 carried over.
- Given an issue moved into an active sprint mid-sprint and another moved out,
  when the burndown is requested, then the day each moved shows it in `added` /
  `removed` and `remaining = committed + added − removed − done`.
- Given a sprint whose start and end fall on the same day, when the burndown is
  requested, then the ideal is `[committed, 0]`.
- Given two completed sprints where the later-planned one was completed first,
  when velocity is requested, then they are ordered by completion.
- Given a sprint completed before 2026-12-27, when its burndown is requested,
  then `scopeTracking = NONE` and the card says "Started before scope tracking;
  shows current contents."
- Given a project with issues in all four statuses, when the status
  breakdown report is requested, then the counts sum to the project's
  total non-deleted issue count.
- Given fewer than 5 issues completed in the trailing window, when the
  cycle-time report is requested, then it still returns a value but
  `sampleSize` makes the small sample visible in the UI (e.g. "based on 3
  issues" caveat rendered, not hidden).

## Validation

Query params: none required beyond `projectId` path param; future date-range
params (Future Scope) would be Zod-validated the same as any other query
input.

## Future Scope

- ~~**Burndown v2**~~ — shipped 2026-12-27 (ADR-0091, v3.1): committed scope
  plus membership replay.
- ~~`sprint_daily_snapshot`~~ — superseded by ADR-0091 (scope rows at start and
  completion plus the event replay answer the same questions without a job).
- Home's burn-up on the v2 replay (RP-10); estimate changes as scope change
  (RP-11); sprint predictability `completed ÷ committed` (RP-13).
- Cumulative flow diagram.
- Work flow by path in the issue list ("sent back" as a filter), so path
  nodes can link too (ADR-0066).
- Custom/user-selectable date ranges (today: fixed trailing windows).
- Cross-project rollup reports.
- CSV export.
