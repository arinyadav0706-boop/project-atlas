# 22 — Saved Views

- **Status:** v2.1 — report scope and grouping (2026-12-27); v2.0 Stitch 13 workspace (module 10, 2026-12-16)
- **ADR:** `docs/11_ADR/0040-saved-views-and-cross-project-queries.md`, `docs/11_ADR/0069-issues-workspace-view-panel.md`, `docs/11_ADR/0073-workload-stitch-18-19.md` (teamId), `docs/11_ADR/0098-report-links-read-every-active-project.md` (`scope=all`), `docs/11_ADR/0099-saved-view-grouping.md` (grouping)
- **Depends on:** 04_issues (IssueFilter, ADR-0008), 03_projects (membership),
  15_roles (org role)

## 1. Overview

A cross-project issue list, and the ability to save a filter to it by name and
share it.

Every list in EAGLES before this is scoped to one project, so "all my open bugs"
or "everything due this week" could not be asked. This module adds the route
that answers those, plus persistence so the question does not have to be rebuilt
each time.

Scope: **filter, sort, save, share, delete.** Not column configuration (UX-7),
not bulk actions (a separate V2 module), not charts (Dashboards).

## 2. Business Rules

| # | Rule |
|---|---|
| BR-1 | The result set is always the intersection of (a) the projects the viewer may see (BR-2, or every active project under `scope=all`, BR-2b) and (b) the view's `projectIds`, if it has any. A view is a lens over the viewer's own access, never a grant of access. |
| BR-2 | A viewer "may see" a project if they hold any project role on it, or they are an org `ADMIN`. Same rule the project pages already apply — resolved server-side, per request. |
| BR-2a | **A manager's person or team filter reaches their people's projects** (ADR-0096 §3). When the filter names a person the viewer may see by the people-visibility rule (their report, at any depth; not themselves), or a team in the viewer's managed scope, the projects in scope also include every **active** project that person — or that team's direct members — works in: a live project membership, or live work assigned to them there. The assignee or team term still narrows the rows to that work; `projectIds` still narrows; the general, unfiltered list stays BR-2. The view panel's counts use the same reach (BR-16), and so do dashboard cards, through the same code (`SavedViewService.listScopes`; 25_dashboards BR-3/BR-14, DSH-24, 2026-12-28). Opening a report's work this way is audited `MANAGEMENT_VIEW` (ADR-0096 §4), on a group's further pages too; a group page whose key the filter's own assignee or priority term excludes is empty, so a key can't swap the person after the scope was computed from them (amended 2026-12-28). Why only this case: 03_projects BR-7 already lets everyone read every active project, so BR-2 is a lens over "my projects", not a security boundary; widening everyone's default list was not asked for, while a manager's link to a report's work must count what Workload counts. An org admin's scope is already every active project, so nothing changes for them. |
| BR-2b | **A report's link reads every active project** (ADR-0098, RP-21). A filter with `scope=all` reads every **ACTIVE** project in the viewer's organization — the reach 03_projects BR-7 gives everyone, and the set Delivery counts — instead of BR-2's. Cross-project reports put it on their links (Delivery: every link that opens `/issues`), so a list holds exactly what its number counted, for a member of every project or of none. It shows as a chip, **"All active projects"**, whose × returns to BR-2. A saved view keeps it in its filter; the panel's counts (BR-16), the total (BR-9a) and chip names (BR-14c) read the same scope. Archived projects never come in. Without it, the daily list stays BR-2. The query reads this set — and an org admin's BR-2 set — through a join on `projects(organizationId, status, deletedAt)`, not a list of every project id (FILT-22, 2026-12-29); `projectIds` still narrows it. |
| BR-2c | **Reading is not writing** (ADR-0098 §4). A row in a project the viewer isn't a LEAD or MEMBER of (not a member, or a VIEWER) is `readOnly`: its checkbox is disabled ("View only: you're not a member of …"), and select-all and shift-ranges skip it. The server still refuses the write: 403 on an edit or move, a failed row in a bulk edit. |
| BR-2d | **Rows edit in place** (04_issues BR-21, FILT-15, 2026-12-30). Status, priority, assignee and due date are the project Issues page's cells: the same menus, the same writes (transition, issue PATCH, schedule), optimistic with a rollback and a toast, the same keyboard. A row edits only if it isn't `readOnly` (BR-2c), so a VIEWER's or non-member's row draws values; the server refuses the write either way. Each row's menus are its own project's: the status menu offers that project's workflow moves from the row's status, the assignee menu that project's members. They are read (`GET /projects/{id}/statuses`, `GET /projects/{id}/members`) the first time a cell of that project is hovered, focused or opened, once per project per visit. An edited row stays where it is, in its group and position, until the list is next read. No API change. |
| BR-3 | `projectIds` naming a project the viewer cannot see is **silently dropped**, not an error. A shared view must open for everyone it was shared with, showing each person their own slice. |
| BR-4 | Visibility is `PRIVATE` (owner only) or `SHARED` (all active org members, read-only). No other level exists in V1. |
| BR-5 | Only the owner or an org `ADMIN` may rename, edit, or delete a view. Sharing does not confer write. |
| BR-6 | A view stores a filter, a sort and a grouping (BR-21). Sorts: created, updated, due date, priority, key — each asc/desc (key desc added in v2.0, ADR-0069 §6). Default: updated desc. Keys compare as text (SV-3). **Recently resolved** (`RESOLVED_DESC`, 04_issues BR-17a) is a project Issues page sort only: a view stores its sort in the `SavedViewSort` enum, which has no such value, so the cross-project list, a saved view and a dashboard LIST widget don't offer it yet (FILT-35, a migration — ask first). |
| BR-7 | The stored filter is validated with the same schema as the query string, on write and on read. Unknown keys are stripped. |
| BR-8 | A stored filter that fails validation resolves to the empty filter, and the view renders with a visible warning. It must never 500 — a rotted view still has to open so its owner can fix it. |
| BR-9 | Results are keyset-paginated with the same page cap as every other list (`DEFAULT_PAGE_SIZE` 50, `MAX_PAGE_SIZE` 100). A cross-project query is not exempt. |
| BR-9a | Every result carries `totalCount` — how many issues match, in the caller's resolved scope — counted with the SAME filter builder as the rows, so the two can never describe different sets. The count is bounded at `COUNT_CAP` = 10,000; past that `totalCountCapped` is true, `totalCount` is the cap, and the UI must render "10,000+" and must not derive a page count from it. Retrieval stays keyset — the count is a denominator, never an `OFFSET` (ADR-0040 §6). The bounded count runs without an order, over the same where translated to SQL (ADR-0104, PERF-36). `projectsMatched` (the "· 5 projects") is counted only while the issues are not capped; past the cap it is `null` and the UI says "up to `projectsInScope` projects" (PERF-28, 12_Metrics §16). |
| BR-10 | View names are unique per owner, trimmed, 1–80 characters. A duplicate name is a 409, not a silent second view. |
| BR-11 | Deleting a view is a soft delete, like everything else (`deletedAt`). |
| BR-12 | An issue appears at most once regardless of how many filter terms match it. |
| BR-13 | **Due dates are filtered by a relative word or by exact days.** `due` is `OVERDUE`, `THIS_WEEK` or `NONE` (no due date). The word itself is stored, and the days are worked out when the list is read, so a view saved as "due this week" is still right next month. `dueFrom` and `dueTo` are exact days, both included. `due` wins if both are sent. Overdue and Due this week are defined once, in `12_Metrics/01_Metric_Definitions.md`. |
| BR-14 | `unassigned=true` means nobody is assigned. A named `assigneeId` wins over it. `parentId` lists the subtasks of one issue; children of an epic are `epicId`. |
| BR-14e | `noTeam=true` matches issues assigned to someone Delivery's rollup counts under **No team** (RP-22, ADR-0092 §4, amended 2026-12-28): assigned, and the assignee is **not** an active account in a live team — a person in no team, in a deleted team, or deactivated. Exactly the complement of BR-14a's teams among assigned issues, so the No team number opens a list holding it. A named `teamId` wins over it. It narrows like any term (no BR-2a reach), arrives by link (Delivery's No team row, under `scope=all` across projects) and shows as a **"Team: No team"** chip; on a project's Issues page, as a "No team" chip (04_issues). |
| BR-14b | `reporterId` matches issues that person reported. `mentionedUserId` matches issues with a live comment that mentions that person (`CommentMention`, not deleted, on a live comment). Both narrow the caller's scope like any term. They arrive by link (Home's My work "View all" on Reported by me and Mentioned, 02_home BR-9) and show as chips: "Reported by me" / "Reporter: <name>" and "Mentions me" / "Mentions: <name>". |
| BR-14a | `teamId` matches issues assigned to a **direct member** of that team whose account is **active** (not deactivated, not deleted) — the membership Workload reads (21_workload BR-7, ADR-0073 §1); a deactivated member's issues are in Workload's count nowhere, so they are not in the list either (amended 2026-12-28; Delivery's team rows read it the same way, 12_Metrics §13–14). It narrows the caller's scope like any term; it widens it only for a team the caller manages (directly or above it), to the projects its direct members work in (BR-2a, ADR-0096 §3), so the Workload banner's link lists what the banner counted. A team from another organization matches nobody. It arrives by link (the Workload banner's "View unestimated") and shows as a "Team: <name>" chip. |
| BR-14c | **Chips name what a link carries** (interaction audit I-19). Sprint, team, epic, parent, label and component ids show by name ("Sprint: VMOB Sprint 4", "Epic: VDP-12 Checkout", "Labels: backend, api +2"), read once per page load for the link's filter and every view's, limited to what the viewer may see: sprints, issues and components in their projects; teams and labels in their organization. An id they can't see keeps the neutral words ("One sprint", "Labels (2)"). People (`assigneeId`, `reporterId`, `mentionedUserId`) are named for any **active** member of the organization, as the people directory names them to everyone (ADR-0101 §1), so a person outside BR-18's list still shows by name (FILT-20, amended 2026-12-28); another organization's or a deactivated person keeps "One person". |
| BR-14d | **A new link resets the open list** (audit I-16). Following a link to `/issues?…` while the workspace is already open (the sidebar's Issues, ⌘K's "Search issues", a person's issues) starts over with that link's filter, sort and view, as a fresh visit would. The workspace's own address-bar updates and the refresh after saving a view do not reset it. |
| BR-15 | **Search matches the title or the key.** `VWP-42` finds keys that start with it, in any letter case. A plain number, `42`, finds issue 42 in every project in scope. Anything else is searched in titles only, so a word that is also a project key ("log") does not return that whole project. |
| BR-16 | **The view panel counts what it shows** (ADR-0069 §2). All issues and each view in the panel carry a count, worked out with the same filter builder and scope as the list (BR-9a) and capped the same way ("10,000+"). A view whose filter is broken (BR-8) shows "—". The "View all" dialog has no counts. |
| BR-16a | **The panel reads a page of views, with a count** (FILT-29, 2026-12-29). The page reads the first 8 of the caller's own views and the first 5 shared views by name, and how many of each there are, instead of every view; "View all N views →" uses the count. The view a `?view=` link opens is read by id when it isn't among them. The **View all** dialog (and, below `xl`, the view dropdown's "View all N views") reads `GET /saved-views` when it opens: a first page by name (50) split into My views and Shared with me, with the total. While that page holds every view it filters it in place as you type; when it was cut, it searches the server by name (debounced, newest answer only, `%` and `_` literal — SEC-7) and shows "Type to find more" under a cut list. Each page brings its views' filter names (BR-14c), so a view opened from the dialog names its chips. `GET /saved-views` also takes `ids` (FILT-32, 2026-12-30): each id the caller may open that isn't on the page follows it, so a picker names its chosen view; dashboards' saved-view picker reads it that way (25_dashboards). |
| BR-17 | **A view's icon comes from its filter** (ADR-0069 §3), first match wins: Bug only → bug; a due filter → calendar; blocked → block; no estimate → hourglass; assigned to me → person; else a filter icon. Shared views show the owner's avatar. |
| BR-18 | **The Assignee picker offers only people the viewer may see** (ADR-0069 §4): active members of a project in the viewer's scope, plus the people the viewer manages (BR-2a, ADR-0096); for an org admin, every active person in the org. So a link from My team shows "Assignee: <name>", not "One person". **Under `scope=all`** (BR-2b) the list holds anyone's work, so the picker offers **every active member** instead, searched and paged from the people directory (`GET /people`, ADR-0101 §1; FILT-20, amended 2026-12-28); a person picked from it keeps their name on the chip. |
| BR-19 | **A bad value in a link drops only itself** (ADR-0069 §5). The page leaves out each query value that fails validation and says which. The API still answers a bad value with 422. |
| BR-20 | **Save writes into the view; Save as new makes another** (ADR-0069 §7). Save is offered only to the view's owner or an org admin (BR-5). Discard returns to the view's stored filter, sort and grouping. |
| BR-21 | **Group by assignee or priority** (ADR-0099, FILT-12). The Group pill offers None, Assignee and Priority — the project Issues page's groupings less status, which means nothing across workflows. Groups are ordered, capped and narrowed by the project page's own code (04_issues BR-19): people most-loaded first and Unassigned last, priorities most urgent first, at most 30 groups read at once, each with its first page and "Show N more", and "Show N more groups" reads the next 30 in the same order (FILT-14, `groupOffset`). While a search is on the workspace reads **10** groups at a time instead (`SEARCH_GROUP_BATCH`, FILT-30, 2026-12-29): a title search can match tens of thousands of issues, and each group's page filters them again, so 30 pages measured 220 ms of a 342 ms response at 500k issues; the batches join up to the same groups in the same order, and the totals still cover every group. The count line is the flat list's (capped at 10,000, BR-9a). Grouping works however many issues match (FILT-23, 2026-12-29): the per-group totals come from one grouped count over the whole matching set, so each group's number is exactly the list it opens; ~50 ms at 500k issues (ADR-0099 §3 amendment). `group=assignee|priority` is in the URL; a saved view stores it (null = flat) and opening it restores it. Home's Upcoming links "Due today by assignee" here (02_home BR-16a). |

## 3. Database

One new table. No changes to `issues`.

```prisma
model SavedView {
  id             String             @id @default(cuid())
  organizationId String
  ownerId        String
  name           String
  /// Validated IssueFilter (ADR-0040 §3). JSON so adding a filter needs no
  /// migration; parsed with Zod on read, so the shape is still enforced.
  filter         Json
  sort           SavedViewSort      @default(UPDATED_DESC)
  visibility     SavedViewVisibility @default(PRIVATE)
  /// ADR-0099: ASSIGNEE | PRIORITY; null is the flat list.
  group          SavedViewGroup?

  createdAt DateTime  @default(now())
  updatedAt DateTime  @updatedAt
  createdBy String?
  updatedBy String?
  deletedAt DateTime?

  @@unique([ownerId, name])
  @@index([organizationId, visibility, deletedAt])
  @@map("saved_views")
}
```

`@@unique([ownerId, name])` enforces BR-10 in the database rather than in a
check-then-insert, which races.

`group` (ADR-0099, migration `20261227180000_saved_view_grouping`): enum
`SavedViewGroup { ASSIGNEE, PRIORITY }`, nullable, no default, not
backfilled — null is what every older view shows. No `NONE`: one spelling of
"ungrouped". `scope=all` (BR-2b) lives in `filter`, needing no column.

## 4. API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/issues?<IssueFilter>&sort=&cursor=&take=` | The cross-project list. No view needed — this is the ad-hoc query. |
| `GET` | `/api/issues/groups?<IssueFilter>&by=assignee\|priority&sort=&take=&groupOffset=` | The list grouped (BR-21): totals, ≤ 30 groups (≤ 10 while `search` is set, FILT-30) from `groupOffset` (default 0) with a page each, and `more` (groups after these). |
| `GET` | `/api/issues/groups/page?<IssueFilter>&by=&key=&sort=&cursor=&take=` | The next page of one group (`key` = user id, priority, or `none` for Unassigned), over the unnarrowed filter's scope. |
| `GET` | `/api/saved-views?q=&take=&ids=` | A page of the views the caller may see (their own, plus shared) by name, searched by name, the asked-for `ids` named after it: `{ views, hasMore, total, names }` (BR-16a). |
| `POST` | `/api/saved-views` | Create. |
| `PATCH` | `/api/saved-views/{id}` | Rename / re-filter / re-share. Owner or org admin (BR-5). |
| `DELETE` | `/api/saved-views/{id}` | Soft delete. Owner or org admin. |

## 5. UI

Route `/issues`, top-level in the sidebar. Built to Stitch 13, 13b and 13c
(ADR-0069; departures UI-61).

- **View panel** (`xl` and wider, 232px): "Issues · All projects you can see",
  All issues with its count, **My views** (up to 8) and **Shared with me** (up
  to 5, with the owner's avatar and name), each with a count (BR-16) and an
  icon (BR-17); "View all N views →" when there are more; "+ New view" at the
  bottom. Below `xl` a view dropdown takes its place, ending in "View all N
  views" when the panel's lists are cut. The **View all** dialog has a search
  field, the total, and "Type to find more" under a cut list (BR-16a).
- **Header**: the view's name, a Private or Shared chip, "Unsaved changes",
  and Discard · Save as new · Save (BR-20). ⋯ for Rename, Sharing and Delete
  when the caller may edit the view.
- **Filter row**: search, Project: All (N) — N and the menu are **active**
  projects only, the ones a list can read (FILT-24, amended 2026-12-28) —, Type and Assignee (BR-18) pills,
  "+ More filters" (status or open only, priority, due word or days, blocked,
  estimate, custom fields), and a Sort pill. Each active filter is a
  removable chip. Sprint, epic, labels, components and parent arrive only by
  link or a saved view, and show as chips. A link value that was left out is
  named in a notice (BR-19). A report's link shows **All active projects**
  first (BR-2b). Before Sort sits **Group: None · Assignee · Priority**
  (BR-21).
- **Grouped table** (BR-21): one column header, then per group the project
  Issues page's 40px sunken bar (▸/▾, avatar and name, or the priority mark,
  and the count), its rows, and "Show N more". "N more groups aren't shown.
  Show 30 more groups" below the last (FILT-14) — "Show 10 more groups" while
  a search is on (FILT-30). No footer paging while grouped.
- **Count line**: "312 issues · 5 projects" (projects with a matching issue).
  Past 10,000 matches the project count isn't read: "10,000+ issues · up to
  40 projects", 40 being the projects in scope (PERF-28, 12_Metrics §16).
- **Table**: checkbox · Type · Key · Title (+ Blocked) · Project · Status ·
  Priority · Assignee · Due. No story points. A row opens the issue page.
  Status, Priority, Assignee and Due edit in place on rows the caller may edit
  (BR-2d); a click on one of them, or its menu, never opens the row.
- **Footer**: "Showing 1–50 of 312", Rows per page (25, 50, 100), Previous and
  Next. No page numbers (keyset paging, BR-9).
- **Save dialog (13b)**: name with a count of 80, the duplicate-name error under
  the field (BR-10), Private or Shared as two cards, and a summary of what is
  saved (the grouping included: "Grouped by assignee").
- **No results (13c)**: says what was searched, with Clear search and Clear all
  filters. A broken view (BR-8) shows a warning with Edit filters.

**Deep link.** The filter is mirrored into the query string, so any state is
shareable as a URL without saving a view. Saving is for the queries worth
naming.

**UI-6 closes here.** Workload's estimate-coverage banner links to
`/issues?hasEstimate=false&status=…`, which is a real query rather than the dead
link that was shipped without.

## 6. Acceptance Criteria

1. A member of two projects sees issues from exactly those two, never a third.
2. An org admin sees all projects in their org, and none from another org.
3. A view shared by A and opened by B, where B lacks one of its projects, opens
   successfully and shows only B's projects' issues.
4. A view whose stored filter is corrupt opens with a warning and no filter.
5. A non-owner cannot PATCH or DELETE a shared view (403).
6. Creating a second view with an existing name for the same owner is a 409.
7. `hasEstimate=false` returns only issues with `estimateMinutes IS NULL`.
8. Paging with a cursor never repeats or skips an issue.
9. A view's count in the panel equals the total its list shows, and reads
   "10,000+" past the cap (BR-16).
10. A member's Assignee picker lists nobody who shares no project with them
    (BR-18).
11. `/issues?priority=NOPE&type=BUG` opens filtered by Bug, and says priority
    was left out (BR-19).
12. Changing a view's filter shows "Unsaved changes"; Save keeps it on reload;
    Discard returns to the stored filter. Someone who may not edit the view is
    not offered Save (BR-20).
13. Saving a second view with the same name shows the error under the name
    field, and keeps the dialog open (BR-10).
14. `teamId=T` returns only issues assigned to T's direct members, within the
    caller's projects; a team id from another org returns nothing (BR-14a).
15. A member of one of two active projects opens a Delivery number: the list
    (`scope=all`) holds exactly that many issues, the other project's rows
    read-only; an archived project's never (BR-2b).
16. That member's inline edit or status move on the other project's issue is
    refused with 403, and a bulk edit fails the row unchanged (BR-2c).
17. `/issues?due=TODAY&openOnly=true&group=assignee` shows one group per
    person, most-loaded first and Unassigned last, totals summing to the count;
    saving it and reopening the view restores the grouping (BR-21).
18. The Project pill neither lists nor counts an archived project (FILT-24).
19. Under `scope=all` a member's Assignee picker finds a person who shares no
    project with them, and picking them shows "Assignee: <name>" (BR-18,
    FILT-20).
20. Delivery's No team number opens `noTeam=true`, and the list's total equals
    it, a deactivated or deleted-team assignee's issues included (BR-14e).
21. Grouped by assignee with more than 30 people, "Show 30 more groups" adds
    the next groups after the last one shown, in the same order (FILT-14).
22. Grouped with more than 10,000 matches, each group's total equals the
    count of the list it opens, and the count line reads "10,000+" (FILT-23).
23. Given more than 8 views of their own, the panel shows 8 and "View all N
    views →" with the right N; the View all dialog lists the first 50 by name
    with "Type to find more", and typing a later view's name finds it; opening
    it names its filter's chips (BR-16a).
24. Grouped with a search on, the first request reads 10 groups and "Show 10
    more groups" the next 10; together they are the groups, order, pages and
    totals the unbatched read gave (FILT-30).
25. With more than 10,000 matches over several projects the count line reads
    "10,000+ issues · up to N projects" and no per-project count runs; at or
    under the cap it is the exact count, as before (PERF-28).
26. A member of project A and a VIEWER of project B: A's rows edit status,
    priority, assignee and due date in place, the assignee menu lists only A's
    members and the status menu only A's workflow moves; B's rows show values,
    not buttons; a refused write puts the row back with a toast (BR-2d).

## 7. Validation

`savedViewSchema`: `name` trimmed 1–80; `filter` the existing
`issueFilterSchema` (its `scope` is the literal `all` or absent); `sort` the
enum; `group` `assignee` | `priority` | null (create defaults to null, update
may clear it); `visibility` the enum. `issueGroupsQuerySchema`: `by` required,
`key` 1–64 characters; a priority key that names no priority is an empty
group. `?group=` on the page reads only the two words; anything else is flat. The filter parser is
shared with the query string, so the two cannot disagree (BR-7).
`savedViewListQuerySchema` (`GET /saved-views`, BR-16a): `q` (optional,
trimmed, at most 80 characters, no NUL), `take` (1–100, default 50), `ids`
(optional, comma-separated, at most 20, duplicates ignored; FILT-32);
anything else is a 422.

## 8. Future Scope

Per-team sharing (ADR-0040 §4 explicitly defers it), column configuration
(UX-7), bulk actions on a view's results, view-backed dashboard widgets,
"notify me when this view changes".
