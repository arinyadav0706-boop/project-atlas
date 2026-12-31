# 21 — Workload

**Version:** 3.3 · **Status:** Implemented (V2 Epic 3); Stitch 18–19 (module 14, 2026-12-16) · **ADR:** ADR-0034, ADR-0073
(model), ADR-0032 (manager visibility), ADR-0030 (time tracking), ADR-0036
(charts)

**v2.0 (2026-08-10)** — the page is rebuilt on the design-system primitives
(§5 rewritten) and gains one new panel, **Project balance**, which needs one
new derived field on the response (BR-16). No schema change: the project a
person's work belongs to is already on `Issue.projectId`.

**v3.1 (2026-12-27, audit fixes)** — idle people are named under Has room
(BR-21); archived projects no longer count (BR-2, decided by Arin
2026-12-27); the picker counts active members only (BR-12); minutes against a
week with no working days left are over capacity (BR-13a); estimated vs logged
and story points per person (BR-20); an **Active sprints** filter (BR-18); an
**Unassigned** figure (BR-19); a per-project view for project leads (BR-17);
bands from unrounded weeks (BR-6). No schema change. BR-3 still rules out a
project filter, and now says why.

**v3.2 (2026-12-30, WL-5)** — a grid cell opens the issues behind its number
(BR-22): one new read, `GET /api/workload/users/{userId}/issues?week=…`,
under BR-11's scope check and audit, placed by the grid's own allocation. No
schema change.

**v3.3 (2026-12-31, WL-12, WL-13)** — the Total column, the Total row and the
grand total open their issues too (BR-23): `week=total` on the cell read, and
one new roll-up read, `GET /api/workload/issues`, for a column across the
grid's people. Every list pages 50 at a time behind "Show more", on a keyset
cursor, with the cell's full minutes and count on every page (BR-22). No
schema change.

## 1. Overview

Workload answers one question for a manager: **who on my team is overloaded,
and who has room?** It joins the two axes EAGLES already models — the people
axis (`Team`/`TeamMembership`) and the effort axis (`Issue.estimateMinutes` +
`WorkLog`) — and reports, for every direct member of a chosen team, how much
unfinished work is queued against them **across every project**.

It is deliberately read-only. Rebalancing happens by reassigning an issue in
the existing Issues/Board UI; Workload is the instrument, not the lever.

**Where it is shown.** The Workload page (`/workload`, its detail routes) is
the full answer. Since 2026-12-27 a short form is on **Home** as the **Team
load** panel (02_home BR-28, ADR-0100): the default team (BR-12) in three
bands — Overloaded, Balanced, Has room (BR-21's order) — with the first five
names each, linking to `/workload/people?teamId=…&person=…`. It is built from
`getWorkload` with no arithmetic of its own — asking it for the rows and
totals only (`parts: "rows"`, HOME-32: the grid, Project balance and the
unassigned count are skipped on the same code path) — for BR-8's **team path only** (not
a project lead's view, BR-17), and like the team list it is not audited
(ADR-0096 §4). A change to the bands, their order or BR-8 changes it too.

## 2. Business Rules

| # | Rule |
|---|---|
| BR-1 | **Load = remaining effort.** For each open issue assigned to the person, `remaining = max(estimateMinutes − loggedMinutes, 0)`; the person's load is the sum. Logged work is behind them, not ahead. |
| BR-2 | **Open** means `status ≠ DONE` and `deletedAt IS NULL`, in a live (non-deleted) project of the caller's organization **whose status is not `ARCHIVED`** (decided by Arin 2026-12-27; 12_Metrics "Live issue", workload clause). Done work never counts as load, and neither does work left open in an archived project: nobody is going to do it, and counting it made people look busier than they are. Every workload read applies this: the summary, the drill-in, Home's personal panel, and the lists the page links to (the Issues list already reads active projects only). |
| BR-3 | **Cross-project by construction.** Every project in the organization is included; there is no project filter. A person's load is the sum of what they owe everywhere. **Why there is still no project filter (re-examined 2026-12-27 against the V2 plan's "filter by team/project/sprint"):** capacity belongs to the person, not to a project. A project filter would compare one project's slice of someone's work with their whole week, so a person three weeks deep across three projects would read *Has room* in each of them — the exact blindness this page exists to fix (ADR-0034, Jira's per-board capacity). The project question a manager does ask, "how is this project's work spread across my team", is answered without re-banding anyone: Project balance (BR-16) and its detail route, where each row opens the team's open issues in that project. Two narrowings exist and are not filters on this rule: the **Active sprints** filter (BR-18) narrows by *time*, which keeps the comparison with capacity meaningful, and a **project lead's view** (BR-17) is limited to their projects because that is all they may see, and says so on screen. |
| BR-4 | **Unestimated work is counted, never guessed.** An open issue with no estimate increments `openIssues` and `unestimated`, and contributes **0** to remaining effort. No default estimate is ever imputed. |
| BR-5 | **Weeks of work** = `remainingMinutes ÷ weeklyCapacity`, where `weeklyCapacity = Organization.workingMinutesPerDay × Organization.workingDaysPerWeek` (default 8 h × 5 d = 40 h). Set per organization in Admin → Organization (ADR-0034 amendment); a 6-day company gets 6-day weeks. Every view states the basis it used. |
| BR-6 | **Status bands:** `IDLE` (no open issues) · `LIGHT` (< 0.5 weeks) · `BALANCED` (0.5–2 weeks) · `OVERLOADED` (> 2 weeks). Bands are computed from the **unrounded** weeks (`remainingMinutes ÷ weeklyCapacity`); one-decimal rounding is for display only. Banding the rounded value moved every edge by up to 0.05 weeks, so Overloaded started near 82 h on a 40 h week instead of just past 80 h. A consequence: someone at 80.5 h shows "2.0 wk" and is Overloaded, which is true — they are over by less than the rounding. |
| BR-7 | **Scope = one team's direct members.** Selecting a parent team does not roll up descendants; each descendant team is separately selectable. |
| BR-8 | **Who may look** (server-side, service layer): a manager may inspect any team they manage plus all its descendants (ADR-0032); an org admin holding `MANAGE_TEAMS` may inspect any team in the organization; a **project lead** may inspect each active project they lead (BR-17). Everyone else has an empty scope and sees the empty state. The team path is decided by the people-visibility rule with `MANAGE_TEAMS` as Workload's org-wide capability (ADR-0096); Workload holds no rule of its own for it. The lead path is a project scope beside that rule, not part of it (ADR-0096 matrix). |
| BR-9 | **Tenant isolation (F-1).** A `teamId` outside the caller's organization — or outside their scope — resolves to `NotFoundError`, never a leak. |
| BR-10 | Rows sort by remaining effort descending, so the most loaded person is first; ties break by name. |
| BR-12 | With no `teamId` given, the view opens on the **largest team in scope** (most direct members, **counting active accounts only** — a deactivated member is not on the page, so they must not inflate the picker's "· 8 people" or win the default; audit 2026-12-27). With no team in scope, it opens on the led project with the most people (BR-17). An org chart carries thin parent teams ("Engineering · 1 person"); landing on one because it sorts first alphabetically wastes the first screen. The picker itself stays alphabetical for scanning. |
| BR-11 | The person drill-in lists that person's open issues (key, title, project, status, priority, estimate, logged, remaining), most-remaining first, capped at 50, and is subject to the same scope check as the summary (`canViewUserWork`, or for a lead's project BR-17's check). It applies the same narrowing as the page it was opened from: a lead's project (BR-17) and the Active sprints filter (BR-18) are carried to it and enforced by the service. Opening someone else's drill-in through the team path is a management read, audited `MANAGEMENT_VIEW` once per viewer, person and day (ADR-0096 §4); through a lead's project it is not, because that is granted by the project, whose issues every employee may already read (03_projects BR-7). |
| BR-13 | **Time phasing (ADR-0035).** Each open issue's remaining effort is placed in time by the scheduling chain, first match wins: (1) the issue's own `startDate`+`dueDate` — *dormant, the column does not exist yet (WL-4)*; (2) `dueDate` alone → spread from **today** to the due date; (3) the issue's sprint `startDate`+`endDate`; (4) none of these → **Unscheduled**. A window is clamped to today, and a window whose end has already passed becomes **Overdue** — that covers both a missed due date and work still open in a sprint that has ended. Effort divides evenly across the **working days** of the window (BR-5's week), then sums into UTC Monday-start week buckets. |
| BR-13a | **This week's percentages are of the working days left** (audit A-16, decided with 12_Metrics §2). Effort is spread from today, so the current column can only hold today and the working days after it; dividing it by a whole week made a full Thursday read as 40%. Each week column carries `capacityMinutes` — `working days left this week (today included) × workingMinutesPerDay` for the current week, the whole working week for the others — and its cells are percentages of that. The header says "this week · 2 days left". Weeks of work (BR-5) and the bands are unchanged. **A week column with no working days left (a 5-day company on a Saturday) has capacity 0:** any minutes in it are over capacity, flagged like any other over-capacity cell, and the cell reads "no days left" instead of a percentage — dividing by zero used to print "100%" with no flag (audit 2026-12-27). Every cell carries `overCapacity = minutes > capacityMinutes` from the server, so the flag never depends on how a percentage was rounded. |
| BR-13b | **"Today" and the weeks are the organization's** (ADR-0095). The current week, the days left in it and the day effort is spread from all come from `orgToday`: the timesheet policy's time zone, UTC when there is none. In India the grid moves to the new week at 00:00 IST on Monday, not 05:30, so it agrees with the timesheet, Home and the `THIS_WEEK` filter. Dates stay calendar dates. |
| BR-14 | **The grid never invents or drops effort.** A person's Overdue + four week columns + Later + Unscheduled always sums exactly to the `remainingMinutes` the list view shows for them. `Later` exists precisely to hold effort spreading beyond the fourth week, so the horizon cannot silently swallow it. |
| BR-15 | **Inference is visible.** Effort placed from *sprint* dates rather than the issue's own is marked in the UI (`S`), because a manager must be able to tell a real date from a guess. |
| BR-16 | **Project balance.** The same open issues, regrouped by their project: for each project the team has open work in, `remainingMinutes`, `openIssues`, the number of *distinct team members* carrying that work, and `weeksPerPerson = (remainingMinutes ÷ people) ÷ weeklyCapacity`. Per-project effort is broken down per person, so a project bar shows *whose* load it is. Projects sort by remaining effort descending. This is a regrouping of the rows, not a second query: the totals reconcile with `totals.remainingMinutes` by construction. **`weeksPerPerson` is a spread, not a forecast** — it says how the queue would sit if that project's work were split evenly among the people already on it, and the UI must label it as such. |
| BR-16a | **A project row opens what it counts** (audit A-15): the team's open issues in that project (`/projects/{id}/issues?openOnly=true&teamId=`), not the whole project. On the full table the whole row is the link, and each person's segment opens that person's open issues there. Under the Active sprints filter the link also carries that project's active `sprintId`. |
| BR-17 | **A project lead's view** (V2 Slice A, audit 2026-12-27). Every active (non-archived, non-deleted) project in which the caller holds an explicit `LEAD` membership is a scope of its own, listed in the picker after the teams as "Name (project) · N people". Its people are the project's active `LEAD`/`MEMBER` members, plus anyone else still assigned open work there (someone removed from the project keeps their assignments, and their work must not vanish); viewers are not listed, since they cannot be assigned work. **Every figure counts that project's work only** — a lead may not see what their people owe elsewhere — and the page says "Open work in this project only; their total across projects may be higher." Bands are computed on that share. Enforced in the service: a `projectId` the caller does not lead is a 404, and the drill-in for a lead checks the person is in that project and returns only that project's issues. An org admin's implied lead rights (ADR-0024) do not list every project here; admins already see every team. Project balance is hidden in this view (it would be one row). |
| BR-18 | **Active sprints filter.** "All open work" (default) or "Active sprints": only open issues in a sprint whose status is `ACTIVE`, in any project of the scope. It narrows by time, so the bands still mean something — "is the current commitment more than this person can do" — and the footnote says the filter is on. A team spans projects and each project runs its own sprint, so this is every active sprint, not one chosen sprint. Links out carry `sprintId` when the counted work sits in exactly one sprint; when it spans several, the Issues list (one `sprintId` at most) cannot express "any active sprint", so the link opens all open work of that kind and is labelled accordingly. |
| BR-19 | **Unassigned work is visible.** Open issues with no assignee are nobody's load, so they appear in no row; the page states their count — "14 open issues in these 3 projects have no assignee" — with a link to the Issues list filtered to them (`projectIds=…&unassigned=true&openOnly=true`). *These projects* are the ones the team has open work in (Project balance), capped at the 50 with the most remaining effort (the Issues filter's own bound), or the lead's project. The Active sprints filter applies to it as to everything else. |
| BR-20 | **Estimated vs logged, and points.** Per person, and on the drill-in: `estimated = Σ estimate` and `logged = Σ logged` over their **open estimated** issues — time logged on an unestimated issue has no estimate to compare with and is left out of both, so the pair is like for like. `remaining` is not `estimated − logged`: an overrun issue contributes 0 to remaining (BR-1) but its whole log to `logged`. `points = Σ storyPoints` over their open issues (`null` counts 0, 12_Metrics); the team total is the sum. Shown on All people and the drill-in, and the team's points under the Open issues tile. |
| BR-21 | **Has room names everyone with room.** The Has room list holds `IDLE` people first (nothing open — the most room), then `LIGHT` people with the least remaining first. Idle people used to be counted in Team mix but never named, so an all-idle team read "Nobody has spare capacity right now". When the list really is empty it says "Everyone has at least half a week queued." |
| BR-22 | **A grid cell lists what it counts** (WL-5, 2026-12-30). Selecting a person's non-zero cell in the By week grid — Overdue, a week column, Later or Unscheduled — lists exactly the issues whose effort the cell holds, each with **that cell's share** of its remaining effort, most first, then by key. It is computed by the grid's own per-issue allocation (`lib/allocation.ts`, the same function `placeIssue` sums), over the same open issues the grid read for that person under the same scope and filter (a team, or a lead's project, and Active sprints), so the shares always sum to the cell (an oracle integration test pins this, weeks split by due date and by sprint dates included). An issue contributing 0 minutes — unestimated (BR-4), or logged past its estimate (BR-1) — is in no cell and is not listed. **Paging** (WL-13, 2026-12-31): 50 issues a page, in that order; `nextCursor` (opaque, a keyset on the last row's minutes, key and id — ADR-0083, no OFFSET) fetches the next 50, and is null on the last page. Every page carries the cell's full `minutes` and `issueCount`, so "Showing 50 of 63" is exact; across the pages every issue appears exactly once while nothing changes underneath. A malformed cursor is a 422. **Scope:** BR-11's check (`canViewUserWork`, or for a lead's project BR-17's), and with `teamId` the team must be in the caller's scope and the person one of its active direct members; the person must be an active account, as every grid row is. Anything else is a 404. **Audit:** opening someone else's cell through the team path is the same person-level read as the drill-in and writes the same `MANAGEMENT_VIEW` (`surface: WORKLOAD`, once per viewer, person and UTC day, ADR-0096 §4) before any issue is read; through a lead's project it writes nothing (BR-11). `week` names a column of the grid as it is *now* (the org's today, BR-13b); a week no longer on it — a page left open over a Monday — is a 422 asking for a reload, never a list for a different column. |
| BR-23 | **The totals list what they count** (WL-12, 2026-12-31). Each total in the By week grid opens a list on BR-22's terms — the same allocation, order and paging — so the shares sum to the total. **A person's Total** (`week=total` on the cell read) lists every issue in any of their columns, each with its whole remaining effort (the sum of its column shares, BR-14), summing to `totalMinutes`; it is a read of one person's work, so it has BR-22's scope check and writes the drill-in's `MANAGEMENT_VIEW` on the team path. **A column's Total** (the Total row) and **the grand total** (`week=total`) list the issues in that column across **every person of the grid** — the team's active direct members (BR-7), or a lead's project's people counting that project's work only (BR-17) — each row naming its assignee, summing to the Total row's figure. **Scope:** exactly one of `teamId` (a team in the caller's scope, BR-8) or `projectId` (a project they lead, BR-17); anything else is a 404, both or neither a 422. **Audit:** none. It is a team roll-up, like the grid itself and the issue list filtered to a team (ADR-0096 §2 and §4, RBAC-10): one row per member per open would bury the log, and a single person's work is opened, and audited, from their own row. |

## 3. Database

Workload adds two columns to `Organization` (ADR-0034 amendment, migration
`20260805210000_org_working_week`, additive with defaults):
`workingMinutesPerDay` (default 480) and `workingDaysPerWeek` (default 5).

Otherwise it reads existing tables only:
`Team`, `TeamMembership`, `User`, `Issue` (`assigneeId`, `status`,
`estimateMinutes`, `dueDate`), `WorkLog` (`minutes`), `Project`
(`organizationId`), and `Sprint` (`startDate`, `endDate`) through the issue's
sprint relation. Since v3.1 it also reads `Project.status` (BR-2),
`Issue.storyPoints` (BR-20), `Sprint.status` (BR-18) and `ProjectMember`
(`role`, for BR-17) — all existing columns.

**The time-phased grid adds no schema at all** (ADR-0035). It reads the dates
the team already keeps. `Issue.startDate` is deliberately *not* introduced —
it stays as backlog **WL-4**, owned by the Gantt/Timeline module, which unlike
workload cannot function without it.

## 4. API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/workload?teamId=<id>` · `?projectId=<id>` · `&sprint=active` | Scope (selectable teams, and projects the caller leads) + the selected scope's rows and totals. `teamId` and `projectId` are mutually exclusive (422 when both); both omitted → the largest team in scope, else the largest led project (BR-12, BR-17). `sprint=active` → BR-18. |
| `GET` | `/api/workload/users/{userId}?projectId=&sprint=active` | That person's open issues (drill-in), scope-checked, narrowed like the page it came from (BR-11). |
| `GET` | `/api/workload/users/{userId}/issues?week=<YYYY-MM-DD\|overdue\|later\|unscheduled>&teamId=\|projectId=&sprint=active` | The issues behind one grid cell, with each one's share of it (BR-22). `week` is a week column's Monday (`grid.weeks[].start`'s date), one of the three named columns, or `total` for the person's Total (BR-23). `teamId` and `projectId` are mutually exclusive (422). `cursor` = the previous page's `nextCursor`. Same scope and audit as the drill-in. |
| `GET` | `/api/workload/issues?week=<YYYY-MM-DD\|overdue\|later\|unscheduled\|total>&teamId=\|projectId=&sprint=active&cursor=` | The issues behind one Total-row figure, across the grid's people (BR-23). Exactly one of `teamId` / `projectId` (422 otherwise). A roll-up: not audited. |

`WorkloadDto`:

```jsonc
{
  "teams":  [{ "id": "…", "name": "Payments Squad", "memberCount": 8 }],  // active members (BR-12)
  "ledProjects": [{ "id": "…", "key": "EAG", "name": "EAGLES Platform", "memberCount": 5 }], // BR-17
  "selectedTeamId": "…",        // exactly one of these two is set when there is a scope
  "selectedProjectId": null,
  "sprint": null,               // "active" when the BR-18 filter is on
  "unestimatedSprintId": null,  // the one sprint the unestimated work sits in, when the filter is on and there is exactly one
  "rows": [{
    "userId": "…", "name": "…", "email": "…", "avatarUrl": null,
    "openIssues": 12, "unestimated": 4, "points": 13,
    // estimated/logged: open ESTIMATED issues only (BR-20)
    "remainingMinutes": 3600, "estimatedMinutes": 4800, "loggedMinutes": 1200,
    "weeksOfWork": 1.5, "status": "BALANCED"  // band from unrounded weeks (BR-6)
  }],
  "totals": {
    "people": 8, "openIssues": 91, "unestimated": 30, "points": 120,
    "remainingMinutes": 28800, "overloaded": 2, "idle": 1
  },

  // Open work nobody is assigned (BR-19), in the projects listed.
  "unassigned": { "openIssues": 14, "projectIds": ["…"], "sprintId": null },

  // The same effort as `rows`, regrouped by project (BR-16). Sums to
  // totals.remainingMinutes; a project appears only if the team has open work
  // in it.
  "projects": [{
    "projectId": "…", "key": "EAG", "name": "EAGLES Platform",
    "sprintId": null,   // its active sprint, under the BR-18 filter
    "openIssues": 34, "unestimated": 9,
    "remainingMinutes": 12600, "people": 5, "weeksPerPerson": 1.1,
    // Whose load this project is, most first. Bounded by team size (BR-7);
    // a member with only unestimated work here appears with 0 minutes.
    "segments": [{ "userId": "…", "name": "…", "minutes": 4800, "status": "OVERLOADED" }]
  }],

  // The same effort as `rows`, redistributed across weeks (BR-13, ADR-0035).
  // One service call feeds both views, so they cannot disagree.
  "grid": {
    "weeks": [{ "start": "2026-08-03T00:00:00.000Z", "label": "Aug 3–7", "isCurrent": true, "capacityMinutes": 960 }],
    "rows": [{
      "userId": "…", "name": "…", "avatarUrl": null,
      // percentOfCapacity is null when the column has no capacity (BR-13a);
      // overCapacity = minutes > capacity, decided on the server.
      "overdue": { "minutes": 360, "percentOfCapacity": 15, "overCapacity": false, "inferred": false },
      "weeks":  [{ "minutes": 1920, "percentOfCapacity": 80, "overCapacity": false, "inferred": true }],
      "later":  { "minutes": 0, "percentOfCapacity": 0, "overCapacity": false, "inferred": false },
      "unscheduledMinutes": 1500,
      "totalMinutes": 3780          // === rows[].remainingMinutes (BR-14)
    }],
    "hasOverdue": true,             // column shown only when non-empty
    "hasLater": false,
    "hasInferred": true,            // any cell placed from sprint dates
    "weeklyCapacityMinutes": 2400
  }
}
```

`WorkloadCellIssuesDto` (BR-22):

```jsonc
{
  "userId": "…",
  "week": "2026-12-28",          // as asked: a Monday, or overdue | later | unscheduled
  "label": "Dec 28–Jan 1",       // the column's header ("Overdue", "Later", "Unscheduled")
  "minutes": 1920,               // === the grid cell's minutes
  "issueCount": 3,               // issues with effort in the cell; `issues` is one page of at most 50
  "nextCursor": null,            // the next page's cursor, null on the last (BR-22)
  "issues": [{
    "id": "…", "key": "EAG-12", "title": "…", "status": "IN_PROGRESS",
    "projectId": "…", "projectKey": "EAG", "projectName": "EAGLES Platform",
    "minutes": 960,              // this cell's share of the issue's remaining effort
    "inferred": false,           // placed from sprint dates (BR-15)
    "dueDate": "2027-01-08T00:00:00.000Z"
  }]
}
```

With `week=total`, `label` is `"Total"`, `minutes` equals the row's
`totalMinutes`, and each issue's `minutes` is its whole remaining effort.

`WorkloadColumnIssuesDto` (BR-23) is the same without `userId`, and each issue
also carries `"assigneeId"` and `"assigneeName"`; `minutes` equals the Total
row's figure for that column (or the grand total for `week=total`).

## 5. UI

Route `/workload`, reached from the sidebar (shown to team managers, project
leads and org admins — a convenience; the boundary is server-side).

Built on the shared design-system primitives (`Card`, `StatTile`, `PageHeader`,
`EmptyState` — `docs/05_UI/01_UI_Design_Principles.md` §7), so the page matches
Home rather than carrying its own look.

**Layout.** Page header, then the summary tiles, then the estimate-coverage
banner, then a two-column grid at `lg` and above, the right column twice the
width of the left:

| | Left column (1 col) | Right column (2 cols) |
|---|---|---|
| top | Team mix (donut) | Weeks queued per person |
| | People at a glance | Project balance |
| | | Overloaded · Has room, side by side |

The header row carries the title and subtitle on the left and, on the right,
the scope picker, the work filter (All open work · Active sprints, BR-18) and
By person · By week (Stitch 18, ADR-0073). In a lead's project view (BR-17) the
subtitle reads "Open work in this project only; their total across projects
may be higher." Every link out carries the scope and the filter
(`teamId` or `projectId`, and `sprint=active`).

Everything collapses to a single column below `lg` in that same reading order:
the shape of the team, then the individuals.

**The dashboard holds no full lists.** It ends after the grid. All people and
the complete project ranking are their own routes:

| Route | Holds |
|---|---|
| `/workload/people?teamId=&person=` | Every member, grouped by band, with the per-person drill-in (BR-11). `person` deep-links one row open and scrolls to it. Also takes `projectId` (BR-17) and `sprint=active` (BR-18). |
| `/workload/projects?teamId=` | Every project the team has open work in, as a table (Stitch 19b): remaining, who carries it, people, issues, weeks per person; 25 a page. |

This replaced an in-page **All people** section that the summary cards scrolled
to. Seventeen members made the dashboard 3.1 viewport-heights tall — measured,
not estimated — so the charts it exists for were below the fold, and "View all
people" moved the page in a way indistinguishable from a jump. `?teamId` is
carried on every link because the team is client state on the dashboard and must
not be re-guessed by the detail route. The general rule is in
`docs/05_UI/01_UI_Design_Principles.md` — "Detail routes, not in-page anchors".

- **Scope picker** — the teams in scope, with active-member counts (BR-12),
  then the projects the caller leads, as "Name (project) · N people" (BR-17),
  in the header row beside the work filter and the By person / By week toggle.
- **Work filter** — "All open work" or "Active sprints" (BR-18); the footnote
  says "Counting only work in active sprints." while it is on.
- **Summary tiles** — people, open issues (with the team's story points
  beneath, BR-20), total remaining, overloaded count;
  the overloaded tile turns `destructive` only when the count is non-zero.
  **No trend deltas and no sparklines.** Both need a historical series EAGLES
  does not record, and two of the four figures cannot be reconstructed
  truthfully because `estimateMinutes` is not versioned (backlog **UI-4**).
- **Estimate-coverage banner** — "153 of these 259 open issues have no
  estimate, so the figures below understate the real load", shown only when
  `unestimated > 0`. This is the single most important caveat on the page: it
  is the difference between "the team is fine" and "the team looks fine
  because half the work is uncounted". "View unestimated →" opens
  `/issues?teamId=…&hasEstimate=false&openOnly=true` — this team's, not the
  whole org's (22_saved_views BR-14a, ADR-0073 §1). `teamId` *is* the
  manager's people scope on that list (the Issues filter has no multi-assignee
  key), so the link carries who, not which projects. For a manager who is not
  a member of every project their people work in, the Issues list adds the
  projects that team's direct members work in (22_saved_views BR-2a,
  ADR-0096 §3), so the list counts what the banner counts (WL-10, closed).
  In a lead's project
  view the link is `projectIds=<project>&hasEstimate=false&openOnly=true`,
  which also lists that project's unassigned unestimated issues — those are
  on the Unassigned line, not in anyone's row. Under the Active sprints filter
  it carries `sprintId` when the work sits in one sprint, else it reads "View
  all unestimated →" (BR-18).
- **Unassigned line** (BR-19) — under the banner, only when non-zero: "14 open
  issues in these 3 projects have no assignee, so they are in nobody's load."
  with "View unassigned →".
- **Team mix** — a donut of how many people sit in each status band, the team
  size in the hole, and an HTML legend carrying label, count and percentage in
  aligned columns. The ring is SVG (Stitch 18, ADR-0073), not a chart
  library: four arcs with round caps need no canvas.
- **People at a glance** — the four bands as four small tiles, each stating its
  own threshold (`> 2 wk`, `0.5 – 2 wk`, `< 0.5 wk`, `0 issues`). The bands are
  the page's vocabulary, so they are written down rather than left to a legend.
- **Project balance** (BR-16) — one row per project: name, a bar segmented by
  person and coloured by that person's status band, and `N wk per person`. A
  bar that is mostly red means the project's work sits on people who are
  already over. **Capped at five rows**, with the true project count in the
  header pill and a link to `/workload/projects` for the complete list. The cap
  is about readability, not permission: a manager is entitled to every project
  their team touches, and gets them all on the detail route. Around a dozen bars
  the ranking — which is what the card is for — stops being legible. The link
  renders whenever the route exists, not only when rows overflow; gating it on
  overflow left the route unreachable for a team with four projects.
- **Overloaded** and **Has room** — the two actionable lists, side by side
  under Project balance, because rebalancing is a move *from* one *to* the
  other. Has room lists idle people first, then light ones, least queued first
  (BR-21); each person's pill and disc take their own band's colour, so "no
  open work" and "0.3 wk" are told apart.
  Selecting a person opens `/workload/people?person=<id>` with their row already
  expanded and scrolled into view. When a list is empty its card stays compact:
  "Nobody is over two weeks queued" is one line of good news and should not
  occupy the height of a five-person list. Has room's empty line is "Everyone
  has at least half a week queued."
- **Weeks queued per person** — a horizontal bar chart, one bar per person on a
  shared zero-based axis in weeks, most loaded at the top, coloured by status
  band, with dashed reference lines at the **0.5** and **2** week band edges
  (BR-6). Each bar carries its weeks inside it ("2.6 wk") and
  `remaining · N issues` at the right of its track. Drawn in HTML rather than
  on a canvas since Stitch 18 (ADR-0073 §2), so a bar holds its own label. This is what makes
  two people comparable: the CSS mini-bars it replaced were scaled to a fixed
  2-week width with no ticks, so "how full is this" was unanswerable and people
  in different status groups could not be compared at all (backlog UI-2).
  **People with nothing queued are excluded from the plot**, with the count
  stated in the card header ("5 with no open work not shown"). They were five of
  seventeen rows on the seeded team — a third of the chart's height spent on
  empty tracks, squashing every real bar. The count is not lost: it is a band in
  Team mix, a tile in People at a glance, and a group on the All people route.
  The chart carries names only, not avatars, as in Stitch 18: the name is the
  information, and avatars appear in every list on the page.
- **Grouped rows** — on the All people route, people are grouped under status
  headings (Overloaded → Balanced → Has room → No open work) with a count
  each, each group collapsible; search narrows before paging, 25 a page. Status is
  carried by the heading (text **and** colour, never colour alone), and the
  colours are the same tones the charts use, so a status is never one colour
  above and a different one below.
- **Person rows** — avatar, name, and two figures: weeks queued, and
  `remaining · N issues · P pts` beneath it; from `md` up, "est. 40h · logged
  12h" sits before them (BR-20). The row carries no load bar of its own;
  that job belongs to the chart, and duplicating it only added density.
- **Basis footnote** — "Based on a 8h × 5 days = 40h week", so no figure on the
  page is unexplained (BR-5).
- **Drill-in** — expanding a row loads that person's open issues as a table —
  KEY · TITLE · PROJECT · STATUS · PRIORITY · ESTIMATE · LOGGED · REMAINING,
  "no est." for an unestimated one — each key linking to the issue page where
  it can be reassigned, and a footer summing it by project ("PL 64h · BA 40h ·
  2 unestimated") and stating "Estimated 40h · logged 12h, on estimated
  issues" (BR-20). Logged on an unestimated row is shown muted and left out of
  that sum. When the person has unestimated work, the footer links "View their
  unestimated →" to `/issues?assigneeId=<id>&hasEstimate=false&openOnly=true`.
- **Empty states** — no scope ("You don't manage a team or lead a project
  yet"), empty team, and a team where nobody has open work.

### 5.1 The "By week" grid (ADR-0035)

A **By person / By week** toggle sits beside the team picker. "By person" (the
list above) stays the default and answers *who is overloaded*; "By week" answers
*when*. Both render from the same response.

- **Columns** — `Overdue` · four week columns · `Later` · `Unscheduled` ·
  `Total`, and a **Total** row beneath (Stitch 18b). Overdue and Later appear
  only when they carry something, so the grid reflows rather than showing a
  permanently empty column. Overdue cells use the same ramp as the weeks;
  the header carries the meaning (ADR-0073 §4).
- **Headers are real dates** — `Aug 3–7`, with "this week" marked. Never
  `+2 wk`: a manager should recognise the week from their own calendar instead
  of counting forward.
- **Cells show hours *and* percentage.** The hours are the magnitude, the
  percentage of that person's weekly capacity is the pressure, and the
  background is a single-hue opacity ramp of that same percentage. Over
  capacity (`overCapacity`, BR-13a) additionally gets a coral outline and red
  figures — never colour alone; at exactly 100% after rounding it reads
  ">100%". A column with no working days left reads "no days left" in red
  under any minutes it holds.
- **`S` marker** — the cell's effort was placed from the issue's *sprint* dates
  rather than its own due date (BR-15), explained in the legend above the grid.
- **Unscheduled shows a plain number, not a percentage** — there is no time
  period for it to be a percentage of.
- **Sticky first column, horizontal scroll inside the grid's own container**,
  never the page.
- Rendered as a semantic `<table>`, not an ECharts canvas — see ADR-0035 §7 for
  why this is a deliberate exception to ADR-0036.
- **Footnote** — "Demand by due date, not a plan." The Unscheduled header
  says what it holds on hover.
- **A cell opens its issues** (BR-22). Every non-zero person cell (Overdue,
  the weeks, Later, Unscheduled) is a button named for the person, the column
  and the value ("Ana Rao, Dec 28–Jan 1: 16h, 40% of a week"); a zero cell
  stays a plain dash and is not focusable. Enter or a click opens a popover
  anchored to the cell, in the calendar's "+N more" popover style: a header
  with the person, the column and "16h · 3 issues", then one row per issue —
  key, title, project chip, status pill, that cell's hours and the `S` mark
  when sprint dates placed it — each row a link to the issue. A list longer
  than a page says "Showing 50 of 63" beside a **Show more** button that
  appends the next 50 (WL-13), and every person's list ends with "All their
  open work →" to the person's drill-in (`/workload/people?person=`). Escape
  or the close button closes it and focus returns to the cell.
- **The totals open too** (BR-23). A person's non-zero Total is a button
  ("Ana Rao, total: 17h 30m") opening "Ana Rao · Total". Each non-zero figure
  in the Total row is a button ("Total, Dec 28–Jan 1: 40h") opening
  "Total · Dec 28–Jan 1", and the grand total ("Everyone, total: 120h") opens
  "Everyone · Total"; their rows add the assignee's initials (the name on
  hover and to a screen reader) before the hours. A zero total stays a dash.

## 6. Acceptance Criteria

1. A manager of a team sees exactly its direct members, sorted most-loaded first.
2. A person with 3 open issues estimated 8 h total and 2 h logged shows
   remaining 6 h → 0.15 weeks → `LIGHT`.
3. An issue moved to `DONE` leaves the person's load immediately.
4. An issue with no estimate raises `openIssues` and `unestimated` but not
   remaining effort.
5. Logged time exceeding the estimate contributes 0, never a negative.
6. A manager requesting a team they don't manage receives 404.
7. An org admin sees every team in the organization in the picker.
8. A user in another organization requesting the same `teamId` receives 404.
9. A person assigned work in three projects shows the combined total.
10. The drill-in lists only that person's open issues, most-remaining first.
11. An issue estimated 20 h due three weeks out appears spread across the
    intervening week columns, not lumped into the third (BR-13 rule 2).
12. An issue with no due date, in a sprint ending next week, lands in next
    week's column and is marked `S` (BR-13 rule 3, BR-15).
13. An issue with both a due date and a sprint is placed by its **due date**,
    and is not marked `S`.
14. An issue whose due date has passed appears in `Overdue`; so does an issue
    still open in a sprint that ended.
15. An issue with neither a due date nor a sprint appears in `Unscheduled`.
16. Every grid row's columns sum exactly to that person's `remainingMinutes`
    in the list view, including when work spreads past the horizon (BR-14).
17. A team with nothing overdue sees no `Overdue` column.
18. The grid lists people in the same order as the list view.
19. Every project's `remainingMinutes` summed equals `totals.remainingMinutes`,
    and every project's `segments` summed equals that project's own remaining
    (BR-16) — the regrouping neither invents nor loses effort.
20. A project whose only open issues are unestimated still appears, with
    `remainingMinutes: 0` and its `openIssues` count intact — the same
    "counted, never guessed" rule as BR-4, so a project does not vanish
    because nobody has estimated it.
21. Selecting a person in the Overloaded or Has-room list expands that
    person's row in All people.
22. "View unestimated" opens only the selected team's open unestimated
    issues; for an org admin the list's total equals the banner's count
    (ADR-0073 §1).
23. All people shows each band as a heading with its count, and a person's
    drill-in ends with their remaining per project.
24. A team whose members are all idle lists every one of them under Has room;
    an idle person is listed before a light one (BR-21).
25. An open issue in an archived project counts nowhere: not in a row, the
    totals, the grid, Project balance, the drill-in, or Home (BR-2).
26. A deactivated member does not count toward the picker's member count, and
    cannot make a team the default (BR-12).
27. On a Saturday at a 5-day company, 8 h due today sits in this week's column
    and is flagged over capacity, reading "no days left" (BR-13a).
28. A person's `loggedMinutes` excludes time logged on their unestimated
    issues; `points` sums story points on their open issues (BR-20).
29. With Active sprints on, an open issue in no sprint or in a planned sprint
    counts nowhere; one in an active sprint counts (BR-18).
30. Unassigned open work in the team's projects is counted on the Unassigned
    line, and its link opens exactly those issues (BR-19).
31. A project lead with no team sees their project's people and that
    project's work only; a `projectId` they do not lead is a 404, as is a
    drill-in for someone outside it (BR-17).
32. 80.5 h on a 40 h week is Overloaded though it shows "2.0 wk" (BR-6).
33. For any person and column, the cell list's shares sum to the grid cell's
    minutes, and every listed issue has a non-zero share; an issue spread
    over two weeks by its due date (or its sprint's dates) appears in both,
    with the two shares the grid placed (BR-22).
34. A plain member asking for someone else's cell gets 404; a manager gets
    their team's members' cells; a `teamId` outside the caller's scope, or a
    person not on that team, is 404 (BR-22).
35. A manager opening a report's cell writes one `MANAGEMENT_VIEW`
    (`WORKLOAD`) per day, shared with the drill-in; their own cell, or a
    lead's project cell, writes none (BR-22).
36. A zero cell is not a button; a non-zero cell opens on Enter, closes on
    Escape, and returns focus to itself (BR-22).
37. For several people and every column, a person's Total list sums to their
    `totalMinutes`, and a column's Total-row list sums to that column's
    Total-row figure; the grand total's list sums to the grand total (BR-23).
38. A Total-row list for a team outside the caller's scope, a project they
    don't lead, or another organization's team is 404; with neither or both
    of `teamId` / `projectId` it is 422. Opening it writes no
    `MANAGEMENT_VIEW`; a manager's read of a report's Total writes the
    drill-in's one row (BR-23).
39. A cell or total with more than 50 issues pages: following `nextCursor`
    to the end returns every issue exactly once, in order, and every page
    carries the same `minutes` and `issueCount` (BR-22).
40. "Show more" appends the next page under the first and disappears on the
    last (BR-22).

## 7. Validation

`teamId`, `projectId` and `userId` are validated by Zod at the route boundary
as **opaque bounded strings** (1–64 chars); `sprint` accepts only `active`;
`teamId` with `projectId` is a 422. The cell list's `week` is required and is
either an ISO date (`YYYY-MM-DD`) or `overdue` / `later` / `unscheduled` /
`total`; `cursor` is an opaque string of at most 200 characters, and one the
service cannot read is a 422. The Total-row list takes the same keys and
needs exactly one of `teamId` / `projectId` (422);
whether that date is one of the grid's week columns is the service's check
(422, BR-22), since only it knows the org's today. The pages read the same keys leniently (a
malformed value is dropped rather than failing the page). Ids are deliberately *not* `.cuid()`, which would
reject seeded and migrated ids that EAGLES did not mint itself. Id format is
not a security control here: scope and tenant are re-checked in the service on
every request, and an unknown id 404s.

Org working-week settings are validated in `admin.schemas.ts`:
`workingHoursPerDay` 1–24 and `workingDaysPerWeek` an integer 1–7, so a typo
cannot make every capacity figure meaningless.

## 8. Future Scope

- Per-person capacity (part-time, leave calendar) — refines BR-5's org-wide
  week without touching the aggregation. Backlog WL-1.
- `Issue.startDate`, which activates rule 1 of the scheduling chain and lets
  effort spread across an explicit range. Backlog **WL-4**, owned by the
  Gantt/Timeline module.
- A configurable date source, as Jira's plan settings offer — the chain is
  already an ordered list, so this is configuration rather than a rewrite.
- Due date as a *deadline constraint*: warn when sprint-derived scheduling
  pushes work past its due date (Jira does this).
- Optional roll-up of descendant teams behind an explicit toggle.
- Forecasting ("when will this team be clear?") once velocity lands.
- Drag-to-reassign directly from the workload row.
- SQL-side aggregation if team sizes outgrow application-side grouping.
