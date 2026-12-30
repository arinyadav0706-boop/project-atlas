# ADR-0098: Report links open the Issues workspace over every active project (`scope=all`)

**Status:** Accepted
**Date:** 2026-12-27
**Deciders:** Arin (product decision, 2026-12-27), Claude (design)
**Amends:** ADR-0040 §1 (the workspace's scope), ADR-0092 §4 (Delivery's
list-scope note), 22_saved_views BR-1/BR-2. Closes RP-21.

## Context

The Delivery page (ADR-0092) counts every **active** project in the
organization for every member: the reach 03_projects BR-7 already gives each
project's own pages. Its numbers link to the issue list under the same filter.
Inside one project that is the project's Issues page, which everyone can read,
so it is exact. Across projects it is the Issues workspace (`/issues`), which
reads the caller's **member** projects (ADR-0040 §1; org admins: all active).
For a member of 3 of 40 projects, "Finished 212" opened a list of 18. The page
said so in a note (`listScope { counted, listed }`, RP-21).

Arin decided on 2026-12-27: **when the Issues workspace is opened from Delivery
or any cross-project report, it covers every active project, so numbers and
lists always agree. Membership still governs edits.**

Two designs were weighed:

- **(a)** the workspace always reads with BR-7's reach;
- **(b)** an explicit scope, set by the links that need it.

What each does, at the target shape (1,000 people, thousands of projects,
hundreds of thousands of issues; `05_Performance_and_Scalability.md`):

| Concern | (a) always BR-7 | (b) `scope=all` on report links |
|---|---|---|
| Daily `/issues` | "All issues" jumps from my 3 projects to 40; the 10,000 cap is hit sooner; "My projects" is gone | Unchanged |
| Saved views | Every existing view, private and shared, silently changes what it shows and counts | Unchanged; a view saved from a report keeps `scope=all` in its filter (no migration) |
| View panel counts | All change | Each counted over the scope its filter asks for |
| Dashboards (`IssueFilter` widgets, ADR-0044 §2 membership) | Disagree with `/issues` unless widened too, a second decision nobody asked for | Unchanged; they never carry the scope (FILT-21) |
| Query cost | Every member's every list becomes the org-admin path: an `IN` over every active project | Only report drill-throughs take that path, as admins already do |
| ADR-0096 | Reverses its "widening everyone's default list was not asked for" | Consistent with it |
| Seeing the scope | Invisible | A chip, "All active projects", that the reader can clear |

(a) is not strictly better: it costs every daily user their default and every
saved view its meaning to fix a list that only report links open. **(b) it is.**

## Decision

### 1. `scope=all` is a filter term, set by report links

`IssueFilter.scope?: "all"` (query `scope=all`; any other value is no
constraint). With it, the workspace's projects are **every ACTIVE project in
the caller's organization** (`SavedViewRepository.allProjectIds`, the same set
`DeliveryRepository.activeProjects` counts), resolved in `SavedViewService`
from the actor's organization, never from the request. Archived and deleted
projects never come in. Without it, BR-2 stands: the caller's member projects
(all active for an org admin), plus a manager's reach (BR-2a).

It is a filter term, not a page option, because a list opened from a report is
a question someone may save and share: a view stores it in its `filter` JSON
with no migration, and a shared view with it shows each person every active
project, which BR-7 already lets them read. It is still a lens, never a grant
(ADR-0040 §1): `projectIds` narrows it, BR-2a's manager reach is a subset of
it, and the `MANAGEMENT_VIEW` audit still records a manager naming a report.

The view panel's counts (BR-16), the list's total (BR-9a) and the filter-chip
names (BR-14c) all read the same scope as the rows, through one function
(`readableProjectIds`), so a count can't describe a different set.

Project-scoped surfaces (Board, Backlog, the project Issues page) ignore the
term, as they ignore `projectIds`. Dashboard widgets keep ADR-0044 §2's
membership scope and ignore it too (FILT-21).

### 2. The scope is visible and can be cleared

The workspace shows a chip, **"All active projects"**, first among the chips.
Its × removes the term: back to "my projects". The rest of the page is
unchanged: the same panel, filters, count line and table.

### 3. Delivery's cross-project links carry it; the note is gone

`deliveryIssuesHref` adds `scope=all` to every link that opens `/issues`
(tiles, trend points, the weeks table, team and Unassigned rollup cells).
Project links still open the project's Issues page. `DeliveryDto.listScope`
and the page's "can list fewer" note are removed: the list now holds the
number for everyone. No other cross-project surface counts with BR-7's reach
today: Home, Workload, My team, dashboards and search count over the caller's
own scope (or a manager's reach, ADR-0096), and their links already agree. A
future cross-project report adds `scope=all` to its links.

### 4. Reading is not writing

Membership still governs every edit. Each row the caller is not a LEAD or
MEMBER of (a non-member, or a VIEWER) carries `readOnly: true`; the table shows
its checkbox disabled ("View only: you're not a member of …"), so bulk edit
can't select it, and select-all and shift-ranges skip it. The server is the
boundary, unchanged: `IssueService.update` and `transition` refuse a non-member
with 403, and bulk edit fails such a row with no change. The cross-project
table has no inline edit (FILT-15); when it gets one it must honour `readOnly`.
(2026-12-30: it has one now, and does: 22_saved_views BR-2d.)

### 5. Performance

`scope=all` is the org-admin path that already exists: `projectId IN (every
active project)` against `issues(projectId, …)`, a count capped at 10,000
(BR-9a), keyset pages. Only report drill-throughs take it; the daily list keeps
its member-project `IN`. At thousands of projects per organization that `IN`
list should become a join on `projects(organizationId, status)`, as Delivery's
own queries do (FILT-22).

## Alternatives Considered

| Option | Rejected because |
|---|---|
| (a) The workspace always reads every active project | Changes every member's default list, every saved view and every panel count to fix links only reports open; makes dashboards disagree with `/issues`; puts every daily list on the admin-sized query; reverses ADR-0096's choice. Not asked for. |
| A page-level `scope` param, outside the filter | A view saved from a report would forget it, or need a new column; the count and chip code would need a second input next to the filter. |
| Keep the note (`listScope`) | Arin decided numbers and lists must agree. |
| Link to a new read-only "report list" page | A second list UI for the same rows; the workspace already has the filters, paging and saving. |

## Consequences

- Positive: every Delivery number opens a list of exactly that many issues, for
  everyone; the daily list, saved views and dashboards are unchanged; the scope
  is visible and reversible; edits stay membership-bound, server-side.
- Negative / trade-offs accepted: a non-member sees rows they can only read
  (marked, not hidden). The Assignee picker still offers BR-18's people, so a
  person only in other projects shows as "One person" (FILT-20). The Project
  pill's "All (N)" counts archived projects too (FILT-24).
- Follow-up: FILT-20 to FILT-22, FILT-24. New dashboard widgets that count
  Delivery's way (ADR-0092 §6, DSH-2) should link with `scope=all`.

## Amendment 2026-12-28 (bug hunt)

The project-row links (`/projects/{id}/issues?status=…` or `?openOnly=true`)
opened a page whose header and group totals ignored `status`/`openOnly`, so
"To do 1" opened "Issues 3" with empty In progress and Done groups. The
project Issues page now totals under the whole filter (04_issues BR-10); the
cross-project links were already right. `e2e/delivery.spec.ts` follows a
rollup number and checks the opened header.

## Amendment 2026-12-28 (pickers read what the list reads: FILT-20, FILT-24)

- **Assignee picker under `scope=all` (FILT-20).** The list reads every active
  project, so the picker offers every active member: it pages and searches
  the people directory (`GET /people`, ADR-0101 §1) while the filter carries
  `scope=all`, and BR-18's list otherwise. No new endpoint. A person picked
  from it stays named on the chip, the save dialog's summary and the group
  heading. Chip names for `assigneeId`, `reporterId` and `mentionedUserId`
  come from the server for any active member of the organization
  (`FilterNamesDto.people`; 22_saved_views BR-14c), so a report link's person
  outside BR-18 no longer reads "One person".
- **The Project pill is active projects (FILT-24).** `/issues` loads
  `ProjectService.listActive` (the non-deleted list less ARCHIVED), so "All
  (N)" and the menu are the projects a list can read. The other callers of
  `ProjectService.list` (the projects API, Dashboards, Timesheets) are
  unchanged. A saved view naming an archived project shows "One project",
  and its rows were already none.

## Amendment 2026-12-28 — dashboard cards count with `scope=all` (FILT-21)

A dashboard issue card whose filter carries `scope=all` — set inline through
the API, or inherited from a view saved from a report — used to count only the
viewer's projects while its links (`issueFilterToQuery` keeps `scope`) opened
every active project. `DashboardService.data` now reads the same set as
`readableProjectIds` for such a card, narrowed by `projectIds`, and its footer
says "all N active projects". The card editor still offers no scope control:
the term arrives with a saved view or the API. Delivery cards already counted
and linked this way (ADR-0097).

## Amendment 2026-12-29 — every active project is a join, not an id list (FILT-22)

§5 left `scope=all` and the org-admin list passing every active project id
to `issueFilterWhere` as an `IN` list. `IssueQueryScope` now has a second
form, `{ activeProjectsOf: organizationId }`, which the where builder spells
as a relation filter on `projects(organizationId, status = ACTIVE, deletedAt
IS NULL)` — the set `DeliveryRepository` joins on. `SavedViewService`'s
scoper returns it for both paths, with the project count from one `count`
(`projectsInScope`); `projectIds` still narrows, resolved as "these ids that
are active in the org". A manager's reach can't add to this set (every
project it names is active in the org), so only the audit subject is read
for it. Results are unchanged (integration-tested: archived projects and
other organizations stay out); dashboards and the chip names read the same
form. Measured on 500k issues and 200 projects, the flat list was 54–67 ms
before and after: the id list cost nothing measurable at that size; the join
keeps the query from growing with the organization.
