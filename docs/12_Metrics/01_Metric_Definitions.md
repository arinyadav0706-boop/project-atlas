# 01 — Metric Definitions (the calculation reference)

**The single source of truth for how every number in EAGLES is calculated.**
If a figure appears on a screen, in a report, or in an export, its definition
lives here — in plain English *and* as an exact formula, with the inputs it
reads and the cases it excludes.

## Why this document exists

Two people looking at "velocity 34" must mean the same thing, and a client
asking "how did you get that?" must get one answer, not three. Reports are also
the easiest place in a product to be quietly wrong: a metric that silently
excludes a row, or averages away an empty sample, is worse than no metric —
people make staffing and delivery decisions on these numbers.

## Rules (non-negotiable)

1. **Define before you build.** A new metric gets an entry here *first*, in the
   same change as (or before) its code. No metric ships undefined.
2. **One definition, one implementation.** If two screens show "remaining
   work", they call the same function. Duplicated arithmetic is a defect.
3. **Never impute.** Missing data is reported as missing (`null`, or a separate
   "unestimated" count) — never silently replaced with 0, an average, or a
   guess presented as fact.
4. **Empty sample ⇒ `null`, not `0`.** "No completed issues yet" and "cycle
   time is zero days" are different statements. Metrics that average expose
   their `sampleSize`.
5. **State the window and the scope.** Every metric names its time window
   (or says "live") and whether it is project-scoped or organization-scoped.
6. **Deleted is invisible.** Every query filters `deletedAt IS NULL`. Soft
   deletes never appear in any metric.
7. **Tenant scope always.** Every metric is filtered to the caller's
   organization (F-1), and to what their role may see.
8. **The organization's day** (ADR-0095, replacing "UTC everywhere",
   decided 2026-12-27). "Today", "this week" and every day boundary a metric
   draws are on the organization's clock: the time zone of the timesheet
   policy in force, UTC when there is none (`shared/lib/org-day.ts`,
   `orgClock`). Dates stored as dates (due, start, work, sprint dates) are
   compared as dates. Timestamps are compared with the instant the org day
   began (`zonedDayStart`). A timestamp's own label ("2 h ago") is
   presentation and may use the reader's zone. The burndown was the last
   metric to sample UTC days; since 2026-12-28 its days are the org's too
   (§6, TZ-3).

---

## Shared vocabulary

These terms mean exactly this, everywhere:

| Term | Definition |
|---|---|
| **Live issue** | `Issue.deletedAt IS NULL`, in a project with `deletedAt IS NULL`, in the caller's organization. **For workload (§2, Home's personal queue) the project must also not be `ARCHIVED`** (decided by Arin 2026-12-27): work left open in an archived project is not going to be done, so it is not anyone's load. The cross-project Issues list already reads active projects only, so Workload's links agree with it. |
| **Open issue** | A live issue whose `status ≠ DONE`. |
| **Overdue** | An open issue whose `dueDate` falls on a day **before today**. Work due today is not overdue until tomorrow. "Today" is the organization's (rule 8), the same day the Timeline, Calendar, timesheets and the work-log "not in the future" rule use (ADR-0095); in India an issue due Monday is overdue from 00:00 IST Tuesday, not 05:30. |
| **Due today** | An issue whose `dueDate` falls on **today** (one day on the organization's clock, rule 8). Every status counts, as with Due this week: the filter `due=TODAY` leaves "open" to `openOnly`, and "due today, by whom" on the Issues page is `due=TODAY&openOnly=true` grouped by assignee (04_issues BR-19). Work due earlier is **Overdue**, not due today. |
| **Due this week** | An open issue whose `dueDate` falls from this Monday to this Sunday, on the organization's clock (rule 8). Work due earlier and still open is **Overdue**, a separate figure, not part of this one; an issue due this Monday that is still open on Wednesday is both, and both statements are true. Home's Due card uses it with the period on This week, and shows Overdue beside it (ADR-0067; decided 2026-12-26, 10_Interaction_Audit A-5). The issue filter `due=THIS_WEEK` is the same days; it leaves "open" to `openOnly`. |
| **Done** | `Issue.status = 'DONE'`. EAGLES has one terminal status; there is no separate "closed/won't do" state yet. |
| **Resolved at** | `Issue.resolvedAt`: when the issue last entered Done from another category (ADR-0088). A move between two Done statuses keeps it; leaving Done clears it, so it is non-null exactly when the issue is Done. Jira's Resolution date. The issue filter's `completedFrom`/`completedTo` are the organization's days on it (ADR-0095), both included. Shown as that same organization's day — "Resolved Dec 22" on the issue page and drawer, and the Issues page's Resolved column (04_issues BR-17a) — so the date a person reads is the day the filter and Home's Completed count it on. |
| **Status in history** | The **category** in an `ISSUE_STATUS_CHANGED` row, never the status name. Rows since 2026-08-22 store `{status: name, category}`; older rows store the category in `status`. Both are permanent, so always read them through `statusCategoryOf` (`features/workflow/lib/status-history.ts`). |
| **Estimate** | `Issue.estimateMinutes` — original effort in **minutes**, set by a project LEAD (ADR-0030). May be `null`. |
| **Logged** | `SUM(WorkLog.minutes)` for live work logs on the issue. Time actually spent. |
| **Remaining** | `max(estimate − logged, 0)` for an estimated issue; **0** for an unestimated one, which is counted separately. |
| **Story points** | `Issue.storyPoints` — relative size, unrelated to clock time. `null` counts as 0 in sums. |
| **Working week** | `Organization.workingMinutesPerDay × Organization.workingDaysPerWeek` — set per organization in Admin → Organization, default 8 h × 5 d = 2400 min (ADR-0034 amendment). A 6-day company's "week" is 6 days. Still org-wide, not per person (backlog WL-1). |
| **Issue types** | `EPIC`, `STORY`, `TASK`, `BUG`. Unless a metric says otherwise, **all four are included** — epics are issues too, and excluding them silently would understate counts. |

---

## Implemented metrics

### 1. Remaining work (per issue)

- **Question:** how much effort is still ahead on this issue?
- **Formula:** `remaining = estimate == null ? 0 : max(estimate − logged, 0)`
- **Inputs:** `Issue.estimateMinutes`, `SUM(WorkLog.minutes WHERE deletedAt IS NULL)`
- **Edge cases:** overrunning the estimate yields **0**, never a negative — a
  negative would silently cancel out a colleague's real load in any sum.
  Unestimated yields 0 *and* is flagged.
- **Where:** `src/features/workload/lib/capacity.ts` → `remainingMinutes()`
- **Tested:** `capacity.test.ts`

### 2. Workload (per person, per team)

- **Question:** who is overloaded, and who has room?
- **Scope:** one team's **direct members**, across **every project** in the
  organization. Live, not windowed.
- **Formulas:**
  - `remainingMinutes = Σ remaining(open issues assigned to them)`
  - `weeksOfWork = round(remainingMinutes ÷ weeklyCapacity, 1 dp)`, where
    `weeklyCapacity` is the organization's configured week — **display only**
  - `unestimated = count(open issues with estimate = null)`
  - bands: `IDLE` (no open issues) · `LIGHT` (< 0.5 wk) · `BALANCED`
    (0.5–2 wk inclusive) · `OVERLOADED` (> 2 wk), judged on the **unrounded**
    `remainingMinutes ÷ weeklyCapacity` (2026-12-27; banding the rounded value
    put the Overloaded line near 82 h of a 40 h week). 80.5 h shows "2.0 wk"
    and is Overloaded.
  - `estimatedMinutes = Σ estimate` and `loggedMinutes = Σ logged`, both over
    the person's **open estimated** issues only (2026-12-27). Time logged on an
    unestimated issue has nothing to be compared with and is in neither, so
    the pair is like for like. `remaining ≠ estimated − logged` whenever an
    issue has overrun: that issue adds 0 to remaining and its whole log to
    logged.
  - `points = Σ storyPoints` over the person's open issues (`null` = 0); the
    team's points are the sum of its rows.
  - `unassigned = count(open issues with no assignee)` in the projects the
    team has open work in (at most the 50 with the most remaining), or in the
    lead's project — nobody's load, so in no row (21_workload BR-19).
- **Scopes:** a team's direct members across every project (default); or, for
  a project lead, one project they lead — its active members and anyone
  else assigned open work there, counting **that project's work only**
  (21_workload BR-17). The picker's member counts count active accounts only.
- **Active sprints filter** (21_workload BR-18): when on, only open issues in
  a sprint whose status is `ACTIVE` count, in every figure above.
- **The time-phased grid's current week** is measured against the working
  days left in it, today included, not a whole week: effort is spread from
  today, so that column cannot hold more (21_workload BR-13a, audit A-16).
  A column with no working days left has capacity 0: its percentage is
  undefined ("no days left") and any minutes in it are **over capacity**.
  `overCapacity = minutes > capacity` for every cell, decided before any
  rounding.
- **A grid cell's issues** (21_workload BR-22, WL-5): each listed issue's
  `minutes` is its share of that one cell, from the same per-issue
  allocation the grid sums (`lib/allocation.ts`): `Σ shares = cell`. An issue
  is listed in every cell its effort spreads into, with that cell's share
  there, and in no cell when it adds 0 minutes (unestimated or overrun).
  **The totals** (BR-23, WL-12) use the same allocation: a person's Total
  lists each issue with the sum of its column shares (its whole remaining,
  BR-14), `Σ = totalMinutes`; a Total-row figure lists the column's shares
  across every person of the grid, `Σ = Σ` of that column's cells. Paged 50
  at a time (WL-13); `minutes` and the issue count are always the whole
  cell's, never the page's.
- **Excludes:** Done issues, soft-deleted issues and work logs, deactivated
  accounts, issues in archived projects, and issues in other organizations.
- **Deliberately not counted:** unestimated issues contribute **no** effort, so
  a team that does not estimate reads as light. The UI states this explicitly
  rather than inflating the number.
- **Same work, different verdict:** 100 hours queued is 2.5 weeks (Overloaded)
  at a 40-hour company and 2.1 weeks at a 48-hour one. Every view prints the
  week it used, so the number is never unexplained.
- **Shown:** the Workload page (every figure above); **Home's Team load**
  panel (02_home BR-28, ADR-0100): the default team's band counts, the first
  five names per band with their weeks, and `unestimated`, mapped from the
  same `getWorkload` call with no arithmetic of its own — the middle band is
  `BALANCED` (called Balanced on both), and Has room holds `IDLE` then `LIGHT`
  (21_workload BR-21).
- **Where:** `src/features/workload/services/workload.service.ts`,
  `lib/capacity.ts` · **Spec:** `docs/02_Modules/21_workload.md` · **ADR-0034**
- **Tested:** `workload.service.test.ts`, `allocation.test.ts`, `workload.integration.test.ts`,
  `workload-cell.integration.test.ts` (the cell oracle)

### 3. Velocity (committed vs completed, ADR-0091)

- **Question:** how much did this project set out to do each sprint, how much
  did it complete, and how much carried over?
- **Scope:** one project; the **8 most recently completed** sprints by
  `Sprint.completedAt` (when it was actually completed — not its planned end),
  ordered oldest → newest for the chart. Sprints completed before 2026-12-27
  have no `completedAt`; they rank below every recorded one, by planned end.
- **Inputs:** `sprint_scope_issues` rows (03_Database §2.6a): written for every
  live non-subtask issue when the sprint **starts** (`committed`), and at
  **completion** with an `outcome` (an issue that joined mid-sprint gets its row
  then, `committed = false`). Sizes are frozen when the row is written.
- **Formulas per sprint** (points = `Σ storyPoints`, `null` → 0; issues = count):
  - `committed` = rows with `committed = true`;
  - `completed` = rows with `outcome = DONE`;
  - `carriedOver` = rows with `outcome = CARRIED_OVER` — open at completion and
    moved to the backlog or the next sprint;
  - `added` = rows with `committed = false`; `removed` = committed rows with
    `outcome = REMOVED` (moved out or deleted before completion);
  - identity: `committed + added − removed = completed + carriedOver`.
- **History stops moving** for these sprints: reopening, re-estimating or
  deleting an issue after the close changes none of the figures.
- **Sprints without recorded scope** (`scopeTracking = NONE`: started before
  2026-12-27, or completed before it): `committed`, `carriedOver`, `added`,
  `removed` are **null**, never 0, and `completed` is the v1 figure — issues
  **currently** in the sprint with `status = DONE`, live. That figure keeps v1's
  caveat: it is present state, so reopening an issue changes it.
- **Average velocity** (Reports KPI tile and the chart's dashed line): the mean of
  `completed` over the bars shown.
- **Where:** `report.repository.ts → completedSprintVelocity`,
  `sprint-scope.repository.ts → outcomesBySprint`, `lib/velocity.ts` (pure),
  `report.registry.ts → velocity` · **Tested:** `velocity.test.ts`,
  `sprint-scope.integration.test.ts`

### 4. Status breakdown

- **Question:** how is this project's work distributed across statuses?
- **Scope:** one project, live, **all** issue types and **all** statuses.
- **Formula:** `count(*) GROUP BY status` over live issues; segments always
  render in the fixed order To Do → In Progress → In Review → Done, with
  absent statuses shown as 0.
- **Note:** this **includes Done**, so the total is every live issue in the
  project, not just open work.
- **Where:** `report.repository.ts → statusBreakdown`

### 5. Cycle time

- **Question:** once we start an issue, how long until it's finished?
- **Changed 2026-12-27** (Arin's decision, interaction audit; ADR-0092). It
  used to measure `first IN_PROGRESS → first DONE` over issues with *any*
  audit move into Done in the window. Two failures: an issue started 60 days
  ago, finished 50 days ago, reopened and finished again 5 days ago was
  measured to its **first** finish (10 days, and sampled in the wrong window);
  an issue finished, reopened and **open today** still counted as done.
- **Sample:** issues **Done now** whose **Resolved at** (ADR-0088) falls in the
  window. One project and the last `windowDays` whole days on the
  organization's clock (rule 8), today included (default 30, clamped 1–365), on its Reports tab; every active
  project, by week, on the Delivery page (§13). Each issue counts once, on its
  latest finish, exactly as throughput counts it.
- **Start:** the issue's **first** recorded move into an In Progress-category
  status (`ISSUE_STATUS_CHANGED`, read through `statusCategoryOf`). First, not
  latest: rework after a reopen is part of how long the work took.
- **End:** the **last** move into Done, which is **Resolved at**: set on
  entering a Done-category status from another category, kept on Done → Done,
  cleared on leaving (ADR-0088). The audit's issue above measures 55 days.
- **Formula:** `duration = resolvedAt − startedAt` per measured issue. Reported
  in days to 1 decimal place:
  - `averageDays` (mean) — the Reports tab's headline, as before;
  - `medianDays` — the middle value; the middle pair's mean for an even sample;
  - `p85Days` — the **nearest-rank** 85th percentile: sort the durations and
    take the one at rank `ceil(0.85 × n)`. Always a duration some issue really
    took; "85% of issues finished within this many days". The Delivery page's
    headline is the median, with the 85th percentile beside it;
  - `sampleSize` — the measured issues, always returned;
  - `doneCount` — every issue in the sample's population (Done now, resolved
    in the window), measured or not (audit A-10).
- **Excludes from the measurement (still in `doneCount`):** issues with no
  recorded move into In Progress (To do → Done directly, or older than status
  history), and any whose start is not before its end.
- **Empty sample:** `averageDays`, `medianDays`, `p85Days` all `null` with
  `sampleSize = 0` — never `0`. When `doneCount > 0` the card says those issues
  skipped In Progress (or predate status history), rather than "no issues done".
- **The list:** the card's ⋯ opens
  `/projects/:id/issues?completedFrom=<first day>&completedTo=<today>`: the
  same days and the same "Done now" rule, so it lists exactly `doneCount`
  issues; the label says how many of them were measured (RP-5).
- **Depends on:** `Issue.resolvedAt`, and `ISSUE_STATUS_CHANGED` rows for the
  start. An issue resolved by a status category change has an estimated
  Resolved at (ADR-0088 §5), so its duration is a bound, not exact.
- **Where:** `reports/lib/delivery.ts → cycleTimeStats, cycleTimeOf`
  (arithmetic), `delivery.repository.ts → finishedIssues` (one row per
  finished issue with its start), `report.registry.ts → cycleTime`,
  `delivery.service.ts` · **Tested:** `delivery.test.ts`,
  `report.service.test.ts`, `delivery.integration.test.ts`,
  `reports.integration.test.ts`
- **Shown:** each project's Reports (Cycle time card), the Delivery page, and
  a dashboard's Cycle time card (25_dashboards BR-15, ADR-0097), which carries
  the Delivery page's figures for its options unchanged
  (`dashboard-delivery.integration.test.ts` compares them).

### 6. Sprint burndown

- **Question:** how much work was still open on each day of the sprint?
- **Scope:** one sprint in one project: a **start point** (the sprint as it
  began, at the start of `startDate` on the organization's clock, or when its
  scope was recorded if earlier), then the end of each **organization day**
  (rule 8, ADR-0095) `startDate → endDate` inclusive (ADR-0091 §4). Days after
  the organization's today (rule 8) carry no `remaining` (null), so the line stops at today while the ideal
  runs to the planned end (ADR-0066). A sprint without both dates has no
  burndown (`null`, with a reason) — never a chart drawn over invented dates.
- **An ACTIVE sprint past its end date is overdue, not ended** (decided
  2026-12-26, 10_Interaction_Audit A-1/A-2). Its days run on past `endDate`
  up to today, until someone completes the sprint, so the line shows the work
  still being done; the ideal keeps its planned length and stays at zero after
  `endDate`. Every surface calls it "overdue by N days", where N is today minus
  `endDate`, in calendar days (ADR-0037 §5).
- **A COMPLETED sprint runs to its completion day** (`completedAt`, ADR-0091): on
  past `endDate` if it closed late (ideal at zero), stopping on the completion
  day if it closed early. A sprint completed before 2026-12-27 has no
  `completedAt` and stops at its end date as before.
- **Scope (v2, ADR-0091)**, when the sprint's committed scope was recorded:
  - the line and the ideal **start from `committed`** — Σ size of the rows
    written at start (sizes as they were then);
  - **membership at time T**, per issue: the latest `ISSUE_SPRINT_CHANGED` into
    or out of this sprint after the snapshot and at or before T; else in if
    committed; else in from its `createdAt` if it was created straight into the
    sprint after the snapshot. Soft-deleted at or before T ⇒ out (a scope
    change that day). Subtasks are not scope, so converting a subtask to an
    issue writes `null → its sprint` and an issue becoming a subtask writes
    `its sprint → null` (RP-12, 2026-12-28);
  - each point carries `scope(D)` (Σ size of members), `added(D)` and
    `removed(D)` (Σ size of members that joined / left since the previous
    point), and `remaining(D) = committed + Σadded − Σremoved − done(D)`, where
    `done(D)` is Σ size of members Done at D;
  - a **completed** sprint's last point is the outcome rows: members = `DONE` ∪
    `CARRIED_OVER`, `remaining = Σ CARRIED_OVER` = `carriedOver`. The line ends
    at what carried over, never at zero because work was moved out;
  - sizes: a row's frozen size where one exists, else (an added issue in a
    running sprint) its size now. Re-estimates mid-sprint are not scope
    changes (backlog RP-11).
  - `scopeTracking`: `AT_START`, or `LATE` for sprints running when the
    2026-12-27 migration snapshotted them (`scopeRecordedOn`): moves before the
    snapshot are not replayed, so earlier days hold the recorded scope.
- **Cohort (v1, `scopeTracking = NONE`):** the issues **currently** in the
  sprint, subtasks included, for sprints that started before scope tracking.
  Stated on the chart: "Started before scope tracking; shows current contents."
  An issue added or removed mid-sprint is counted as if it were there all
  along, or not at all.
- **Unit** (viewer-selectable, default points):
  `points = storyPoints ?? 0` · `issues = 1` · `hours = estimateMinutes ?? 0`.
- **Formula:** `remaining(D) = Σ size(i) for each member i whose replayed
  status at the last instant of day D in the organization's zone (or at
  `completedAt` on the completion day) is not DONE`; the start point samples at
  the start. Since 2026-12-28 (TZ-3) the day is the org's, not UTC's: a
  completion at 02:00 IST counts on its own day, as on Home's Completed (§12) and
  Delivery (§13). Day ends come from `zonedDayEnd`, so a 23- or 25-hour DST day
  ends at the right instant. The completion day is the org date `completedAt`
  falls on; `startDate`/`endDate` are calendar dates and never shift.
- **Status replay is exact, not assumed.** For issue `i` at time `T`:
  1. the `afterData` category of the latest `ISSUE_STATUS_CHANGED` at or before `T`; else
  2. the `beforeData` category of the **earliest** recorded transition — the true
     prior state, which is why no starting status is ever guessed; else
  3. the issue's current status (it has never changed).
- **Ideal line:** straight from `scope` (committed, in v2) at the start point to
  zero at the end of the last planned day: at the end of planned day `i` of `N`,
  `scope × (1 − (i+1)/N)` — so a one-day sprint's ideal is `[scope, 0]` — and
  zero on any day after `endDate`. A reference, not a target; not
  working-day-aware (ADR-0037 §5).
- **Honesty counters, always returned:**
  - `unsized` — cohort issues with no value for the chosen unit. The line is a
    **floor**, not a reading.
  - `untrackedDone` — issues Done *now* with no recorded DONE transition
    (they predate audit logging). Replay counts them Done from day one, which
    drags the line down; surfaced rather than absorbed.
  - `flatReason` — when the line never moves, which of the three real causes
    produced it: `NOTHING_COMPLETED` (nothing reached Done inside the window),
    `ALL_DONE_BEFORE` (flat at zero), `NO_SIZE` (no issue carries a value for
    the chosen unit). A flat burndown is frequently *correct*; without a stated
    cause it reads as a broken chart.
- **Empty sample:** a sprint with no issues returns `scope = 0` and an empty
  series with a reason — never a chart of zeros presented as progress.
- **No sprint has run:** the next planned sprint (head of the Backlog queue) is
  selected and returned with its dates and `reasonCode = NOT_STARTED` (or
  `NO_DATES`), so the page can say when the burndown begins (Stitch 16b).
- **Sprint progress** (the Reports KPI tile): `(scope(D) − remaining(D)) /
  scope(D)` on the last drawn day D, where `scope(D)` is what is in the sprint
  that day (v2) or the cohort's scope (v1); in points, or in issues when no
  issue in the sprint has points.
- **Home's burn-up** (02_home BR-19, decided 2026-12-28, RP-10) is this
  series turned over, built by the same load and engine
  (`loadSprintHistory` + `buildSprintSeries`): per day `scope(D)` and
  `completed(D) = scope(D) − remaining(D)`, the ideal ending at `committed`,
  v1 for a sprint without a scope record. Its "completed by type" and
  Completed by assignee (BR-23) are the members on the last drawn point (the
  series' `members`), so they add up to the line. The previous-sprint
  comparison is the share of each day's own scope.
- **Where:** `src/features/reports/lib/burndown.ts` (pure: `buildScopeBurndown`
  v2, `buildBurndown` v1), `sprint-scope.repository.ts`,
  `report.repository.ts → sprintCohort, statusHistory`,
  `report.registry.ts → loadSprintHistory, buildSprintSeries, burndown`,
  `report.service.ts → sprintReplay` (Home)
- **Tested:** `burndown.test.ts`, `burndown.scope.test.ts`, `burndown.zone.test.ts`,
  `sprint-scope.integration.test.ts` · **ADR-0037, ADR-0091, ADR-0095**

### 7. Time tracking totals (per issue)

- **Formulas:** `logged = Σ WorkLog.minutes` (live only);
  `remaining = estimate − logged`, **negative when over** — shown as
  "Over by N", never clamped to 0 (19_time_tracking BR-6): a clamped overrun
  reads as "on budget, finished", which is exactly what it isn't. Null when
  there is no estimate. Progress is shown as Estimate / Logged / Remaining,
  never as a single percentage that would hide an overrun.
- **Subtask roll-up (26_subtasks BR-11):** the same three figures over a parent
  and its subtasks — Σ estimates, Σ live logs on every issue in the tree, and
  their difference, negative when over. E.g. a 60m parent + a 120m subtask with
  90m logged → 90m remaining.
- **Where:** `src/features/time-tracking/` (per issue),
  `src/features/issues/lib/subtask-rollup.ts` (roll-up) · **Spec:**
  `docs/02_Modules/19_time_tracking.md`, `26_subtasks.md` · **ADR-0030**
- **Tested:** `summary.test.ts`, `subtask-rollup.test.ts`,
  `time-tracking.integration.test.ts`

### 8. Project figures (Projects page)

- **Question:** how big is each project, and how far along is it?
- **Scope:** one project, live. All issue types and subtasks count.
- **Open issues:** live issues whose status category is not Done.
- **The bar (cards):** live issues in three parts, as Stitch 05 draws it: to do,
  in progress (In Progress and In Review together) and done. The text above it
  names the same three, so they always add up to the whole bar; its spoken label
  and tooltip give In Review on its own. Open issues = to do + in progress.
- **Active sprint:** done ÷ all live issues in the project's `ACTIVE` sprint, by
  count (not points), rounded to a whole percent. It never shows 100% while an
  issue is still open. A sprint with no issues shows 0%.
- **Members:** everyone with a live membership, whatever their role. **Lead** is
  the longest-standing lead; "+1" means there are others.
- **Where:** `project-directory.repository.ts`, `project-directory.service.ts`

---

### 9. Work flow (sent back)

- **Question:** what kind of work comes in, how much of it gets sent back, and
  where is it now?
- **Scope:** every live issue in one project, or in one sprint of it; all
  types, subtasks included, Done included. The total equals the status
  breakdown's for the same scope.
- **Stage order:** To do < In progress < In review < Done, by **category**
  (shared vocabulary: status in history). Moves between two statuses of the
  same category are not moves between stages.
- **Path**, first match wins:
  1. **Sent back** — at least one recorded `ISSUE_STATUS_CHANGED` whose
     `afterData` stage is earlier than its `beforeData` stage. Reopening a Done
     issue counts.
  2. **Not started** — in a To do stage now, and no recorded change ever
     reached another stage.
  3. **Straight through** — everything else.
- **Untracked:** an issue outside To do with no recorded status change moved
  before history existed (or was created in a later stage), so it can't be
  classified. It counts as straight through and is counted in `untracked`,
  which the card states whenever it isn't zero.
- **Now:** the issue's current status category; equals the status breakdown.
- **Where:** `report.repository.ts → workFlowRows` (grouped in Postgres),
  `src/features/reports/lib/work-flow.ts` (pure), `report.registry.ts → workFlow`
- **Tested:** `work-flow.test.ts`, `report-work-flow.integration.test.ts` ·
  **ADR-0066**

### 10. Time reports (logged, billable, expected)

- **Question:** how many hours did these people log over this period, how much
  of it was billable, and how does it compare with the hours expected of them?
- **Scope:** one period `[from, to]` (≤ 366 days) and one set of people — the
  caller, a team with its descendants, or the whole organization — as the
  caller's time scope allows (ADR-0083 §2). Organization-scoped data only.
- **Counts:** *All logged* (every live work log, any week status) or *Approved
  only* (logs on APPROVED weeks). Every figure states which.
- **Formulas:**
  - `logged = Σ WorkLog.minutes` for live logs with `workDate` in the period,
    the people in scope, filtered by Counts.
  - `billable = Σ minutes where WorkLog.billable` — the flag stored when the
    log was written (37 BR-10), never re-resolved from today's defaults.
  - `billableShare = billable ÷ logged`; `logged = 0` → `null` ("—").
  - `expected = Σ_person Σ_day planDays(day).expectedMinutes` for every day of
    the period **up to and including today**, using the timesheet policy in
    force on that day (week start) and the organization's working week; minus
    holidays and approved leave **only when HR is connected** (37 BR-13). A
    deactivated person contributes no expected time.
  - `loggedVsExpected = logged ÷ expected`; `expected = 0` → `null` ("—").
    This is the same function My timesheet uses for "Logged / expected"
    (37 BR-16); v1's name "utilisation" is retired. **Under a project,
    activity or client filter it is `null` ("—")**: `logged` is then a slice
    of the work while `expected` covers all of it (audit T-18, 2026-12-26).
  - **One period's expected** (My timesheet, Home's My week, Team, Approvals;
    `expectedFigures` in `lib/rules.ts`, 2026-12-26): `week = Σ planDays`
    over the period, **frozen at submit** (`Timesheet.expectedMinutesAtSubmit`)
    so later policy, leave or holiday changes never rewrite a submitted week;
    `toDate = Σ planDays` for days ≤ today (capped at `week`; a past period's
    to date is its week). Shown as "of 40h this week · 24h to date"; the
    percentage stays against the week. Reports, over any range, sum the same
    day plan through today (above) and do not freeze, since a range can cut a
    period in two.
  - `daysLogged` = count of distinct `workDate` with logged minutes > 0.
- **Exclusions:** soft-deleted logs (rule 6); future days add no expected time.
  Leave, holidays and part-time contracts are not modelled while HR is not
  connected (TS-7, WL-1), and every screen showing `expected` says so.
- **Windows and time zone:** `workDate` is a calendar date (no time). "Today"
  is the date in the timesheet policy's time zone — the same day My timesheet
  treats as today (37 BR-6). Since ADR-0095 this is rule 8 itself rather than
  an exception to it.
- **Reconciliation:** grouped by person, project, activity or client, one
  period's rows sum to the same `logged` and `billable` (the "No project" /
  "No client" rows carry the rest).
- **Where (build):** `src/features/timesheets/lib/` (reuses `planDays`) ·
  **Spec:** `docs/02_Modules/36_time_reports.md` v2.0 · **ADR-0085**

### 11. My Day progress ("3 of 5 done")

- **Question:** how far through today's plan am I?
- **Scope:** the signed-in person's own plan for the organization's today
  (40_my_day BR-2); private, never aggregated or shown to anyone else
  (BR-12).
- **Formula:** `done / total`, where *total* is the plan items **shown**
  (issue and project live and visible, BR-9) and *done* is those ticked in My
  Day **or** whose issue is in a `DONE`-category status (BR-6). An item whose
  issue was deleted or became invisible is in neither number.
- **Empty sample:** no pill when the plan is empty.
- **Where:** `my-day.service.ts → build` · **Tested:**
  `my-day.service.test.ts`, `my-day.integration.test.ts` · **ADR-0093**

---

### 12. Completed (Home)

- **Question:** how much of my work did I finish in this period?
- **Scope:** live issues assigned to me, in my member projects (02_home BR-7),
  all types, subtasks included.
- **Formula:** count of those issues whose **Resolved at** falls on one of the
  period's days on the organization's clock (rule 8): since Monday; since my sprint's first day; the last 30
  days including today. Each issue counts **once, on its latest finish**:
  - reopened and finished again in the window: once;
  - finished last week, reopened and finished again this week: this week only;
  - finished, then moved between two Done statuses: on its first finish;
  - finished in the window and reopened since: not counted (it is not done).
- **Compared with:** the same count over the window before (last week up to
  the same weekday and time; the same span before the sprint; the 30 days
  before). Same rule, so an issue finished then and reopened since is not in
  the comparison either.
- **Sparkline:** the same issues by the organization's day of Resolved at.
- **The list:** the card opens `/issues?assigneeId=<me>&completedFrom=…&completedTo=…`
  over the same days and projects, so the number and the list are one query
  (audit H-14).
- **Why not "moves into Done":** until 2026-12-27 this counted issues
  currently Done with any audit move into Done in the window. That has no
  list a filter can express, counted a re-finished issue in two windows, and
  counted a Done → Done drag as finishing again. The burndown (§6) still
  replays the audit log, because it asks about the path, not the current
  state. Cycle time (§5) reads the audit log only for its start, and throughput
  (§13) not at all (since 2026-12-27).
- **Where:** `home.repository.ts → completed`, `home.service.ts → summary`,
  `home-period.ts` · **Spec:** `02_home` BR-10, BR-18 · **ADR-0088**

### 13. Throughput

- **Question:** how many issues does the team finish per week, and is that
  rising or falling? No estimates needed, so it works for teams that don't
  estimate: the honest companion to velocity.
- **Scope:** every **active** project in the caller's organization (Arin,
  2026-12-27: everyone sees all active projects, as 03_projects BR-7 lets
  everyone read each project's Reports), optionally one project and the
  assignees of one team (the team's **direct**, **active** members, as the
  issue filter's `teamId` and Workload read it — a deactivated assignee's
  issue belongs to no team; amended 2026-12-28). All issue types, subtasks and epics included, as
  Completed (§12) and the `completedFrom/To` filter include them.
- **Formula:** per week, `count(issues Done now whose Resolved at falls in the
  week)`. Live and soft-deleted rules as everywhere (rule 6).
- **The week:** Monday 00:00 to Sunday 24:00 **on the organization's clock**
  (rule 8): `deliveryWeeks` counts back from the org's today, and each week's
  instants start at `zonedDayStart(monday, zone)` — the same zone the issue
  filter's `completedFrom`/`completedTo` is read in, so a week's bar and the
  list it opens cover the same instants.
- **Range:** the last 4, 12 (default) or 26 weeks, ending with the current
  week. The current week is **partial**: drawn lighter, labelled "so far",
  and left out of the average.
- **Reopens:** an issue counts **once, in the week of its latest finish**.
  Finished in week 1, reopened, finished again in week 3: week 3 only.
  Finished and reopened since: in no week (it is not done). Moved between two
  Done statuses: still its first finish (Resolved at is kept on Done → Done).
  Earlier weeks therefore change when work is reopened — a deliberate choice
  of "what is finished" over a frozen history; a point-in-time snapshot would
  need the snapshot table of the planned metrics below.
- **Average:** `avg = Σ completed ÷ number of whole weeks`, 1 decimal place;
  `null` when the range has no whole week.
- **Not audit moves:** counting moves into Done would count a re-finished
  issue twice and a Done → Done drag as finishing, and has no list a filter
  can open (the same reasons as §12).
- **The list:** a week opens `/issues?completedFrom=<Monday>&completedTo=<Sunday>`
  (with `teamId`), or the project's own Issues page when one project is in
  scope. See §14 for whose list that is.
- **Where:** `reports/lib/delivery.ts → deliveryWeeks, weeklyDelivery,
  averageThroughput`, `delivery.repository.ts → finishedIssues`,
  `delivery.service.ts` · **Spec:** 11_reports BR-10 · **ADR-0092** ·
  **Tested:** `delivery.test.ts`, `delivery.integration.test.ts`
- **Shown:** the Delivery page and a dashboard's Throughput card
  (25_dashboards BR-15, ADR-0097), which carries the page's figures for its
  options unchanged (`dashboard-delivery.integration.test.ts` compares them).

### 14. Status rollup (Delivery)

- **Question:** where is the open work across the organization, and who has
  it?
- **Scope:** as §13.
- **Formula:** per project, and per the assignee's team: live open issues
  counted by status **now** (To do, In progress, In review; Open = their sum),
  and **Done = throughput over the range** (§13). Rows:
  - a project row for each active project with any open or finished work,
    most open work first;
  - a team row for **every** live team, nested under its parent, counting the
    team's **direct members' issues only**; a parent's row does not include its
    sub-teams (the issue filter's `teamId` can't say "and below", RP-23);
  - **No team** (assigned to someone in no team, or to a deactivated person)
    and **Unassigned** rows.
  Both groupings sum the same per-(project, team, status) counts, so their
  totals are always equal.
- **The list:** each count opens the issue list under the same filter
  (`status`, `openOnly` or `completedFrom/To`, with `teamId`, `noTeam` or
  `unassigned`); a project row opens that project's Issues page. **No team**
  opens `noTeam=true`: assigned, and the assignee is not an active account in
  a live team — the complement of the team join above, so the list holds the
  number (RP-22, 2026-12-28; the number itself is unchanged).
- **Whose list:** a project's Issues page is open to everyone (03_projects
  BR-7). A cross-project link opens the Issues workspace with `scope=all`,
  which reads every active project, the same set counted here (ADR-0098,
  22_saved_views BR-2b), so a number and its list agree for everyone. No count
  changes; only the list's scope does.
- **Where:** `delivery.repository.ts → openCells, finishedIssues`,
  `reports/lib/delivery.ts → rollup, deliveryIssuesHref`,
  `delivery.service.ts`
- **Shown:** the Delivery page and a dashboard's Rollup card (by project or
  by team; 25_dashboards BR-15, ADR-0097), with the page's rows, totals and
  links for its options, uncapped.

---

### 15. Checklist progress (per issue)

- **Question:** how many of this issue's steps are ticked?
- **Scope:** one issue, live. **Formula:** `done / total` over the issue's live
  checklist items (`deletedAt IS NULL`); `done` = items with `done = true`.
  A count, never a percentage of effort — items are not sized. The section
  header also shows `round(done / total × 100)`%.
- **Empty:** an issue with no items has **no** progress (absent from the card,
  not `0/0`), per rule 4.
- **Not an input to anything:** workload, velocity, cycle time, burndown and
  Done are all computed without it (41_checklists BR-12). Subtask progress
  (26_subtasks BR-11) is a separate count with its own chip.
- **Where:** `issue-card.mapper.ts` (cards, list rows), `checklist.service.ts`
  (the section and the title chip) · **Spec:** `docs/02_Modules/41_checklists.md`
  · **ADR-0094**

---

### 16. Issues workspace count line ("312 issues · 5 projects")

- **Question:** how many issues match this list, and in how many projects?
- **Scope:** the list's own resolved scope (22_saved_views BR-2, BR-2a, BR-2b),
  live, under the same where-builder as its rows (BR-9a).
- **Issues:** the match count, capped at `COUNT_CAP` = 10,000; past it
  "10,000+" (BR-9a). Grouped, the groups' sum, capped the same way (they
  partition the list).
- **Projects:** the projects in scope holding at least one match, counted
  only while the issues are not capped. Past the cap the per-project count is
  not read (PERF-28, 2026-12-29): the API says `projectsMatched: null` and the
  line reads **"10,000+ issues · up to N projects"**, N being the projects in
  scope — a true bound, never a guessed count (rule 3). With one project in
  scope the answer is that project, so "1 project" stays exact; no matches is
  0 with no read.
- **Where:** `SavedViewService.queryIssues` / `queryGroups`
  (`matchedProjects`), `CountLine` / `projectsLabel` in `workspace-parts.tsx`
  · **Spec:** `docs/02_Modules/22_saved_views.md` BR-9a · **ADR-0099**
  (amendment 2026-12-29, PERF-28)

---

## Planned metrics — definitions agreed up front

Not implemented. Recorded here so the arithmetic is settled before anyone
builds a chart, and so two reports never disagree.

| Metric | Definition to implement |
|---|---|
| ~~**Sprint burndown**~~ | **Implemented 2026-08-07 — see §6** (ADR-0037). Resolved by replaying `ISSUE_STATUS_CHANGED`, which turned out to be *exact* because those rows carry `beforeData` as well as `afterData`. The residual gap was sprint **membership** history, which is not audited — so v1 states its cohort on the chart, and `ISSUE_SPRINT_CHANGED` now accrues for v2. |
| ~~**Sprint burndown v2 (true membership)**~~ | **Implemented 2026-12-27 — see §6** (ADR-0091): committed scope recorded at start, membership replayed from `ISSUE_SPRINT_CHANGED`, scope steps on the chart. |
| ~~**Velocity (point-in-time)**~~ | **Implemented 2026-12-27 — see §3** (ADR-0091): outcomes recorded at completion, so history stops moving for tracked sprints. Done with per-issue scope rows rather than a `sprint_daily_snapshot` job. |
| ~~**Throughput**~~ | **Implemented 2026-12-27 — see §13** (ADR-0092). Weeks are Monday to Sunday on the organization's clock (rule 8). "Reaching Done" is `resolvedAt` (§12's rule), not audit moves: a re-finished issue counts once, in its latest week. |
| **Lead time** | `created → Resolved at` (the last move into Done, as cycle time now ends), distinct from cycle time (`in progress → done`). Report the **median** as well as the mean; lead time is heavily skewed by a few long-lived issues. |
| **Aging work in progress** | For each open issue currently In Progress/In Review: days since it entered that status. Surfaces stuck work that averages hide. |
| **WIP per person** | Count of issues In Progress per person; pairs with Workload (effort) to show *spread* as well as *volume*. |
| **Sprint predictability** | `completed ÷ committed` per sprint, where "committed" is the sprint's contents at start. **Unblocked** by ADR-0091: both figures are in §3's response; showing the ratio is backlog RP-13. |
| **Team capacity forecast** | `Σ remaining ÷ (team size × weekly capacity)` → "this team is booked for N weeks". Blocked on per-person capacity (backlog WL-1). |

---

## Adding a new metric — checklist

1. Add its entry to this file: question, scope, formula, inputs, exclusions,
   empty-sample behaviour.
2. Put the arithmetic in a **pure, unit-tested function** (like
   `capacity.ts`) — not inline in a repository or a component.
3. Add the report to the registry (`report.registry.ts`) if it is a project
   report; the API dispatches by id and the UI renders by `chartType`
   (ADR-0020).
4. Cover the edge cases in tests: empty sample, missing estimates, soft-deleted
   rows, cross-organization ids.
5. If it needs data the schema cannot answer (anything historical), say so and
   propose the schema change as a doc first — never fake it with a
   present-state approximation labelled as history.
