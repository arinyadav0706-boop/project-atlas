# ADR-0096: One people-visibility rule, audited management reads, and a My team link that counts what Workload counts

**Status:** Accepted
**Date:** 2026-12-27
**Deciders:** Founding CTO
**Relates to:** ADR-0032 (manager visibility; this ADR carries out what it
promised), ADR-0024 (permission engine), ADR-0083 §2 (time scope), ADR-0040 §1
(saved-view scope), ADR-0073 §1 (team filter). Amends `20_teams` BR-5,
`21_workload` BR-8/BR-11, `02_home` BR-22, `22_saved_views` BR-2/BR-14a/BR-18,
`36_time_reports` BR-11, `38_timesheet_approvals` BR-1, `13_admin` BR-2.

## Context

V2 §1 and §5 and ADR-0032 say the management-visibility predicate — who may
see a person's work — lives in **one place**, the permission engine, and that
management reads are **audited**. An audit on 2026-12-26 found neither:

1. **No predicate.** `permission.ts` had no `canViewUserWork`. The nested-team
   walk lived in `TeamService` (`getManagedTeamIds`, `getManagedUserIds`,
   `timeScopeTeams`, `memberIdsOfTeamTree`), and each surface wired its own
   "who sees the whole org": Workload asked `MANAGE_TEAMS`, Timesheets asked
   `VIEW_TIME_REPORTS` (`time-scope.ts`), Home asked `MANAGE_TEAMS` beside its
   own `getManagedUserIds` calls.
2. **Not audited.** No management read wrote anything.
3. **The My team link undercounted.** My team links a report's name to
   `/issues?assigneeId=<report>&openOnly=true`, but the issue list's scope was
   the viewer's project memberships only. A manager who is not on project Z
   saw 0 of the report's issues there while Workload counted 2. Workload's
   "View unestimated" link (`?teamId=`) had the same gap.

## Decision

### §1 One rule, in the authorization feature

`src/features/authorization/services/people-visibility.service.ts`
(`PeopleVisibility`) is the only place the rule is computed:

- **Self:** everyone sees their own work.
- **Management chain:** a manager sees the members of every team they manage
  and of every team below those (`parentTeamId`, walked in memory —
  `authorization/lib/team-tree.ts`, ADR-0032's computation unchanged). Never
  themselves as a "report".
- **Org-wide:** a holder of the **surface's** org-wide capability sees everyone
  in the organization.
- **Never across organizations (F-1):** `canViewUserWork` org-checks the target
  first, so a cross-tenant id reads as missing, admin or not.
- **Read-only.** Nothing here grants an edit.

API: `scope(actor, orgWide)` → `{ orgWide, teamIds, reports }`;
`canViewUserWork(actor, userId, orgWide)`; `reports(actor)` (the chain alone);
`teamsInScope(actor, orgWide)` and `memberIdsOfTeamTree(actor, teamId)` for
the timesheet team pickers. Its reads are its own repository
(`people-visibility.repository.ts`), the way Workload's repository already
reads the team tables — going through `TeamService` would make `TeamService`
(My team) and the rule depend on each other. `TeamService` keeps team
administration, `managesAnyTeam` (the nav gate) and My team, which now asks
the rule for its reports.

### §2 Each surface keeps its own org-wide capability — passed, never inferred

`OrgWide.WORK = MANAGE_TEAMS` and `OrgWide.TIME = VIEW_TIME_REPORTS`, or `null`
for a surface only managers get. This preserves today's access exactly: nobody
gains or loses anything by this change except where §3 says so.

**The access matrix** (who sees *another* person's work; everyone sees their own):

| Surface | Manager chain | Org-wide | Approver | Audited (§4) |
|---|---|---|---|---|
| Workload — team list, grid, project balance | teams they manage + descendants | `MANAGE_TEAMS` (org admins) → every team | — | no (roll-up) |
| Workload — person drill-in, and a grid cell's issues or a person's Total (21 BR-22, BR-23) | yes | `MANAGE_TEAMS` | — | **yes** `WORKLOAD` |
| Workload — a Total-row figure's issues, across the grid's people (21 BR-23, 2026-12-31) | teams they manage + descendants | `MANAGE_TEAMS` → every team | — | no (roll-up, like the issue list filtered to a team) |
| Workload — a lead's project view and its drill-in (21 BR-17)‡ | — | — | — | no (project-granted) |
| Home — Completed by assignee | reports' bars (+ own) | `MANAGE_TEAMS` → every bar | — | no (roll-up) |
| Home — Team timesheets | reports | none — managers only (02_home BR-24) | — | no (roll-up) |
| Home — Team load (added by ADR-0100) | Workload's default team in scope | `MANAGE_TEAMS` → every team | — | no (roll-up); its names open the audited drill-in |
| My team | reports | none — managers only | — | no (a list of names) |
| Issue list filtered to a person (22 BR-2a) | report's projects added | `MANAGE_TEAMS`† | — | **yes** `ISSUES` |
| Issue list filtered to a team (22 BR-14a) | managed team's projects added | `MANAGE_TEAMS`† | — | no (roll-up) |
| A person's timesheet week (view, history) | whole week, read-only | `VIEW_TIME_REPORTS` (admins + members granted it) | their slots' lines (38 BR-31) | **yes** `TIMESHEET`, when granted by the rule, not by a slot |
| Team timesheets page | reports; picker = managed teams + descendants | `VIEW_TIME_REPORTS` → everyone, "No team" | — | no (roll-up) |
| Time reports — team | managed teams (self excluded) | `VIEW_TIME_REPORTS` → any team | — | no (roll-up) |
| Time reports — person | yes | `VIEW_TIME_REPORTS` | — | **yes** `TIME_REPORT` |
| Time reports — everyone | no | `VIEW_TIME_REPORTS` | — | no (roll-up) |

‡ Not this rule: a **project scope** beside it (ADR-0034 amendment
2026-12-27). An explicit `LEAD` of an active project sees that project's
active members, plus anyone still assigned open work there, counting that
project's work only. Granted by the project, whose issues every employee may
already read (03_projects BR-7), so its drill-in is not a management read and
writes no `MANAGEMENT_VIEW`. It never widens anyone's view of work in other
projects.

† An org admin's issue-list scope is already every active project (ADR-0024
`elevate`, 22 BR-2), so the reach adds nothing for them and their filtered
list is not a management read. `MANAGE_TEAMS` is not grantable today, so in
practice the reach is the management chain.

Deciding a timesheet (`requireDecider`, org admin or approver) and the
approvals inbox are approval rules, not visibility, and stay in timesheets.

### §3 The issue list's manager reach (22_saved_views BR-2a)

BR-2 stays: the general cross-project list reads the viewer's project
memberships (all active projects for an org admin). That is intended: it is a
lens over "my projects", not a security boundary — 03_projects BR-7 already
lets every employee read every active project — and widening everyone's
unfiltered list to the whole organization would change what 500 people see by
default for no request of theirs.

One addition: when the filter names **a person the viewer may see by §1** (not
themselves), or **a team in the viewer's managed scope**, the scope also
includes every active project that person (or that team's direct members)
works in — a live project membership, or live work assigned to them there.
The assignee or team term still narrows the rows to that work, so nothing
else in those projects enters the list; `projectIds` still narrows. The view
panel's counts use the same reach, so a count matches the rows it opens. The
Assignee picker also offers the viewer's reports (BR-18), so the chip reads
"Assignee: Ananya Reddy" rather than "One person".

Result: `/issues?assigneeId=<report>&openOnly=true` from My team, and
`/issues?teamId=<team>…` from Workload, count what Workload counts. The list
reads active projects only, and so does Workload's load since 2026-12-27
(21_workload BR-2, 12_Metrics "Live issue"), so archived work is in neither.

### §4 Management reads are audited, once a day

A person-level open of someone else's work granted by §1 writes
`MANAGEMENT_VIEW` (`ManagementViewAudit.record`): `entityType "User"`,
`entityId` = the person, `afterData.surface` ∈ `WORKLOAD | TIMESHEET |
TIME_REPORT | ISSUES` (a timesheet adds `timesheetId`, `periodStart`).

- **Which reads:** the rows marked "yes" in §2. Roll-ups (team lists, grids,
  totals) are not audited: they are aggregates, and one row per team member
  per page load would bury the log. A timesheet week opened through an
  approval slot is not audited either: that is the approval itself, already on
  the trail.
- **Dedupe:** at most one row per viewer, person, surface and **UTC day** —
  checked against the log itself (`AuditLogService.existsSince`, served by the
  `(entityType, entityId, createdAt)` index), so it holds across server
  instances. UTC rather than the org's zone because the day only bounds the
  rate; each row keeps its own timestamp. Two simultaneous first opens can
  both write; a rare duplicate is cheaper than a lock on every read. Viewing a
  second week of the same person's timesheet that day writes nothing new.
- **Fail closed:** the write is awaited; a read the trail cannot record fails,
  the same posture as `TIME_EXPORTED`.
- **Readable:** Admin → Audit log lists it as "Someone's work viewed" and
  reads "viewed Priya Sharma's timesheet for the week of 21 Dec 2026"; the row
  links to the timesheet, the person's time report or their issues (the
  Workload drill-in opens inside a team the row doesn't name, so it links to
  the person).

No schema change: the rows use the existing `audit_logs` table and index.

## Alternatives Considered

| Option | Rejected because |
|---|---|
| Keep the walk in `TeamService`, add a thin predicate in `permission.ts` that takes a precomputed managed set (ADR-0032's sketch) | Every caller would still fetch the set its own way — the drift this ADR exists to end. |
| One org-wide capability for every surface | `VIEW_TIME_REPORTS` is granted to people (e.g. HR) who should see hours, not everyone's issue queue; merging would widen or narrow someone. |
| Widen the general issue list to every active project (BR-7) | Changes every employee's default list; not asked for. The manager case is fixed without it. |
| Give managers project VIEWER on their reports' projects | Rejected in ADR-0032: leaks whole projects, explodes membership rows. |
| Audit every management read, no dedupe | A manager paging a report's issues writes a row per page; the log becomes noise. |
| An in-process "already logged today" cache | Wrong across instances and restarts; the indexed lookup is cheap. |

## Consequences

- **Positive:** one rule and one walk; each surface states its org-wide
  capability in one word; the matrix above is the whole truth, and
  `people-visibility.service.test.ts` pins each of its axes (self, chain at
  depth, org-wide per capability, manager-only, other organization). My team's and Workload's
  links agree with Workload. Management reads are on the trail.
- **Negative / trade-offs accepted:** a person-filtered issue list costs one
  more indexed project query for managers. Roll-up reads are not audited
  (RBAC-10). Dashboards and dependency pickers still compute their own
  membership scope without the manager reach (RBAC-11). Dedupe granularity is
  per surface, not per week (RBAC-12).
- **Follow-up:** RBAC-10, RBAC-11, RBAC-12 in the backlog.

## Amendment 2026-12-28 (bug hunt)

- **§3, team links:** the issue filter's `teamId` matches only assignees with
  active accounts (`isActive`, not deleted), the people Workload counts; a
  deactivated member's open work was in `/issues?teamId=…` but not in the
  number that linked there. The manager reach for a team (BR-2a) reads the
  same active members. Delivery's team rows follow (ADR-0092 amendment).
- **§4, group pages:** `GET /issues/groups/page` (the next page of one group)
  now records `MANAGEMENT_VIEW` like the first page (`queryIssues`,
  `queryGroups`); a manager paging a report's priority group was unaudited.
- **§3, conflicting keys:** a group key the filter's own term excludes
  (`assigneeId=A` with key B or `none`, `unassigned` with a person,
  `priority=HIGH` with LOW) returns an empty page without reading anything.
  The group narrowing REPLACES that term, so it would otherwise read B's rows
  over a scope widened for A.

## Amendment 2026-12-28 — dashboard cards use the list's reach (DSH-24)

Founder decision 2026-12-28: "cards match the list".

- **§3, dashboards:** an issue card's scope is now the Issues list's for the
  same filter, from the same code (`SavedViewService.listScopes`, the scoper
  the list itself uses), so a manager's card filtered to a report or a managed
  team reads the projects that person or team works in, as the list it opens
  does. In a breakdown by assignee each named bar is counted over the scope of
  the list it opens (the card's filter plus that assignee), so a report's bar
  matches their list; at most 12 bars, one recount each, and only where the
  scope differs (25_dashboards BR-14). Nobody gains reach the list doesn't
  give: non-managers and admins are unchanged. The scoper reads the viewer's
  scope over people once per request and passes it to `canViewUserWork`
  (new optional `known` argument), which now checks the scope before the
  same-organization lookup — the same answer, one query fewer for a
  non-report. RBAC-11's dashboard half is closed by this; dependency pickers
  remain.
- **§4, dashboards:** a card whose filter names a report writes the list's
  `MANAGEMENT_VIEW` row through `ManagementViewAudit.record`, with surface
  `ISSUES` — not a new `DASHBOARD` value. The card is a view of the very list
  query its link opens, so one row per viewer, person and UTC day covers both,
  and Admin → Audit log already links an `ISSUES` row to the person's issues.
  It is written before the data is returned and fails the request if it
  can't be. A breakdown's bars write nothing: a breakdown is a roll-up (§4,
  like Home's Completed by assignee); the bar's link opens the list, which
  records the read then.

## Amendment 2026-12-29 — dependency panels and report bars (RBAC-11, DSH-26)

- **Dependency panels (RBAC-11, second half).** `DependencyService` no longer
  reads `SavedViewRepository` itself: its "may see" set is
  `SavedViewService.projectScope` — the scope an unfiltered Issues list reads
  (22_saved_views BR-2). A link panel isn't filtered to a person, so the
  manager reach of §3 never applies, and what the panel shows is unchanged:
  an integration test pins a manager whose report works in a project the
  manager isn't in, and that link stays restricted.
- **Report bars in one read (DSH-26).** A breakdown by assignee recounts
  every bar whose list scope differs from the card's in one grouped count:
  the `OR` has one branch per bar, each exactly that bar's list's where, and
  every branch names a different assignee, so grouping by assignee returns
  each bar its own count. Each person's reach is read once per dashboard
  (the scoper memoises it). Measured: a 12-card dashboard of assignee
  breakdowns for a manager with 15 reports went from 126 ms to 91 ms
  (12 counts and 12 reach reads per card → 1 count per card, 15 reach reads
  in all); the DSH-24 integration tests are unchanged and green.
