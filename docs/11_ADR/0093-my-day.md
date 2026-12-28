# ADR-0093: My Day — a private, ordered plan for today (amends ADR-0067, ADR-0068)

**Status:** Accepted
**Date:** 2026-12-27
**Deciders:** Arin (build My Day, 2026-12-27; schema addition approved the same day); the design below follows the V2 plan, Epic 5

## Context

The V2 plan (`docs/00_Product/05_V2_Management_Visibility_Layer.md`, Epic 5)
promised "My Day (personal 'due/started today' list + quick plan)", and its §7
success test is "a developer plans their day in EAGLES instead of a notebook".
It was never built:

- ADR-0057 put "daily goals" in phase 3, each needing its own ADR.
- ADR-0067 dropped "Your focus" from Home: My work's order (due date, then
  priority) took over the "what next" job, but an order the system chooses is
  not a plan the person makes.

Home today answers "what is assigned to me" and "what needs me". It cannot
answer "what did I decide to do today, in what order, and how far am I". The
notebook wins because it holds a short list the person chose, ticks, and
carries to tomorrow.

How others do it:

- **Microsoft To Do, My Day**: an empty list every morning. Suggestions
  (due today, overdue, left from yesterday) sit in a side pane and are never
  added on their own. Items are reordered by drag. Finished items stay, ticked.
- **Asana, My tasks**: a "Today" section the person moves tasks into, plus
  auto-promotion rules by due date. The auto-promotion is the part people
  turn off: a plan filled by rules is a filter, not a plan.
- **Jira, Your work**: assigned, worked on, viewed, starred. Useful, and it is
  what Home's My work already is. It has no plan.

## Decision

### 1. A plan is rows the person chose, for one organization day

`DayPlanItem` (`day_plan_items`): `organizationId`, `userId`, `date` (a
calendar date, `@db.Date`), `issueId`, `position`, `doneAt?`, audit fields.
Unique `(userId, date, issueId)`. One row per issue per person per day.

- **Only the person adds.** Suggestions are offered and never added
  automatically (§4). Asana's auto-promotion is what we leave out.
- **Removing is a soft delete** (rule 9). Adding the same issue again later
  that day revives the row at the end of the list, unticked.
- **Up to 50 live items a day.** A plan longer than that is a backlog. Above
  the cap, adding is refused with 409.
- **Order is an integer `position`**, rewritten 0..n−1 on every reorder. The
  list is at most 50 rows, so a whole-list rewrite in one transaction is
  simpler than the rank strings the board needs for thousands of cards.
- **Not mirrored to `audit_logs`.** It is a personal plan, like Home's
  layout (ADR-0068). The issue's Activity never says "added to someone's My
  Day".

### 2. A day is the organization's day

- Today is the calendar date in the **organization's time zone**: the zone of
  the timesheet policy in force, or **UTC** when the organization has no
  policy. This is the rule ADR-0095 makes app-wide; My Day reads it through
  one helper (`src/shared/lib/org-day.ts`, pure, plus the zone read in the My
  Day repository). When ADR-0095's helper lands, the two merge into one.
- "Yesterday" is the previous calendar date in that zone, and its instants
  run from local midnight to local midnight (23 or 25 hours across a DST
  change).
- **Only today's plan can change.** Every write names the day it means, and a
  write for any other day is refused with 409 ("It's a new day"). A page left
  open overnight therefore never files an item under yesterday. The issue
  page's button sends `today` and always means the current day.
- **Past days are read-only** and readable through the API (`GET
  /api/my-day/{date}`); they feed carry-over. Planning a future day is not
  built (HOME-21).

### 3. Private to its owner, enforced in the service

- Every read and write is scoped to the signed-in person. No endpoint takes a
  user id. An item id from someone else's plan reads as 404, the same as one
  that does not exist.
- **Managers and org admins do not see it.** Not on My team, not on Workload,
  not in the admin console. A plan someone knows their manager reads becomes
  a performance, and stops being a plan. The questions managers ask (what is
  overdue, who is overloaded, what was done this week) are answered from
  issues and time, which they already see (ADR-0032, ADR-0034).
- Nothing in My Day widens what the person can see: an issue enters the plan
  only if they can open it, and leaves it the moment they cannot (§5).

### 4. Suggestions: offered, never added

Today's plan carries three suggestion lists, each leaving out what is
already in the plan:

| List | What it holds |
|---|---|
| **Due today or overdue** | My open assigned issues due on or before today, in my member projects (02_home BR-7's scope), soonest first |
| **Started yesterday** | Issues I moved into an In progress status yesterday (an `ISSUE_STATUS_CHANGED` audit row by me into category `IN_PROGRESS`), still open |
| **Carry over** | The unfinished items of my most recent earlier plan within the last 7 days ("Carry over 3 from yesterday?", or "from Friday" after a weekend). One click adds them all, in their old order |

Each list is capped at 8 (carry-over at the 50-item day cap). Dismissing a
suggestion is not stored, so a suggestion stays until it is added or no
longer applies (HOME-20).

### 5. What an item shows, and when it disappears

- **Visibility is the issue page's rule** (03_projects BR-7, F-1): the issue
  and its project exist (not soft-deleted) and the project is in my
  organization. An item whose issue was deleted, or whose project was deleted
  or is no longer visible to me, is **left out of every read**: not drawn,
  not counted in "3 of 5 done", not offered for carry-over, and never named in
  an error. Its row stays, so restoring the issue brings it back. When
  project visibility narrows to members (03_projects Future Scope), My Day
  follows through the same predicate.
- **Done in My Day** and **Done in its project** are two facts:
  - Ticking an item sets `doneAt`. It does not change the issue.
  - An issue in a `DONE`-category status shows as done in the plan even if it
    was never ticked here ("done elsewhere"), and its tick cannot be cleared
    while the issue is done.
  - The progress count is items shown as done over items shown.
- **Ticking offers the workflow move, it never makes it.** When I tick an
  item whose issue is still open, the response carries an offer when (a) I
  can edit the project's issues, (b) the project is active, and (c) its
  workflow lets the issue reach a `DONE`-category status from where it is
  (`WorkflowService.reachableStatuses`). The panel shows "Move EAG-12 to
  Done?" with one button, which calls the existing transition endpoint with
  the issue's version, so every workflow rule (transitions, open subtasks)
  still applies.

### 6. On Home: a thirteenth panel and a seventh row

ADR-0067 closed Home at twelve panels, "a thirteenth needs a new ADR". This is
that ADR.

- **Panel `myDay`, row `day`**, shown to everyone. In the default layout it is
  the **second row, under the Summary cards** and above the sprint row: the
  plan is the first thing a person acts on, and the Summary cards stay the
  Stitch-approved first row.
- The row spans the grid. Inside, the plan takes two thirds (progress, the
  ordered list) and "Add to today" one third (search, then the three
  suggestion lists). Below `lg` the two stack, plan first, at natural height,
  so My Day works on a phone.
- **Customize (ADR-0068) gains the row.** `HOME_ROWS` grows to seven. A layout
  saved before this change is read forgivingly: the missing `day` row goes
  back to its default place, so existing customizers see My Day under their
  Summary, and can hide or move it. The panel has Stitch 02's "⋯" with **Hide
  panel**, like Upcoming.
- **Adding from elsewhere:** "Add to My Day" on the issue page and the issue
  drawer (beside Watch), on My work rows and on Upcoming's due-date rows.

### 7. API

All under `/api/my-day`, all for the signed-in person only:

| Method and path | Does |
|---|---|
| `GET /api/my-day/{date}` | The plan for `today` or a `YYYY-MM-DD` date; suggestions only for today |
| `GET /api/my-day/{date}/issues/{issueId}` | Whether that issue is in that day's plan (for the issue page's button) |
| `POST /api/my-day/{date}/items` | Add an issue (201; 200 when it was already there) |
| `PUT /api/my-day/{date}/order` | Reorder: the visible item ids, each once |
| `PATCH /api/my-day/{date}/items/{itemId}` | Tick or untick; returns the day and the Done offer |
| `DELETE /api/my-day/{date}/items/{itemId}` | Remove |
| `POST /api/my-day/{date}/carry-over` | Copy the carry-over suggestions (or the ones named) into today |

Every write returns the whole day, so the client never guesses what the
server kept.

## Alternatives Considered

| Option | Rejected because |
|---|---|
| Fill today automatically from due dates (Asana's rule) | A plan filled by a rule is a filter. My work already is that filter. |
| A flag on the issue ("today") instead of a table | An issue has one value; a plan is per person and per day, and yesterday's plan feeds carry-over. |
| One JSON document per person per day | Uniqueness, "an issue done elsewhere" and access loss all need a join to `issues`; JSON hides the foreign key. |
| Let managers see their reports' plans | Turns a private plan into a status report (§3). Managers get what they need from issues and time. |
| Day = UTC, like 12_Metrics | In India the plan would roll over at 05:30. Arin decided "today" is the organization's day (2026-12-27). |
| Day = the browser's local date | Two people in one organization would disagree on "yesterday", and the server could not compute suggestions. |
| Ticking moves the issue to Done | A plan item done for today ("reviewed the PR") is not always the issue finished. The offer keeps the person's decision and the workflow's rules. |
| Rank strings for order | Built for long lists with concurrent moves; a 50-row personal list does not need them. |
| A separate /my-day page | Home is where the day starts; a page can follow if people ask (HOME-22). |

## Consequences

- **Positive:**
  - The §7 test has a feature behind it: a person picks, orders, ticks and
    carries over today's issues on Home.
  - Nothing about it leaks: private by construction, and items follow the
    issue page's visibility.
  - Suggestions reuse existing data (due dates, the audit log); no new
    recording.
- **Negative / trade-offs accepted:**
  - One more table, growing by about one row per person per planned issue
    per day (500 people × ~5 = ~900k rows a year). Indexed by
    `(userId, date, issueId)`; old rows can be purged later (HOME-26).
  - Two concurrent adds can share a position, or take a day to 51 items;
    ties sort by creation, and the next reorder rewrites positions (HOME-24).
  - The org-day helper is ADR-0095's shared `org-day.ts` / `orgTimeZone` (HOME-23, done).
- **Follow-up actions required:**
  1. `docs/02_Modules/40_my_day.md`; 02_home (panel set, BR-26 seven rows,
     the add buttons); 03_Database §2.34; openapi; backlog HOME-20..HOME-26.
  2. Migration `20261227150000_my_day_plan`; VERUS teardown deletes the rows.
  3. Merge with ADR-0095's "today" helper.

## Amendment — 2026-12-28: writes to a day are serialised (HOME-24 closed)

The Consequences above accepted that concurrent adds could share a position
or pass 50 as harmless. They weren't: 15 adds at 45 items made 55 live items,
after which the 50-id reorder schema refused every reorder of the day; and
two reorders of 45 items in opposite orders deadlocked, failing one with a
500. Add, carry-over and reorder now each run in one transaction that first
takes a transaction-scoped Postgres advisory lock keyed on the person and
the day, then counts, positions and writes. Writes are serialised per
person per day, never across people; the later of two reorders wins. No
schema change. The reorder schema keeps its 50-id maximum: with the cap
exact, a plan can't exceed 50, and only today's plan is writable, so a
pre-fix over-cap day ages out at midnight.

Also: the tick of an item whose issue is done in its project is disabled in
the panel whether or not it was ticked first (it could otherwise offer an
untick the server always refuses, BR-6); and carry-over's "most recent
earlier plan" now skips a day whose items are all hidden (BR-9, BR-11).
