# ADR-0091: True burndown and committed scope

**Status:** **Accepted** — 2026-12-27.
**Date:** 2026-12-27
**Deciders:** Founders (Arin), acting CTO
**Supersedes:** ADR-0037 §1 (the "current contents" cohort) for sprints started from today; amends ADR-0020's note on `committedPoints` and 11_reports BR-1.

## Context

The 2026-12-26 audit found a sprint, S1, that had **13 points committed**. Three
were done; ten went back to the backlog at close. Reports showed a burndown from
**3 to 0** and a velocity bar of **3 pts**. The ten carried-over points appeared
nowhere.

That is not a bug in the arithmetic; it is the design of v1 (ADR-0037 §1). The
cohort is "the issues in the sprint now", and completing a sprint moves every
unfinished issue out (07_sprint BR-3). So **every completed sprint burns to zero**
and velocity can only ever count what was finished. The acceptance criterion in
11_reports — "returns committed vs. completed points per sprint" — has never been
met, because nothing records what was committed.

Two further findings in the same area:

- Velocity took the 8 most recent sprints **by planned end date**, not by when they
  were actually completed. A sprint closed late sorted as if it had closed on time.
- On a **one-day sprint** the ideal line never reached zero: the ideal was
  `scope × (1 − i/(N−1))` with `N − 1` clamped to 1, so a single point sat at full
  scope.

**Arin decided (2026-12-27):** burndown and velocity show what was committed at
sprint start and what carried over. A small schema addition is approved.

What history exists: `ISSUE_SPRINT_CHANGED` has been written on single moves since
2026-08-07 and on bulk edit, sprint completion and sprint deletion since
2026-12-14 (ADR-0037 §2, RP-2). Status history is exact (ADR-0037). What does not
exist anywhere is the sprint's contents **at the moment it started**, or what each
issue's size was then.

## Decision

**Record the committed scope at start and each issue's outcome at completion, in
one per-issue table; replay membership events between the two.**

### 1. Schema (migration `20261227140000_sprint_scope_snapshot`)

- `sprints.scopeSnapshotAt` — when the committed scope was recorded (null: the
  sprint started before scope tracking).
- `sprints.scopeSnapshotLate` — the snapshot was taken by the backfill (§5), not at
  start.
- `sprints.completedAt` — when it was actually completed.
- `sprint_scope_issues` — one row per issue in a sprint's scope:
  `committed` (in the sprint at start), `storyPoints` and `estimateMinutes`
  **frozen when the row is written**, and `outcome` (`DONE`, `CARRIED_OVER`,
  `REMOVED`; null until completion). Unique on `(sprintId, issueId)`; the usual
  audit fields.

**Subtasks are not scope** (26_subtasks BR-5): they cannot carry points, follow
their parent, and have no membership events of their own. This is the same rule
the sprint's progress counts and the completion history already use.

### 2. Writes, inside the sprint lifecycle transactions

- **Start** (`SprintRepository.start`): every live non-subtask issue in the sprint
  gets a `committed = true` row with its sizes; `scopeSnapshotAt = now`. Same
  transaction as the status flip, so the two cannot disagree.
- **Complete** (`SprintRepository.complete`), *before* unfinished work is moved
  out: issues still in the sprint get `DONE` or `CARRIED_OVER`; an issue added
  mid-sprint gets its row now (`committed = false`), sized as it stands at close;
  a committed issue no longer in the sprint is `REMOVED`. `completedAt = now`.

Nothing is written on every mid-sprint move: those are already audited, and the
replay reads them (§3). Adding a third write path to every move (drag, bulk edit,
issue create, issue edit) would have been the larger and more fragile change.

### 3. Burndown v2 (`buildScopeBurndown`, pure)

- **Starts from committed scope**: a start point at the sprint's start with
  `scope = committed`; the ideal runs from committed to zero.
- **Membership at time T**, per issue: the latest `ISSUE_SPRINT_CHANGED` into or
  out of this sprint after the snapshot and at or before T; else, committed rows
  are in; else an issue is in from its creation if it was created straight into
  the sprint after the snapshot. An issue soft-deleted at or before T is out —
  deleting committed work is a scope change on that day, not an erasure.
- **Each point** carries `remaining`, `scope`, and the `added` / `removed` that
  day, so `remaining = committed + added − removed − done` holds on every point.
  The chart draws scope as a step line with the day's net change marked, only when
  it moved.
- **At completion the outcome rows are the truth.** The completion's own moves
  are written just after the sprint flips; reading them as removals would burn the
  line to zero again. The last point of a completed sprint is therefore exactly
  what carried over.
- **Sizes**: a row's frozen size where one exists (committed issues: at start;
  added issues: at close); an added issue in a running sprint is sized as it is
  now. Re-estimating mid-sprint is therefore not shown as a scope change (RP-11).
- **Sprints from before tracking** keep v1 over their current contents, with the
  note "Started before scope tracking; shows current contents."

### 4. The days and the ideal

- Points are **ends of days**, plus one **start point**. The ideal is `committed`
  at the start point and `committed × (1 − (i+1)/N)` at the end of planned day
  `i`, so it reaches zero at the end of the last planned day — including when
  `N = 1`. This shifts every day's ideal by one step from v1's; it is a reference
  line, and now an honest one (v1 showed the ideal still at full scope at the end
  of day one).
- An **active sprint past its end** still runs on to today and is "overdue by N
  days" (12_Metrics §6, decided 2026-12-26). A **completed sprint** now runs to its
  completion day: closed late, the extra days are drawn with the ideal at zero;
  closed early, the line stops on the completion day. Calendar days throughout
  (ADR-0037 §5).
- Home's burn-up reads the same replay without the start point (it is per day).

### 5. Backfill

The migration snapshots every sprint **ACTIVE at migration time** with its
current contents, marked `scopeSnapshotLate`, so the chart says "Scope recorded
late, on Sun Dec 27, when scope tracking began — changes before then are not
shown." On the days before the snapshot the line holds the recorded scope.
Completed sprints are left alone: what they committed is gone, and inventing it
from today's data is what 12_Metrics forbids. They keep v1 and its note.
`completedAt` is **not** backfilled from `updatedAt`; velocity places those
sprints before every recorded one, by planned end.

### 6. Velocity

For the 8 most recently completed sprints, ordered by `completedAt` (nulls — the
pre-tracking sprints — first in the chart, by planned end): committed, completed,
carried over, added and removed, in points and issues, from the rows. For tracked
sprints **completed** is read from the rows too, so history stops moving when an
old sprint's issues are reopened or re-estimated (retires 12_Metrics §3's
caveat for them). Identity: `committed + added − removed = completed + carried
over`. The chart draws committed as a dashed ghost bar behind each completed bar.

## Alternatives considered

| Option | Rejected because |
|---|---|
| `committedPoints` / `committedCount` columns on `Sprint` plus event replay | Aggregates can't answer "which issues", so the burndown would still need per-issue sizes from somewhere; and three units (points, issues, hours) would need three columns each for committed, completed and carried over. Per-issue rows answer all of it with one shape. |
| `sprint_daily_snapshot` + scheduled job (RP-3) | Needs a cron (none exists, and Vercel cron would break ADR-0004 portability), a backfill story for missed days, and stores a row per sprint per day to answer what two snapshots and the existing event stream already answer. |
| Write a row on every membership change | Four write paths (drag, bulk edit, issue create, issue edit) to keep in step with the audit row each already writes. The replay reads those audit rows instead. |
| Reconstruct committed scope for past sprints from `ISSUE_SPRINT_CHANGED` | The event only covers completion and bulk paths since 2026-12-14 and single moves since 2026-08-07; a sprint's contents at start were never recorded. A reconstruction would be a guess labelled as history. |
| Backfill `completedAt` from `updatedAt` | Probably right, unprovably so — any later edit moves `updatedAt`. Ordering those sprints by planned end, after the recorded ones, is honest about what is known. |

## Consequences

- **Positive:** S1 now reads "13 pts committed · 10 pts carried over", its line
  ends at 10, and velocity shows 3 of 13. Mid-sprint scope change is visible. The
  one-day ideal reaches zero. Completed figures stop moving for tracked sprints.
- **Trade-offs:** sprints completed before today keep v1 (stated on the chart and
  in the velocity footer). Re-estimates mid-sprint are not scope changes (RP-11).
  An issue entering a sprint by a path that writes no event (converting a subtask
  to an issue) is placed at the snapshot (RP-12). Home's burn-up still uses v1's
  cohort (RP-10).
- **Cost:** one table, three columns, writes in two existing transactions, one
  pure engine with tests, one read repository.

## Follow-ups

RP-10 (Home burn-up on v2), RP-11 (estimate changes as scope change), RP-12
(membership events on the remaining paths), RP-13 (sprint predictability metric
from the same rows), RP-14 (scope rows in the VERUS seed) —
`docs/10_Roadmap/02_Backlog_and_Tech_Debt.md`.

## Amendment — 2026-12-28: Home's burn-up on v2, and the conversions' events

- **Home's burn-up reads v2 (RP-10).** `ReportService.sprintReplay` now loads
  and builds the sprint exactly as the Reports burndown does
  (`loadSprintHistory` + `buildSprintSeries` in `report.registry.ts`, shared by
  both), so a tracked sprint's burn-up draws scope per day and
  `completed(D) = scope(D) − remaining(D)` — the same numbers the burndown
  shows on each day. The ideal ends at `committed`; a Scope step line appears
  once scope has moved, as on Reports. The by-type strip and Completed by
  assignee read the series' new `members` (what was in the sprint at the last
  drawn point, with sizes and Done), so they add up to the line. The
  previous-sprint comparison is the share of each day's own scope. Sprints
  without a scope record keep v1, now also stopping at `completedAt` as the
  burndown's v1 does. `doneAt` is retired in favour of `members`.
- **Conversions write the membership event (RP-12).** Subtasks are not scope
  (§1), so the event is written in scope terms: subtask → issue writes
  `{ sprintId: null } → { sprintId: <its sprint> }` (it stays in its parent's
  sprint, now as scope); an issue becoming a subtask writes
  `{ sprintId: <its sprint> } → { sprintId: null }`, even when it moves to
  the parent's sprint, because that sprint counts only the parent. A subtask
  moving to another parent writes nothing. The replay then places each on the
  day it happened instead of at the snapshot.
