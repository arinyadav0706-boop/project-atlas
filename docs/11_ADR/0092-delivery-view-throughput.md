# ADR-0092: The Delivery page — throughput, cycle time on the resolution date, and a cross-team status rollup for everyone

**Status:** Accepted (2026-12-27). §6 (dashboard widgets) was Proposed until
Arin approved its schema change the same day; it is built and recorded in
ADR-0097.
**Date:** 2026-12-27
**Deciders:** Founders (Arin, 2026-12-27: the delivery view is for everyone,
over all active projects; cycle time to the issue's last Done, counting only
issues Done now)
**Implements:** the CEO's success test "an exec sees delivery trends
(throughput, cycle time) across teams on one dashboard"
(`00_Product/05_V2_Management_Visibility_Layer.md` §7); backlog RP-5.
**Amends:** 11_reports (v4.0: BR-3, BR-10), 12_Metrics (§5, new §13, §14, the
planned table), 25_dashboards (§9, proposed), 05_UI/02 (screen inventory),
ADR-0040 §1 (an exception, §3 below), ADR-0044 §2 (proposed exception, §6).
**Depends on:** ADR-0088 (`Issue.resolvedAt`), ADR-0095 ("today" in the
organization's time zone, in progress).

## Context

After the V1 demo the CEO called EAGLES "basic". Of the four questions behind
that, "are we on track, and how fast is the team moving?" had no answer:

- **Throughput** had no code; 12_Metrics listed it as planned.
- **Cycle time** was one number per project, and wrong in two ways the
  interaction audit found: it measured `first IN_PROGRESS → first DONE`, so an
  issue started 60 days ago, finished 50 days ago, reopened and finished again
  5 days ago read as 10 days; and its sample was "any audit move into Done in
  the window", so an issue finished and reopened since still counted as done.
- **Dashboards** show live counts, no trends, and are membership-scoped.

ADR-0088 just gave every issue a resolution date kept by every status writer,
with an index `issues(projectId, resolvedAt)`. That makes "finished in this
week" a column range instead of a history scan.

How others do it. Jira's resolution-date gadgets (created vs. resolved) count
an issue by `resolutiondate`, which a reopen clears, so a re-resolved issue
lands in its latest period; its Control Chart reads cycle time from status
history and draws a rolling median rather than a mean. Linear, ClickUp and
Asana count completed work by a completed-at date on the task. Flow tools
(ActionableAgile, Kanban metrics generally) report cycle time as percentiles,
the 85th being the usual "most work finishes within" figure, because a mean is
dragged by a few long-lived issues.

## Decision

### 1. "Finished" is the resolution date, everywhere in delivery

Throughput counts issues **Done now** whose **Resolved at** falls in the week.
Cycle time samples the same population and **ends** at Resolved at, which is
by construction the last move into Done (entering a Done category; kept on
Done → Done; cleared on leaving). Consequences, all intended:

- a re-finished issue counts once, in the week of its latest finish;
- an issue reopened since is in no week and no sample;
- earlier weeks can change when work is reopened. History that moves is the
  price of "what is finished"; freezing it needs the snapshot table already
  planned (RP-3).

Cycle time's **start** is still read from the audit log: the first move into
an In Progress-category status, read through `statusCategoryOf`. First, not
latest, because rework after a reopen is part of how long the work took.

### 2. The arithmetic is shared and pure

`features/reports/lib/delivery.ts` holds weeks, the cycle-time statistics
(mean; median, the middle pair's mean for an even sample; **nearest-rank**
85th percentile, so the figure is a duration some issue really took),
weekly bucketing, the rollup and the link builder. The repository returns one
row per finished issue (`projectId`, the assignee's live team, `resolvedAt`,
`startedAt` by one indexed probe per issue into
`audit_logs(entityType, entityId, createdAt)`), and the open work as counts
grouped in Postgres per (project, team, status). The per-project Cycle time
card and the Delivery page call the same repository method and the same
functions (12_Metrics rule 2).

**Weeks** are Monday 00:00 to Sunday 24:00 **on the organization's clock**
(ADR-0095; UTC with no timesheet policy): `deliveryWeeks` counts back from
the org's today, and `weeksWindow`/`weekIndexOf` read each week's instants
with `zonedDayStart`/`zonedDayString` in the org's zone — the same zone the
issue filter's `completedFrom/To` is read in (`IssueFilter.timeZone`, set by
`orgClock`) — so a week's bar and the list it opens cover the same instants.
(As first written this said "UTC", pending ADR-0095; RP-25, resolved in the
ADR-0095 merge, 2026-12-27.)

The per-project window becomes the last `windowDays` **whole days** on the
organization's clock,
today included (it was "now minus 30 × 24 h"), for the same reason Home's
Completed changed in ADR-0088: a day filter can open it.

### 3. Everyone sees every active project (an exception to ADR-0040 §1)

Arin decided the delivery view is visible to every member, over all
**active** projects. That is the reach 03_projects BR-7 already gives each
project's own Reports tab; this page is the sum of those. It is not the
membership scope of the Issues workspace and dashboards (ADR-0040 §1,
ADR-0044 §2), because "how is the organization delivering" can't be answered
from one person's slice. Tenant scope (F-1) always applies; archived projects
never count. RBAC lives in `DeliveryService`, which reads the scope from the
actor's organization, never from the request.

### 4. Every number opens its list, and says when the list is narrower

> **Superseded 2026-12-27 by ADR-0098 (RP-21):** cross-project links carry
> `scope=all`, so the Issues workspace reads every active project and the list
> holds the number for everyone. `listScope` and the note are gone.

Each figure links to the issue list under the same filter (`status`,
`openOnly`, `completedFrom/To`, with `teamId` or `unassigned`). Inside one
project (the project filter or a project row) the link is the project's
Issues page, which everyone can read, so it is exact for everyone. Across
projects the link is the Issues workspace, which lists the caller's **member**
projects (ADR-0040) — exact for org admins and for anyone in every project,
narrower for others. Rather than widen ADR-0040 here, the response carries
`listScope { counted, listed }` and the page states the gap above the numbers
when there is one. Whether the workspace should read with BR-7's reach is a
product decision of its own (RP-21).

"No team" (assigned to someone in no team) has no issue filter, so its row
has no links (RP-22). *(Amended 2026-12-28: it has one now, `noTeam=true`;
see the amendment below.)*

### 5. Teams: the assignee's team, direct members, nested for reading

A team row counts issues assigned to its **direct** members, which is what
the issue filter's `teamId` means, so the link holds what the row counts.
Rows are ordered as the team tree (`teams/lib/team-tree.ts → treeRows`), a
sub-team indented under its parent. A parent's subtree total, and a team
filter that includes sub-teams, need an issue-filter extension (RP-23). Every
live team gets a row, idle ones included: an idle team is an answer.

### 6. Dashboard widgets (DSH-2) — Accepted, built in ADR-0097

*Update 2026-12-27: Arin approved the enum change; ADR-0097 records how the
three types were built (options sent as `options`, stored in `filter`, data
from `DeliveryService`). The text below is the original proposal.*

The plan was three widget types — throughput trend, cycle-time trend, status
rollup by team or project — following §3's scope rather than the dashboard's
membership scope (an exception to ADR-0044 §2 and 25_dashboards BR-3).
`DashboardWidget.type` is the Postgres enum `DashboardWidgetType`
(`STAT | BREAKDOWN | LIST`), so a new type is a migration:

```prisma
enum DashboardWidgetType {
  STAT
  BREAKDOWN
  LIST
  THROUGHPUT      // weekly bars, as the Delivery page
  CYCLE_TIME      // median + 85th percentile per week
  DELIVERY_ROLLUP // open by status + done, by project or team
}
```

with the widget's options (project, team, range, project-or-team grouping)
kept in the existing `filter` JSON under a separate, validated shape, so no
column is added. The task brief said no schema change was expected and to
stop if one was needed, so this part is **not built**: the enum change is
proposed here and in 25_dashboards §9, and DSH-2 stays open until it is
approved. Once it is, the widget data calls `DeliveryService` with the
widget's options, so a widget and the Delivery page can never disagree.

## Alternatives Considered

| Option | Rejected because |
|---|---|
| Throughput as audit moves into Done | Counts a re-finished issue in two weeks and a Done → Done drag as finishing; no filter can open the list (ADR-0088's reasons for Completed). |
| Cycle time end = the last audit row into Done | Equal to Resolved at wherever history is complete, and missing where a status category change made the issue Done; two definitions of "finished" on one page. |
| Cycle time start = the latest move into In Progress | Hides rework: the reopened issue above would read 44 days, not 55, and an issue bounced back from review would restart its clock. |
| Percentiles in SQL (`percentile_disc`) | Faster at very large volumes, but the arithmetic would live in two places (SQL for the page, TS for tests). The window is bounded to 26 weeks; one row per finished issue is a few thousand rows at the 500-person target. The SQL path is the documented seam (RP-24). |
| Linear-interpolated p85 | Returns durations no issue took, and depends on interpolation conventions; nearest rank is the forecasting convention and easy to state. |
| Membership scope, like dashboards | Contradicts Arin's decision and BR-7; an exec who isn't on every project would see a partial organization and not know it. |
| Widen the Issues workspace to BR-7 reach in this change | A security-scope change to every cross-project list, saved view and dashboard, decided in ADR-0040; out of scope. Flagged instead (RP-21). |
| A Delivery tab inside Dashboards | Dashboards are personal artefacts with their own scope rule; a fixed org-wide page for everyone is a different object. It sits beside Dashboards in the sidebar instead. |

## Consequences

- Positive: the CEO's question has one page, for everyone, with trends and
  every number linked. Cycle time is right for reopened work, and its ⋯ finally
  opens exactly its population (RP-5 done). Throughput needs no estimates.
- Negative / trade-offs accepted:
  - Cycle time's numbers change (Arin approved): reopened-and-redone issues
    measure longer; reopened-and-open ones drop out; the window is whole days.
  - Past weeks' throughput moves when work is reopened (§1).
  - Non-members' cross-project lists can be narrower than the number; the page
    says so (§4, RP-21).
  - Lead time's planned definition now ends at Resolved at too (12_Metrics,
    planned table), so the two read the same "finished".
- Follow-up actions required: DSH-2 (§6, needs the enum migration approved);
  RP-21 (Issues workspace reach for non-members); RP-22 ("No team" filter);
  RP-23 (team subtree filter and totals); RP-24 (percentiles in SQL if rows
  grow; the 2,000-project picker cap); RP-25 (ADR-0095 time zone follow-through).

## Amendment 2026-12-28 (bug hunt)

- **Session time zone.** `finishedIssues` compared `resolvedAt` (a `timestamp`
  column, UTC wall clock) with raw `Date` parameters, which Prisma sends as
  `timestamptz`; Postgres then reads the column in the session's zone, so on
  a server whose default zone isn't UTC every window shifted by the offset
  (proven at +05:30 on Asia/Kolkata). The bounds are now
  `(${d}::timestamptz AT TIME ZONE 'UTC')`, still a range on
  `issues(projectId, resolvedAt)`; `delivery.integration.test.ts` checks the
  same window in Asia/Kolkata, UTC and America/New_York. Other raw SQL of the
  same shape: RP-26.
- **Teams are active members.** A team row and the team filter count the
  issues of the team's direct members **with active accounts**, as the issue
  list's `teamId` and Workload read it (ADR-0096 §3); a deactivated
  assignee's issue counts under No team. Before, Delivery counted it under
  the team while Workload did not, and the list followed Delivery.
- **The Throughput footer names the org's zone** ("Mon–Sun, Asia/Kolkata"),
  not a fixed "UTC", since §2's weeks are cut on the org's clock.
- **The lists add up.** A rollup or tile number opens `?status=` or
  `?openOnly=true`; the project Issues page's header, group totals and pager
  now honour both (04_issues BR-10), so the list's header equals the number.

## Amendment 2026-12-28 (No team opens its list, RP-22)

- **`noTeam=true`** is a new issue-filter term (04_issues BR-22,
  22_saved_views BR-14e, openapi `noTeam`): assigned, and the assignee is
  **not** an active, undeleted account with a membership in a live team. That
  is the exact complement, among assigned issues, of §4's team join (`users`
  joined only when active, `teams` only when not deleted), so a person in no
  team, a deleted team's member and a deactivated person's issues are all in
  it — as they are all in the No team row. A named `teamId` wins over it.
- `deliveryIssuesHref` now always returns a link: the No team row's cells open
  `/issues?…&noTeam=true&scope=all`, or `/projects/{id}/issues?…&noTeam=true`
  inside one project. The rollup footer says what No team means instead of
  "has no list to open yet". The dashboard Delivery widget uses the same
  function, so its No team cells link too.
- Proven in `delivery.integration.test.ts`: the No team open and done numbers
  equal the opened lists' totals, with a deactivated assignee and with a
  deleted team, across projects and inside one.
