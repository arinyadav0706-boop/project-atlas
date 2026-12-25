# ADR-0085: Time reports v2 on timesheets data, and CSV export

**Status:** Accepted (2026-12-25). Founder decisions: every member gets a Reports tab with their own time; whoever can see the data can export it, Summary or Detailed (audited); reports default to All logged with an Approved-only toggle; "Logged vs expected" counts expected hours up to today.
**Date:** 2026-12-25
**Deciders:** Founders (Arin, 2026-12-25: "Time reports + CSV" next; design in
Stitch first)
**Supersedes:** ADR-0056 §3 and §5–§7 (§4 was already superseded by ADR-0059
§6.4). ADR-0056 stays as the record of why time reporting needs no capacity
schema.
**Amends:** ADR-0083 §4 ("no export" on the Team tab is lifted for CSV);
36_time_reports (rewritten as v2.0); 38_timesheet_approvals (Team gains Export
CSV); 12_Metrics (§10 Time reports).
**Implements:** TS-13 and TS-21. Module doc `docs/02_Modules/36_time_reports.md`
v2.0. Design: Stitch 31 (`docs/05_UI/stitch/31-time-reports/`).

## Context

Module 36 (ADR-0056) was specified in October as two reports over `WorkLog`,
before timesheets existed. It was never built. Since then:

- every work log belongs to a timesheet week with a status (ADR-0059), carries
  a **stored billable flag** resolved when it was written (37 BR-10), and is
  either an issue line or an **activity** line, optionally tagged with a
  project and a **client** (ADR-0059 §3.1, ADR-0084);
- **expected hours** have one definition, `planDays` (37 BR-13), which honours
  the policy's week start and, once HR is connected, holidays and leave;
- **who sees whose time** has one rule, `timeScope` (ADR-0083 §2), replacing
  ADR-0056's `MANAGE_TEAMS` scope;
- the Team tab (ADR-0083 §4) shows one week per person and explicitly left
  export for later (TS-21).

So the v1 spec is wrong in four places: its capacity basis (Monday weeks,
ignoring the policy), its scope rule, its groupings (project only), and its
silence on billable and week status. And HR still has no way to answer "how
many hours, on what, billable or not, over this month" without the database.

## Decision

### 1. Where it lives

A fourth tab on the Timesheets page: **My timesheet · Approvals · Team ·
Reports** (`/timesheets/reports`). It shows to **everyone**: anyone may report
on their own time. The scope picker shows only what `timeScope` allows: "Your
time" alone for most people; the teams a manager manages (each including its
descendants); every team plus "Everyone" and "No team" for a
`VIEW_TIME_REPORTS` holder.

Workload (module 21) keeps its own question (remaining estimate against
capacity) and its own rule (21 BR-8). Reports answers the opposite question:
time actually logged.

### 2. Who can report on whom

`timeScope` unchanged (ADR-0083 §2), plus "self":

| Viewer | Can report on |
|---|---|
| Anyone | Themselves. |
| Team manager | Everyone in their teams and descendant teams (never including themselves in a team scope; their own time is "Your time"). |
| `VIEW_TIME_REPORTS` holder | Everyone in the organization. |

**Approvers get nothing extra here.** Approval access is per week and, for a
PROJECT approver, per line (37 BR-31). Aggregating "everything I ever
approved" would turn a duty into a standing reporting grant and leak lines a
PROJECT approver may not see. An approver who also manages a team reports on
that team. (Deferred as TS-25 if a real need appears.)

Out of scope, cross-org, or a team/person outside the picker → **404**, never
403 (37 BR-32, F-1). Reports never write (BR-10).

### 3. One report, four groupings

One page, one query shape, parameters in the URL:

- **Period:** This week · Last week · This month · Last month · Custom.
  Presets resolve to dates and the URL carries the dates. Custom ranges are
  capped at **366 days** (422 beyond, never a silent clamp).
- **Counts:** **All logged** (default) or **Approved only**.
  - *All logged* counts every live work log whatever its week's status. It is
    what the Team tab, Home and My timesheet show, so the numbers agree across
    screens mid-month.
  - *Approved only* counts logs on APPROVED weeks. It is the number HR closes
    a month on. Submitted-but-not-approved is not a third option: it is
    neither final nor complete, and two options are easier to read correctly.
- **Group by:** Person (default when the scope has more than one person) ·
  Project · Activity · Client. Person scope defaults to Project.
- **Filters by click:** clicking a project, activity or client row filters the
  page to it (a removable chip) and switches the grouping to Person. Clicking a
  person opens their drill-down: the same report for one person, with their
  work items and their weeks in the period, each week linking to the existing
  week view (Stitch 21h; read-only unless the viewer holds a slot).

Every screen shows the same four numbers on top (Logged, Billable, Logged vs
expected, People or Days logged), a **Logged by day** chart (stacked billable
/ non-billable with a dashed Expected line; buckets by day up to 62 days, by
week above that), and the grouped table with a totals row. **The groupings of
one period reconcile:** each sums to the same logged and billable totals,
with "No project" / "No client" rows carrying the rest. A test asserts it.

### 4. The numbers (defined in 12_Metrics §10)

- **Logged** = Σ `WorkLog.minutes`, live logs, `workDate` in the period, the
  people in scope, filtered by Counts.
- **Billable** = the same, `billable = true`. The flag is the stored value
  (37 BR-10). Billable share = billable ÷ logged; logged 0 → "—".
- **Expected** = Σ over each person in scope and each day of the period **up to
  today** of `planDays(...).expectedMinutes`, using the policy in force on
  that day (so a week-start change mid-range is honoured). Future days add
  nothing: a mid-month report compares logged-to-date with expected-to-date.
  While HR is not connected (TS-7), leave and holidays are not taken off and
  the screen says so (37 BR-14). A deactivated person appears only if they
  logged time in the period, and contributes no expected time.
- **Logged vs expected** = logged ÷ expected; expected 0 → "—".
- **Days logged** = distinct `workDate` with any logged minutes.

ADR-0056's "utilisation" is renamed **Logged vs expected** so that Reports and
My timesheet (37 BR-16) say the same thing with the same function.

### 5. CSV export (TS-21)

- **Report export**, from Reports' **Export CSV**: a dialog offers
  **Summary** (the grouped table, every page, plus the totals row) or
  **Detailed** (one row per work log: date, person, email, team, project,
  issue key, issue title, activity, category, client, hours, billable, note,
  week status). Same scope, period, counts and filters as the screen: it is the
  same query (v1 BR-12 kept).
- **Team week export**, from the Team tab's **Export CSV**: one row per person
  for the week on screen with the same filters (status, team, search): person,
  email, team, status, late, overdue, the seven days in hours, logged,
  expected.
- **Who can export = who can see.** No separate permission.
- **Format:** UTF-8 with a BOM (so Excel opens it correctly), comma-separated,
  RFC 4180 quoting, hours as decimals with two places, dates ISO. Cells that
  begin with `=`, `+`, `-` or `@` are prefixed with `'` (spreadsheet formula
  injection). Filename `eagles-time-{scope}-{from}-to-{to}.csv` /
  `eagles-team-week-{scope}-{periodStart}.csv`.
- **Bounded:** streamed in keyset batches of 2,000 rows ordered by
  `(workDate, id)`; capped at **100,000 rows**. Over the cap is a 422 with
  "Narrow the period or scope" before any row is sent.
- **Audited:** every export writes `TIME_EXPORTED` (entity ORGANIZATION) with
  the kind (`report_summary | report_detail | team_week`), the parameters and
  the row count. A file of everyone's hours is the most sensitive thing this
  module produces; the dialog says it is recorded.

### 6. API

- `GET /timesheets/reports` — totals, series, groups (paged), `workingWeek`,
  `hrConnected`; for a person scope also `weeks[]`.
- `GET /timesheets/reports/items` — a person's work items (paged), for the
  drill-down.
- `GET /timesheets/reports/export` — `text/csv` (`kind=summary|detail`).
- `GET /timesheets/team/export` — `text/csv`, the Team tab's week.

The never-built `/api/time-reports/*` routes from v1 are dropped.

### 7. Performance

- One grouped read per request over `work_logs`: org-wide by
  `(organizationId, workDate)`, a team or person by `(userId, workDate)` (both
  existing indexes); Approved only joins `timesheets` by `timesheetId` (the
  existing `(timesheetId, workDate)` index serves it). Group rows are bounded
  by the scope (≤ the org's people) or the catalogue (≤ 500 activities); the
  table is paged in memory from that one bounded result, with the true total.
- The series is one grouped read by day (≤ 366 rows).
- Expected is computed in memory from the people in scope and the policies
  overlapping the period (`planDays` is pure): at 500 people × 366 days that is
  ≈ 183k cheap evaluations.
- The detailed CSV is streamed in batches; it never loads 100k rows at once.

**Schema gate: no change.** Every column and index these reads need exists
(`work_logs.projectId`, `clientId`, `activityId`, `billable`, `timesheetId`;
indexes `(organizationId, workDate)`, `(userId, workDate)`,
`(timesheetId, workDate)`, `(activityId)`). If the build's `EXPLAIN` on the
production-sized seed shows otherwise, it stops and proposes an index first.

## Alternatives considered

- **A separate "Time" section under Workload** (v1). Rejected: the data, the
  scope rule and the people are the timesheets ones; a second home splits one
  question across two places.
- **A report per grouping (four pages).** Rejected: one page with a Group by
  control reconciles by construction and halves the endpoints.
- **Approver scope.** Rejected (§2).
- **Counting Submitted as a third option.** Rejected (§3).
- **Re-resolving billable at read time.** Rejected: a later default change
  would rewrite past reports; the stored flag is the record (37 BR-10).
- **Exporting to XLSX.** Deferred: CSV opens everywhere and needs no
  dependency (TS-26).
- **Scheduled email delivery of a report.** Deferred: needs the production
  scheduler (GL-10) and the email module (TS-27).

## Consequences

- **Positive:** HR and managers answer "hours, on what, billable or not, against
  expected" in the app; the Team tab exports; one definition of expected and
  billable across My timesheet, Team, Home and Reports.
- **Negative / accepted:**
  - a new audit action (`TIME_EXPORTED`) and a new tab everyone sees;
  - expected ignores leave and holidays until HR is connected (TS-7), stated on
    every screen that shows it;
  - the 100,000-row cap on a single CSV (a year of a 500-person org's detailed
    logs can exceed it; narrow the scope or period);
  - the Logged by day chart needs ECharts' bar series and an HTML legend
    (PERF-16 removed the ECharts legend module; re-adding it costs bundle).
- **Follow-up (backlog):** TS-25 approver-scoped reports if needed; TS-26 XLSX
  export; TS-27 scheduled report email (needs GL-10).
