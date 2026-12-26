# Module 36 — Time Reports

**Status:** v2.0 spec (2026-12-25) · **ADR:** 0085 (Accepted; supersedes
ADR-0056 §3, §5–§7) · **Design:** Stitch 31 (`docs/05_UI/stitch/31-time-reports/`)
**Depends on:** Timesheets (37: work logs, weeks, billable, `planDays`),
Timesheet approvals (38: `timeScope`, the Team tab), Timesheet admin (39:
activities, categories, clients), Teams (ADR-0032), Metrics (§10).
**Enables:** HR's month close and a manager's "where did the time go" without
a database export. **Implements:** TS-13, TS-21.

## 1. Overview

A read-only **Reports** tab on the Timesheets page (`/timesheets/reports`):
logged time for one person, a team or the whole organization over a period,
split billable / non-billable, against expected hours, grouped by person,
project, activity or client, with a drill-down to one person's work items and
weeks. CSV export of the report (summary or detailed) and of the Team tab's
week.

v1 (October 2026) predated timesheets and was never built. v2 re-bases it on
the timesheet data model: week status, stored billable, activities and
clients, the policy's expected hours, and ADR-0083's visibility rule.

Nothing here writes, except the audit row an export leaves.

## 2. Business Rules

### Period, counts, grouping
| | |
|---|---|
| BR-1 | **A period is a closed date range** `[from, to]`, inclusive, whole days. Presets — This week, Last week, This month, Last month — resolve to dates (weeks follow the policy's week start), and the URL carries the dates, so a link to "last month" still means that month later. Custom ranges are capped at **366 days**; more is 422 with the reason, never a silent clamp. |
| BR-2 | **Counts** is **All logged** (default: every live work log, whatever its week's status) or **Approved only** (logs on weeks whose status is APPROVED). The current choice is shown in the toolbar, the chart caption and the export. |
| BR-3 | **Group by** Person · Project · Activity · Client. Default: Person when the scope holds more than one person, Project for one person. Project groups use the log's stored `projectId` (issue lines through their issue, activity lines when tagged); Activity groups show the category; Client groups use the log's own `clientId` (activity lines) or else its project's client, so a client's row includes issue time on that client's projects (issue logs can't carry a client, 37 BR-4). When a project, activity or client filter is on, the person table still lists everyone in scope (0h last) with their full Expected. Logs without one fall in **No project** / **No client** / (issue lines) **Issues** under Activity. |
| BR-4 | **Reconciles.** For one period, scope and counts, every grouping sums to the same logged and billable totals, and the totals row equals the tiles. Pinned by a test. |
| BR-5 | **Click to filter.** A project, activity or client row filters the page to it (a removable chip) and switches Group by to Person. A person row opens the drill-down (BR-9). |

### The numbers (12_Metrics §10)
| | |
|---|---|
| BR-6 | **Logged** = Σ minutes of live work logs dated in the period for the people in scope, filtered by Counts. **Billable** = the same with `billable = true` — the value stored on the log when it was written (37 BR-10), never re-resolved. Billable share = billable ÷ logged; logged 0 → "—". |
| BR-7 | **Expected** = for each person in scope and each day of the period **up to and including today** (in the policy's time zone), the expected minutes of 37 BR-13 (`planDays`, with the policy in force on that day). Future days add nothing. While HR is not connected, leave and holidays are not taken off and every screen showing Expected says so (37 BR-14). A deactivated person is listed only if they logged time in the period and contributes no expected time. |
| BR-8 | **Logged vs expected** = logged ÷ expected, as a percentage, coral above 100%. Expected 0 → "—", never 0% or a division by zero. This replaces v1's "utilisation" so Reports and My timesheet (37 BR-16) use one definition and one function. **Expected is one day plan** (37 BR-13 `planDays`): a period's screens use `expectedFigures` (week figure, frozen at submit, plus to date, 37 BR-16); Reports sum the same plan over the range through today ("expected to date" when the range runs past today). **Under a project, activity or client filter, Expected and Logged vs expected read "—"** because expected covers all work, not a slice of it (2026-12-26, audit T-1/T-18). The CSV leaves the percentage blank then. |

### Drill-down
| | |
|---|---|
| BR-9 | **A person's report** shows the same tiles (with Days logged instead of People), the Logged by day chart, their **work items** (one row per issue or activity line: key/title or activity name, project, logged, billable; paged at 25), and **weeks in this period** (each week overlapping the period: dates, status chips, minutes logged inside the period; ≤ 53 rows). A week opens the existing week view (`/timesheets?timesheet=<id>`, Stitch 21h), read-only unless the viewer holds an approval slot on it (38 BR-2). Opened from a list with a project, activity or client filter, the person's report **keeps that filter**: it is shown as removable chips, and the work items take it too (`/timesheets/reports/items?projectId=&activityId=&clientId=`). A work item row for an issue links to the issue, and a whole week row opens the week (2026-12-26, audit T-19–T-21). |

### Scope and access
| | |
|---|---|
| BR-10 | **Reports never write.** No edit, approve, return, lock or delete anywhere on this tab. Its hours open Reports for the same 30 days (Everyone, by person, filtered to the activity), and the activity's name opens its editor (2026-12-26, audit T-22). |
| BR-11 | **Who can report on whom** is ADR-0083 §2's rule plus self: anyone → themselves; a team manager → everyone in the teams they manage and their descendants (themselves excluded from team scopes); a `VIEW_TIME_REPORTS` holder (every org admin, and members granted it) → everyone in the organization. Enforced in the service on every request.  The rule is the people-visibility rule with `VIEW_TIME_REPORTS` as its org-wide capability (ADR-0096). Opening one other person's report (scope `person`, the drill-down and its export) is a management read, audited `MANAGEMENT_VIEW` once per viewer, person and day; team and everyone reports are roll-ups and are not. |
| BR-12 | **Approvers get nothing extra** on Reports. Approval access is per week and per line (37 BR-31); it is not a reporting grant (ADR-0085 §2). |
| BR-13 | **Out of scope** — a person, team or filter outside the caller's scope, or another organization's id — is **404**, never 403 (37 BR-32, F-1). |
| BR-14 | **Soft-deleted** logs, issues, projects, activities and clients are excluded from counts as everywhere; an archived activity or client still groups its past time under its name (archive is not delete, 39 BR-7). |

### Export (TS-21)
| | |
|---|---|
| BR-15 | **Report CSV** is the same query as the screen: same scope, period, counts and filters. **Summary** = the grouped table, every page, plus the totals row. **Detailed** = one row per work log: Date, Person, Email, Team, Project, Issue, Issue title, Activity, Category, Client, Hours, Billable, Note, Week status. |
| BR-16 | **Team week CSV** (from the Team tab, 38): one row per person for the week and filters on screen: Person, Email, Team, Status, Late, Overdue, Mon … Sun (hours), Logged, Expected. |
| BR-17 | **Who can export = who can see.** No separate permission; the same scope check runs. |
| BR-18 | **Format:** UTF-8 with BOM, comma-separated, RFC 4180 quoting, hours as decimals (2 places), ISO dates; a cell starting with `=`, `+`, `-` or `@` is prefixed with `'`. Filenames `eagles-time-{scope}-{from}-to-{to}.csv` and `eagles-team-week-{scope}-{periodStart}.csv`. |
| BR-19 | **Bounded:** at most **100,000 rows**; over that is 422 "Narrow the period or scope" before any byte is sent. Rows stream in keyset batches. |
| BR-20 | **Audited:** every export writes `TIME_EXPORTED` (entity ORGANIZATION) with kind (`report_summary` · `report_detail` · `team_week`), the parameters and the row count. The export dialog says so. |
| BR-21 | **No money** (37 BR-12, TS-11): hours and percentages only, on screen and in files. |

## 3. Database

**No change** (ADR-0085 §7, schema gate). Reads:

- `work_logs` — `userId`, `minutes`, `workDate`, `billable`, `issueId`,
  `activityId`, `projectId`, `clientId`, `timesheetId`, `note`, `deletedAt`;
  indexes `(organizationId, workDate)` (org-wide), `(userId, workDate)` (team
  or person), `(timesheetId, workDate)` (Approved only), `(activityId)`.
- `timesheets` — `status`, `periodStart`, `locked` (Counts and the weeks list).
- `timesheet_policies` — week start, time zone (periods, today, `planDays`).
- `organizations` — `workingMinutesPerDay`, `workingDaysPerWeek`,
  `hrConnectedAt`.
- `issues`, `projects`, `activities`, `activity_categories`, `clients`, `teams`,
  `users` — names for groups and rows, in one batched read each.
- writes one `audit_logs` row per export.

## 4. API

| Method | Path | Purpose |
|---|---|---|
| GET | `/timesheets/reports` | Query: `from`, `to`, `scope` (`me` · `team` · `everyone` · `person`), `teamId`, `userId`, `counts` (`all` · `approved`), `groupBy` (`person` · `project` · `activity` · `client`), `projectId`, `activityId`, `clientId`, `page`, `limit` (10/25/50/100). Returns `period`, `scope` (label, people count), `counts`, `workingWeek`, `hrConnected`, `totals` {`loggedMinutes`, `billableMinutes`, `expectedMinutes`, `peopleInScope`, `peopleWithTime`, `daysLogged`}, `series` {`bucket` `day`·`week`, `points[]` {`date`, `billableMinutes`, `nonBillableMinutes`, `expectedMinutes`}}, `groups` {`items[]`, `total`, `page`, `limit`}, and for `scope=person` also `person` and `weeks[]`. |
| GET | `/timesheets/reports/items` | A person's work items for the drill-down: `userId`, `from`, `to`, `counts`, `cursor`, `limit` → `{ items[], nextCursor, total }`. |
| GET | `/timesheets/reports/export` | `text/csv`; the reports query plus `kind` (`summary` · `detail`). |
| GET | `/timesheets/team/export` | `text/csv`; the Team query (`periodStart`, `teamId`, `status`, `q`). |

Every endpoint applies BR-11/BR-13; errors: 401 signed out, 404 out of scope,
422 invalid range or over the export cap.

## 5. UI

**Stitch 31 (ADR-0085).** Where this text and Stitch 31 differ in look,
Stitch wins; behaviour is as written here.

- **Tabs:** My timesheet · Approvals · Team · **Reports**. Reports shows to
  everyone (Approvals and Team keep their own rules, 38).
- **Toolbar** (one row): scope picker (hidden for people who can only see
  themselves; a "Your time" label instead) · ‹ › period steppers · period
  picker (presets + custom range) · Counts segmented (All logged | Approved
  only) · Group by segmented (Person | Project | Activity | Client; no Person
  for a one-person scope) · filter chips. **Export CSV** sits at the right of
  the tab row (the toolbar is full at 1280px), disabled when nothing is
  logged.
- **Tiles:** Logged ("N of M people logged time") · Billable (share and
  non-billable) · Logged vs expected ("of Xh expected" + the HR caveat when HR
  is not connected) · People (or Days logged for a person).
- **Logged by day** chart (ECharts bar, stacked): billable `brand` under
  non-billable `cat-cyan`, a dashed neutral Expected line, explicit zeros on
  non-working days, an HTML legend, a caption with people, working days and
  Counts, and a screen-reader summary (03_Data_Visualisation §4).
- **Table** by the chosen grouping, sorted by logged. Person grouping pages
  (25 per page with 10/25/50/100), so its totals row comes **first** and stays
  on every page; project, activity and client groupings are short, so their
  totals row comes **last**, with the No project / No client row just above it
  whatever its size. Person rows: person, team, logged, expected,
  vs expected, billable, billable %, days logged. Project/client rows: name,
  client/projects, logged, share (bar + %), billable, billable %, people.
  Activity rows grouped by category.
- **Drill-down** (person): breadcrumb back to the scope, person header, tiles,
  chart, Work items card, Weeks in this period card.
- **Export dialog:** Summary / Detailed radio cards with row counts and the
  column list, the filename, the audit note, Download CSV.
- **Team tab** (38): **Export CSV** next to search, with the same dialog for
  the week.
- **Empty states:** nothing logged in the period ("Nothing logged between X
  and Y" + "Go to My timesheet" for your own time); no people in a filter.
  Under the toolbar, for someone who can only see themselves: "You can see your
  own time. Team managers, and people HR gives access to, see their teams."

## 6. Acceptance Criteria

| Given / When / Then | Test |
|---|---|
| A member with no team opens Reports and sees their own time; requesting a colleague (`scope=person&userId=…`) is 404. | I, E |
| A manager reports on a direct report and on someone in a descendant team; someone in a sibling team is 404; the manager is not in their own team scope. | I |
| A `VIEW_TIME_REPORTS` holder (granted member) reports on Everyone; a user in another org is 404. | I, E |
| An approver who is not a manager and holds no grant sees only their own time on Reports. | I |
| Person, project, activity and client groupings of one period sum to the same logged and billable totals as the tiles. | U, I |
| Approved only excludes logs on Draft, Submitted and Returned weeks. | I |
| Expected counts days up to today only, honours a mid-range week-start change, and excludes non-working days; a period of only non-working days shows "—". | U |
| A later change to a project's billable default does not change a past report. | I |
| A range over 366 days is 422. | U, I |
| Summary CSV rows equal the table rows (all pages) and totals; Detailed CSV rows equal the logs in scope; a cell starting with `=` is prefixed. | I |
| An export over 100,000 rows is 422 and writes no file. | I |
| Each export writes one `TIME_EXPORTED` audit row with kind, parameters and row count. | I |
| The Team tab's Export CSV returns the people and days on screen for the same filters. | I, E |
| Every screen showing Expected shows the HR caveat while HR is not connected. | E |

## 7. Validation (Zod, shared client ↔ server)

- `from`, `to`: ISO dates; `to >= from`; range ≤ 366 days (422 with the
  reason).
- `scope`: enum; `team` requires `teamId` (cuid); `person` requires `userId`
  (cuid); `me` and `everyone` take neither.
- `counts`: `all` | `approved` (default `all`). `groupBy`: enum.
- `projectId`, `activityId`, `clientId`: optional cuids (at most one each).
- `page` ≥ 1; `limit` ∈ {10, 25, 50, 100}; `cursor`: opaque string.
- `kind`: `summary` | `detail`.

## 8. Future Scope

- **Approver-scoped reports** (TS-25), if a PROJECT approver needs totals for
  their project's lines without a manager's scope.
- **XLSX export** (TS-26).
- **Scheduled delivery** — "email HR last month's approved report on the 2nd"
  (TS-27; needs the production scheduler, GL-10, and the email module).
- **Leave- and holiday-aware expected hours** once HR is connected (TS-7);
  the formula already takes them (37 BR-13).
- **Rates and amounts** — out of scope by founder decision (TS-11).
