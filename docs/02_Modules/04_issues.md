# Module: Issues

**Status:** Draft v1.3 · **Owner:** Founding CTO · **Last Updated:** 2026-12-27

## Overview

The core entity: a unit of work with a type, status, priority, optional
assignee/sprint, and its own permalink key (e.g. `ENG-42`). Board, Backlog,
and Sprint are all views over `Issue`.

## Business Rules

- BR-1 (key generation): on create, the service increments
  `Project.issueKeyCounter` and assigns `key = "<Project.key>-<counter>"`
  inside the same transaction — never generated client-side, never reused
  even if an issue is later deleted (soft delete preserves the key).
- BR-2 (permissions): `VIEWER` project role can read but not create/edit
  issues; `MEMBER` and `LEAD` can create/edit; only `LEAD` (or the
  assignee/reporter) can delete.
- BR-3 (assignee constraint): `assigneeId`, if set, must be a
  `ProjectMember` of the same project — validated in the service layer
  (not just Zod, since it's a cross-entity check).
- BR-4 (epic/hierarchy constraint — single level, ADR-0026): `epicId`, if set,
  must reference an `Issue` with `type = EPIC` in the **same project**. Enforced
  server-side (cross-entity check, not just Zod), and mirrored in the UI:
  - An `EPIC` **cannot** have a parent (`epicId` must be null for epics) — no
    Epic-under-Epic nesting.
  - An issue cannot be its own parent (`epicId !== id`).
  - Cross-project parenting is rejected (the lookup is scoped to the project).
  - Cycles are impossible by construction: only non-epics can have a parent and
    epics cannot, so the depth is at most one.
- BR-4a (epic delete — detach, ADR-0026): deleting an `EPIC` (soft delete)
  **detaches its children** (`epicId → null`); children are preserved as
  independent issues. Never a cascade delete, never an orphaned pointer —
  consistent with component soft-delete (ADR-0018 BR-6).
- BR-4b (hierarchy display): the issue detail shows the **parent Epic** (for a
  child) and the **child issues** (for an Epic), both clickable; the create/edit
  forms expose a searchable Epic selector for non-epic types only.
- BR-4c (epic pickers at scale — PERF-30, 2026-12-29): every epic picker
  (the Edit dialog's selector, the issue page's Epic menu, Create's Epic
  field) and the Board, Backlog and Issues Epic filters read a **first page**
  of the project's epics, newest first (50), with the chosen epic named after
  it even when it is older. While that page holds every epic, a picker filters
  it in place, exactly as before. When it was cut, the picker searches the
  server by title or key as you type (debounced, newest answer only), shows
  "Type to find more" under a cut list, and the menus without a search field
  (the issue page's Epic menu, the Epic filters) gain one above the list.
  Enter acts only on a list that answers the words typed now (the person
  picker's guard, ADR-0101 §2); a click picks the row it lands on. A filter's
  epic is named on its chip from the page's own read (the chosen id is asked
  for by the page), and an epic picked from a search stays named until then.
- BR-5 (status transitions — the one fixed V1 workflow, PRD FR-3.2): only
  the transitions below are allowed; anything else returns `422`:

  | From | Allowed To |
  |---|---|
  | `TODO` | `IN_PROGRESS` |
  | `IN_PROGRESS` | `TODO`, `IN_REVIEW` |
  | `IN_REVIEW` | `IN_PROGRESS`, `DONE` |
  | `DONE` | `IN_REVIEW` (reopen for follow-up review), `TODO` (full reopen) |

  Skipping directly from `TODO` to `DONE` (or the reverse) is disallowed —
  it must pass through `IN_PROGRESS`, keeping the workflow meaningful for
  cycle-time reporting (`11_reports.md`).
- BR-6: every status transition is additionally written to `AuditLog`
  (`action: ISSUE_STATUS_CHANGED`) — this is the dual-purpose audit entry
  that powers the cycle-time report (`docs/03_Database/01_Database_Design.md §2.13`).
- BR-7 (ordering): `rank` is a string fractional key (LexoRank-style);
  inserting between two issues generates a new key strictly between their
  neighbours' keys (`generateKeyBetween`). There is **no precision ceiling and
  no rebalance job** — a key can always be generated between two keys. This is
  the ordering scheme ratified in **ADR-0009** (supersedes the float scheme of
  ADR-0007); new issues **append** to the end of their column
  (`generateKeyBetween(lastRank, null)`, not `Date.now()`).
- BR-9 (one issue card): the board, the backlog, sprint sections and the
  project's issue list all read the same card (`issueCardSelect`,
  `toIssueCardDto`; `IssueCard` in the API doc). It carries the project's own
  status name, the due date and whether it is overdue, the epic's key and
  title, subtask progress (done of total), checklist progress (done of
  total, `41_checklists` BR-12), open blockers, labels and components. A field added to the card reaches all four at once. Overdue is
  decided on the server, once per request (definition: `12_Metrics`).

- BR-10 (the project's Issues page, Stitch 06/06b/06c): the list is grouped
  by the project's **own workflow statuses**, in workflow order — never a
  fixed four (30_workflow BR-1). Each group:
  - shows its total under the current filters in its header — `status` and
    `openOnly` included, so the header (the sum of the groups), each group's
    total and "Showing x of N" count exactly the rows the filter returns, and a
    list opened from a number (Delivery, Reports, dashboards) adds up to that
    number. A status the filter excludes has a total of 0 and, the list being
    filtered, is hidden rather than drawn as an empty group. Only the status
    chips (`counts`) are counted without `status`/`openOnly`, so each chip
    keeps its number while the reader picks one (amended 2026-12-28);
  - pages on its own: 25 rows by default (25/50/100), keyset like every list
    (ADR-0040 §6), with "Showing 1–25 of N · Show 25 more · View all →" and
    the pages the cursor stack can reach;
  - starts collapsed when its category is Done, so finished work does not
    push open work off the screen;
  - "View all" narrows the page to that status.
  Filters (type, status, assignee, priority, labels, epic, sprint, blocked,
  due, completed (BR-17), search) and the sort (Rank by default, or updated, created, due,
  priority, key, recently resolved — BR-17a) live in the URL, so a filtered list can be shared and Back
  restores it. A column header row (Type · Key · Title · Status · Priority ·
  Assignee · Due) sits above the groups; no story-points column. Rows can be
  selected for bulk edit and bulk delete (23_bulk_edit BR-15) by anyone who can
  write; a viewer sees no checkboxes.
- BR-11 (create into a group): "Create issue" inside a group creates the issue
  in the project's default status and then moves it to the group's status
  through the normal transition (BR-5, 30_workflow), so the move is audited
  and cycle time stays honest. If the workflow does not allow that move, the
  issue stays in the default status and the person is told so.
- BR-12 (more fields at creation, Stitch 12): besides the fields above, a new
  issue may carry a **sprint**, **labels** and **components**, so nobody has to
  create an issue and then open it again to finish it.
  - Sprint: `null` (the Backlog) or an `ACTIVE`/`PLANNED` sprint of the same
    project (07_sprint BR-5, BR-6). Setting one needs `MEMBER`/`LEAD`, which
    creating already needs (07_sprint BR-4).
  - Labels: live labels of the organization (17_labels BR-1). A label typed in
    the dialog that doesn't exist yet is created first through
    `POST /labels`, as anywhere else.
  - Components: live components of the project. As when they are added later
    (18_components BR-3), if no assignee is given, the first chosen component
    with an owner makes that owner the assignee.
  - Every id is checked before anything is written. The issue, its key, its
    sprint, labels and components are then written in **one transaction**:
    saved together or not at all, so a bad id never leaves a half-made issue
    or a used-up key. Custom field values are still written just after
    (ADR-0042), as before.
  - Status is not chosen at creation: a new issue starts in the project's
    default status, and BR-11 moves it when it is created inside a group.
  - Story points are not set at creation in the app (founder decision
    2026-12-14, 08_Implementation_Plan §8). The API still accepts them.
- BR-13 (an issue's history, Stitch 10d, ADR-0061): the Activity tab shows one
  issue's recorded events, newest first, grouped by day, filtered by All,
  Status, Comments, Files or Time, 20 at a time.
  - Anyone who can see the issue can read it. It is the record of what
    happened, so it includes events whose object later changed: a work log
    since deleted still shows "logged 1h" followed by its removal, and an
    edit in a draft timesheet week shows like any other. Work logs are already
    readable by everyone who can see the project (19_time_tracking BR-1), so
    nothing new is exposed. Comment text is not copied into it, and a deleted
    comment shows as "deleted a comment".
  - Filters: Status is status changes; Comments, Files and Time are comment,
    file and work-log events, and Time includes the estimate. Sprints,
    labels and components are recorded by id and shown by their current
    name; one deleted since reads "a deleted sprint" (or label, component).
    Time logged in the timesheet against the issue is included; time against
    an activity has no issue and never appears.
  - Recorded from now on, besides what already was (status, assignee, sprint,
    labels, components, estimate, comments, files, work logs): the issue's
    creation (`ISSUE_CREATED`) and edits to title, description, priority,
    type, due date, start date, epic and story points
    (`ISSUE_FIELDS_CHANGED`, changed fields only). A description edit records
    that it changed, not the text. Edits made before this change aren't in
    the history, and nothing claims they are.
  - A change made by an automation shows the rule's name with an
    "Automation" badge, never a person (31_automations BR-3).
- BR-14 (previous and next, Stitch 11): the issue page's arrows and "3 of
  1,248" walk the list the issue was opened from (founder decision
  2026-12-15). "3 of 1,248" links to that list and names it to assistive
  tech and on hover: "the list you opened this from", or "all <project>
  issues" when the page was opened any other way (interaction audit I-1). The Issues page's link carries its filters, sort and grouping;
  the arrows walk the same rows in the same order (grouped by status: each
  status's rows in workflow order, then the next status; grouped by assignee
  or priority: the groups in the page's order — people most-loaded first and
  Unassigned last, priorities most urgent first — from the same grouping code,
  `issues/lib/issue-grouping.ts`, groups past the 30 drawn following in the
  same order; FILT-11, amended 2026-12-28), built from the
  same filter and order code as the list, so the two can't disagree. Opened
  any other way, they walk the project's Issues page with no filters. The
  count is exact up to 10,000 rows before the issue; past that the arrows
  still work and the count is hidden (PERF-15). The arrows are disabled at
  either end. An issue that no
  longer matches the list (edited since it was opened) shows no arrows or
  count rather than wrong ones.
- BR-15 (the issue page and side drawer, Stitch 10 and 11): both show the same
  sections from the same components: description, checklist
  (`41_checklists`), subtasks, linked issues, development, attachments, then
  Comments, Activity and Time. The title row carries the checklist's `3/7`.
  - The detail now includes the sprint (name and status) and the start date.
  - Every section that can grow shows a bounded part and a "View all" link:
    at most 5 subtasks and 5 linked issues, 4 files, and for development 2
    merge requests, 1 branch and 3 commits with the count per kind
    (34_code_integration BR-16). Subtasks and an epic's child issues go to
    the Issues page filtered to them; linked issues and files, which have no
    page of their own, expand in place.
  - An epic's Child issues (interaction audit I-10) show on the page and in
    the drawer: done/total with a bar, each child's workflow status name, and
    "Add child issue", which opens Create with the epic chosen. The detail
    carries the first 5 children by rank plus `childCount` and
    `childDoneCount` over all of them, not every child (PERF-17). Linked
    issues show their workflow status name too (I-11).
  - In the drawer, a subtask, child or linked issue of the same project opens
    in the drawer, so Back returns to the one before (I-15). The drawer's
    "N commits" opens the issue's Development page; "latest 2h" opens the
    commit on the host (I-14).
  - Label and component values link to the project's Issues list filtered by
    that label or component (I-7); for an editor the value opens the editor,
    whose menu ends with "View issues" links.
  - The drawer opens over Board, Backlog and the Issues pages, keeps its own
    URL (`?issue=KEY`) so back closes it and a reload reopens it, and "Open
    full page" goes to the page. Esc closes it.
  - The status menu offers only the statuses the workflow allows next (BR-6,
    ADR-0049); the server checks again.
  - Story points are shown and set in place (interaction audit I-6,
    2026-12-26): a "Story points" row in the page's Details card and a pill
    in the drawer's control row, offering 0, 1, 2, 3, 5, 8, 13, 21 or none.
    Any whole number 0–100 set another way (Edit issue, the API) shows as
    is. Subtasks have no points and no row (ADR-0045 §7).
  - Both views have the eye button: watch or unwatch, the count, and the
    list of watchers (ADR-0063, 10_notifications BR-1). It shows a
    placeholder until the count arrives, and re-reads after the viewer
    comments, since commenting watches the issue.
  - Every write in a section (a comment, logged time, the estimate) re-reads
    the issue, so the other sections, Activity and the header agree with it.
- BR-15a (the Comments tab's count, interaction audit I-4): every comment a
  reader can see, replies included; a reply under a deleted comment is not
  shown and not counted. The "N comments" heading still counts threads.
- BR-16 (changing the reporter, interaction audit I-21, UX-19, 2026-12-27):
  the reporter is set to the creator at creation and may be changed later
  only by a `LEAD` of the issue's project. An org admin counts, since admins
  act as `LEAD` on every project of their org (ADR-0024), the same gate as the
  estimate (19_time_tracking BR-5).
  - The change goes through the issue PATCH as `reporterId`. A `MEMBER` who
    sends a different reporter gets `403`; re-sending the current reporter
    changes nothing and is not refused.
  - The new reporter must be an active member of the project: a live
    `ProjectMember` row, a user of the caller's organization, not deactivated
    and not deleted. Anyone else, including a user of another organization,
    is refused with `422` "Reporter must be an active member of this
    project.", the same shape as the assignee check (BR-3), so the answer
    never reveals whether a user exists in another org. The reporter can't be
    cleared (`reporterId` is required on the issue).
  - It is recorded as an `ISSUE_FIELDS_CHANGED` event with `reporterId`
    before and after, and the Activity tab reads "changed the reporter from A
    to B" (BR-13).
  - Watching and notifications: the reporter is a participant (ADR-0063,
    10_notifications BR-5), so the new reporter hears about status changes
    and comments from then on, unless they had unwatched the issue, and the
    old one stops unless they commented or pressed Watch. Nobody is sent a
    notification of the change: unlike an assignment it gives no one work,
    and a notification of its own would need a new `NotificationType`
    (logged as UX-24).
  - UI: in the page's Details card and the drawer's meta column, the
    Reporter row is a people picker (the assignee picker's menu, without
    "Unassigned") for a viewer who may change it, read from the detail's
    `canChangeReporter`; everyone else sees plain text. The picker lists the
    project's members; a deactivated member is refused by the server.
  - Bulk edit doesn't offer it (23_bulk_edit): re-crediting who reported
    many issues at once isn't a task anyone has asked for, and bulk edit's
    gate is `MEMBER`.
- BR-17 (resolution date, ADR-0088): `Issue.resolvedAt` records when the
  work was finished, like Jira's Resolution date.
  - Entering a `DONE`-category status from any other category sets it to now;
    an issue created straight into a Done default status gets its creation
    time.
  - Moving between two Done statuses (Done → Shipped) keeps it: the work was
    already finished.
  - Leaving Done clears it. Reopened and finished again, it carries the
    latest finish.
  - It is written in the same statement as the status by every writer: the
    status menu, a board drag, bulk edit, an automation, a merge transition,
    a status category change and a status delete (30_workflow BR-2a), all
    through one rule (`features/issues/lib/resolution.ts`).
  - It is non-null exactly when the status category is `DONE`.
- BR-17a (the resolution date is visible, FILT-3, 2026-12-30): the issue page's
  created/updated card and the drawer's Details show **Resolved <day>** while
  `resolvedAt` is set ("Dec 21", with the year when it isn't this one). The day
  is the organization's (ADR-0095) — the day `completedFrom`/`completedTo` and
  Home's Completed count it on — not the reader's. The project Issues page has
  an optional **Resolved** column (the ⋯ menu's "Show resolved date", kept in
  the link with the Start column as `cols=start,resolved`; an older
  `cols=start` link still reads) and a **Recently resolved** sort
  (`RESOLVED_DESC`): `resolvedAt` newest first, open issues (no resolution)
  after every resolved one, `id` ascending breaking ties, so the keyset cursor
  and the previous/next arrows walk it like the due-date sorts (BR-14). It is
  not offered on the cross-project list, saved views or dashboards yet (22_saved_views
  BR-6, FILT-35).
- BR-18 (completed between days, audit H-14): the issue filter takes
  `completedFrom` and `completedTo`, days on the organization's clock (ADR-0095:
  the instants from the first day's 00:00 to the last day's 24:00 in its zone),
  both included, on `resolvedAt`, the same convention as `dueFrom`/`dueTo`. A resolution date
  implies Done, so no status is needed with it. Home's Completed card links
  here (02_home BR-10). The workspace list shows it as a "Completed …" chip,
  and More filters sets it as a range.
- BR-19 (what's due today, and by whom — V2 Epics 5–6, 2026-12-27): the
  Issues lists answer it in one click.
  - Due today, Overdue and Due this week are one-click toggles in the filter
    row of the project Issues page and of the cross-project Issues page. They
    write the `due=` keyword (`TODAY`, `OVERDUE`, `THIS_WEEK`), so "today" is
    decided by the server when the list is read, never stored by a saved view
    (22_saved_views BR-13). Pressing the window that is on turns it off; any
    window replaces exact due days. Due today counts every status, like Due
    this week; Overdue is open only (12_Metrics).
  - The project Issues page groups by Status (default), **Assignee**,
    **Priority** or None (`?group=`). By assignee, people come most-loaded
    first and Unassigned last; by priority, most urgent first; each group has
    its total and its first page, paged on its own like a status group. At
    most 30 groups are read at once; the rest are counted, and **Show N more
    groups** below the last reads the next 30 in the same order (FILT-14,
    `GET /api/projects/{id}/issues/groups?groupOffset=`, each group still one
    bounded page). The Issues count covers every group, read or not. Create
    issue is offered only in status groups. The issue page's previous/next arrows walk the groups in this
    order, group by group (BR-14; FILT-11 closed 2026-12-28).
  - The cross-project Issues page groups the same way, by the same code
    (`issues/lib/issue-grouping.ts`, `group-heading.tsx`; 22_saved_views
    BR-21, ADR-0099), and a saved view keeps its grouping. Home's Upcoming
    links "Due today by assignee" to it (02_home BR-16a).
  - "Due today by assignee" beside Group opens exactly that: open issues due
    today, grouped by assignee, with every other filter cleared.
- BR-20 (the start date is visible): the create dialog has a Start date
  (refused after the due date, as the schedule endpoint refuses it —
  28_timeline BR-4); the Issues page has an optional Start column (the ⋯ menu's
  "Show start date", kept in the link as `cols=start`); and the issue filter
  takes `startFrom`/`startTo`, exact days with both ends included, like
  `dueFrom`/`dueTo`. An issue with no start never matches a start range. The
  project row's "+ Filter → Start date" offers Starts today and Starts this
  week (the browser's day, FILT-13); the cross-project More filters panel has
  the two day inputs.
- BR-21 (inline edit on the list — Asana's default table, V2 Epic 6): on the
  project Issues page, the Backlog's rows (Stitch 08, 06_backlog BR-14) and the
  cross-project table at `/issues` (Stitch 13, 22_saved_views BR-2d) a member
  or lead edits status, assignee, priority and due date in the row (FILT-15,
  2026-12-30, for the last two).
  - Who may edit is the server's answer, per row. The project Issues page and
    the Backlog ask the project once: ACTIVE, and the caller a LEAD or MEMBER
    (an org admin counts as a lead). On `/issues` rows span projects with
    different roles, so each row carries the list's own `readOnly` mark
    (22_saved_views BR-2c): a VIEWER's or non-member's row draws values, not
    controls.
  - A row's menus are its own project's: the status menu that project's
    workflow moves, the assignee menu that project's members. `/issues` reads
    them (`GET /projects/{id}/statuses`, `GET /projects/{id}/members`) the
    first time a cell of that project is hovered, focused or opened, once per
    project; the menu says "Loading…" until they arrive.
  - Each cell opens the issue page's own menu (StatusItems, AssigneeItems,
    PriorityItems) or the browser's date picker, and sends the issue page's
    own write with the row's version: `POST /issues/{id}/transition`,
    `PATCH /issues/{id}`, `PATCH /issues/{id}/schedule`. RBAC, the workflow
    and the version check are the server's; a viewer sees values, not
    controls. The status menu offers only the moves the workflow allows
    (30_workflow BR-6); marking a blocked issue done asks first (BR-8).
  - Optimistic: the row changes at once; a refusal puts it back and a toast
    says why. One write per row at a time. The row stays where it is until
    the list is next loaded, so it doesn't jump from under the pointer.
  - Every cell is a button: Tab reaches it, Enter or Space opens it, the menu
    takes the arrows, Escape returns focus. A click on a cell or its menu
    never opens the row.
  - On the Backlog a press on a cell, or in its menu, never starts a drag, and
    a drag never opens a cell: the click a drop ends with is swallowed, and
    the card the pointer carries has no controls.
- BR-22 (no team, RP-22, amended 2026-12-28): the issue filter takes
  `noTeam=true`, the issues Delivery's rollup counts under No team: assigned
  to someone who is not an active account in a live team (22_saved_views
  BR-14e). A named `teamId` wins over it. Delivery's No team numbers open it;
  the project Issues page shows it as a "No team" chip with ×.
- BR-23 (team chip, FILT-25, 2026-12-28): a `teamId` in the project Issues
  page's URL (Delivery's team rows inside one project) shows as a "Team:
  <name>" chip with ×, named from the workspace's own source
  (`SavedViewService.filterNames`, 22_saved_views BR-14a); "One team" when the
  name can't be read. Clearing it drops `teamId` from the URL. It replaces the
  No team chip, as `teamId` wins over `noTeam`.

## Database

`Issue`, `Label`, `IssueLabel` — `docs/03_Database/01_Database_Design.md §2.7-2.9`.
`Issue.resolvedAt DateTime?` with index `(projectId, resolvedAt)` (BR-16,
BR-17; migration `20261227120000_issue_resolved_at`, ADR-0088).

## API

`GET/POST /projects/{projectId}/issues` (the GET takes the full issue filter,
`statusId`, `sort` and returns per-status totals — BR-10, including
`due=TODAY`, `startFrom`/`startTo` — BR-19, BR-20 — and
`completedFrom`/`completedTo` — BR-18 — and `noTeam` — BR-22; the POST takes `sprintId`,
`labelIds`, `componentIds` — BR-12 — and `startDate` — BR-20; list rows
carry `startDate` and `resolvedAt` — BR-17a; `sort=RESOLVED_DESC` — BR-17a),
`GET/PATCH/DELETE /issues/{issueId}` (the PATCH takes `reporterId` — BR-16), `GET /issues/{issueId}/activity`
(BR-13), `GET /projects/{projectId}/issues/neighbours` (BR-14),
`GET /projects/{projectId}/issues/drawer?key=` (BR-15: the drawer's one read,
by key, from the same services as the page),
`POST /issues/bulk/delete`
(23_bulk_edit BR-15),
`POST /issues/{issueId}/transition`, `PATCH /issues/{issueId}/rank`,
`GET /projects/{projectId}/epics?q=&take=&ids=` (BR-4c: a page, searched, the
chosen ids named; returns `{ epics, hasMore }`) —
`docs/04_API/openapi.yaml`.

## UI

Issue detail as a slide-over panel (screen #5 in
`docs/05_UI/02_Screens_and_Information_Architecture.md`) with an "expand to
full page" option for permalinks. Create-issue is a modal reachable from
Board, Backlog, and the project header. Status changes in the panel use
the same transition rules as drag-and-drop on the Board (single source of
truth: `POST /issues/{id}/transition`).

**The description is edited in place**, not only through the Edit dialog: an
empty one renders as an "Add a description" control, a filled one is
click-to-edit, ⌘↵ saves and Esc cancels. Version-checked like every other edit
(ADR-0011), so a description written over a stale read is refused rather than
overwriting someone else's. It was previously a static paragraph reading "No
description." whose only editor lived in a modal in the rail — it worked, but
nothing on the page said so, which made an editable field look like a dead end
(backlog UI-11).

**Project Issues page (v1.1, Stitch 06, 06b, 06c):** project header (key
tile, name, star, description and lead, member stack, "Create issue"),
underline tabs, a row of filter pills with Group and Sort on the right, then
one card holding the column header row and the status groups (BR-10). Rows are
44px: checkbox, type icon, key, title, then Blocked-by, label, epic, subtask
and checklist chips; on the right status, priority, assignee and due date (red when
overdue). Selecting rows raises the floating bulk bar (06b). When filters match
nothing the card shows "No issues match these filters" with Clear filters
(06c); a project with no issues at all offers Create issue instead.
After the "+ Filter" pill come the Due today, Overdue and Due this week
toggles (BR-19); on the right, "Due today by assignee", Group (Status,
Assignee, Priority, None) and Sort. An assignee group's header is the person's
avatar and name, a priority group's the priority mark. Status, priority,
assignee and due date edit in place (BR-21), as they do on the Backlog's rows
and the cross-project table; the ⋯ menu adds an optional Start column (BR-20)
and an optional Resolved column after Due (BR-17a).

**Create issue dialog (v1.2, Stitch 12, 12b, 12c):** a 680px dialog opened from
the project header, a group's "Create issue" row, the top bar's "+ Create" and
the `C` key. Project (prefilled from the page; any project where the person is
a member or lead), Type as four segments (Epic, Story, Task, Bug; subtasks are
made from their parent), Title with a 200 counter, Description with a small
Markdown toolbar (bold, italic, code, link, list), Priority, Assignee with
"Assign to me" (members only), Epic (hidden for an epic), Start date and Due
date (BR-20) and the
Hours/Minutes estimate (leads; others see it locked with the reason). "More
fields" folds Sprint, Components and Labels (BR-12) and counts what is set.
The project's custom fields follow under "Project fields", required ones
starred. A failed check lists every problem at the top and marks each field
(12b). The footer has "Create another", "Creates in {default status}" and ⌘↵.
After creating, a toast "KEY created · View issue" (12c); with Create another
on, the dialog stays open, keeps everything but Title and Description, and
focuses Title.

**Issue page and drawer (v1.3, Stitch 10, 10b, 10c, 10d, 11, 11b):** BR-15.
The page is two columns: the main column (title with its type icon,
description, checklist, subtasks table, linked issues, development, attachments, then the
Comments · Activity · Time tabs) and a 320px sidebar with Details (status,
assignee, reporter, priority, sprint, epic, labels, components, start and due
dates, custom fields), Time tracking (estimate, logged, remaining and a bar,
"Log time") and the created, resolved (while Done, BR-17a) and updated lines. The top row has the breadcrumb,
the previous and next arrows with "3 of N" (BR-14), copy link and the ⋯ menu.
The drawer is 640px with the same header actions plus "Open full page" and
close, a row of status, assignee, priority, sprint and due date controls, and
Details · Comments · Activity · Time tabs; Details puts the reporter, labels,
components, epic, dates and custom fields in a right-hand column. 11b, "View
all development", is its own page (34_code_integration BR-16).

## Acceptance Criteria

- Given a project with `issueKeyCounter = 5`, when a new issue is created,
  then it receives key `<key>-6` and the counter becomes `6`, atomically.
- Given an issue in `TODO`, when a transition to `DONE` is attempted
  directly, then the API returns `422` and the UI shows why (must go
  through In Progress / In Review).
- Given an assignee who is not a member of the issue's project, when an
  update tries to set them as assignee, then the request is rejected.
- Given two issues with adjacent `rank` keys, when a third issue is inserted
  between them, then a new key strictly between the two is generated and the
  row is written without any column rebalance.
- Given a project whose workflow has five statuses, when its Issues page opens,
  then it shows five groups in workflow order, each header with its own total,
  and the Done group collapsed.
- Given a group of 60 issues, when "Show 25 more" is pressed, then rows 26–50
  are added under the first 25 and the footer reads "Showing 1–50 of 60".
- Given filters that match nothing, then the card reads "No issues match these
  filters", and Clear filters restores the full list.
- Given a create with a sprint, two labels and a component, then the issue is
  returned with all of them; given one label id that no longer exists, then
  the request fails with 404, no issue is created and the key counter is
  unchanged.
- Given a component with an owner and no assignee chosen, when an issue is
  created with that component, then the owner is its assignee.
- Given a completed sprint, when an issue is created in it, then the request
  fails and nothing is written.
- Given an issue whose title and priority are edited, a comment posted and an
  hour logged, when its Activity tab opens, then those four events are listed
  newest first under today, and the Comments filter shows only the comment.
- Given a status changed by an automation rule, then Activity shows the rule's
  name with an "Automation" badge, not a person.
- Given the Issues page filtered to Bugs and sorted by priority, when the third
  row is opened and Next pressed, then the page shows the fourth row of that
  list and "4 of N", where N is the filtered total.
- Given the last issue of that list, then Next is disabled.
- Given a list sorted by due date where some issues have none and two share a
  date, then walking it with Next visits every row exactly once, in the
  list's order.
- Given a work log on the issue entered in the timesheet, then Activity's Time
  filter shows it; given time logged against an activity, then no issue shows
  it.
- Given an issue with 9 subtasks, then the page and the drawer show 5 and
  "View all 9 subtasks".
- Given an issue open in the drawer, when the browser's back is pressed, then
  the drawer closes and the board is where it was.
- Given an issue moved into Done on Monday, when it is dragged from Done to
  Shipped (also Done) on Wednesday, then its `resolvedAt` is still Monday;
  when it is reopened, `resolvedAt` is empty; when it is finished again,
  `resolvedAt` is that moment (BR-16).
- Given `completedFrom=2026-12-21&completedTo=2026-12-27`, then the list holds
  exactly the issues whose `resolvedAt` falls on those days, and no open issue
  (BR-17).
- Given an issue finished at 20:00 UTC on Dec 21 in an organization on
  Asia/Kolkata, then the issue page and the drawer say "Resolved Dec 22", and
  with "Show resolved date" on, its row's Resolved column says "Dec 22"; once it
  is reopened, neither shows a resolution (BR-17a).
- Given a project list sorted by Recently resolved with 60 issues of which 30
  are open, then page one starts with the latest finished, every resolved
  issue comes before every open one, and paging 25 at a time visits every row
  exactly once (BR-17a).
- Given open issues due today for Asha (2), Ravi (1) and nobody (1), when "Due
  today by assignee" is pressed, then the page shows Asha 2, Ravi 1, then
  Unassigned 1, and an issue due tomorrow or one done today is not listed.
- Given Due today pressed, then the URL has `due=TODAY`, the toggle reads
  pressed, and pressing it again removes the filter.
- Given an issue created with a start of today, then "Starts today" finds it,
  the Start column shows it, and a start after the due date is refused.
- Given a member on the Issues page, when they change a row's priority from
  the keyboard, then the row shows the new priority at once, the drawer does
  not open, and a reload shows it saved; given the write is refused (stale
  version, workflow), then the row shows the old value and a toast says why.
- Given a viewer, then the list's cells are values, not buttons, and the API
  refuses their write.
- Given a member on the Backlog, when they change a row's status or due date
  in place, then the row changes where it is, no drag starts, and a reload
  shows it saved; a press-and-drag that starts on the row (not a cell) still
  reorders (FILT-15).
- Given `/issues` listing one project the caller is a MEMBER of and one they
  are a VIEWER of, then the member project's rows edit in place, the
  assignee menu lists only that project's members, the status menu only its
  workflow's moves, and the viewer project's rows are values (FILT-15).
- Given the list grouped by priority (or by assignee), when the issue page's
  next arrow is pressed from the first row, then it visits every row once in
  the order the page draws them, group by group, and "N of M" counts up by
  one each step (BR-14, FILT-11).
- Given `noTeam=true`, then the list holds exactly the issues Delivery's No
  team row counts (BR-22).
- Given a project with more than 50 epics, when an epic picker or Epic filter
  opens, then it lists the newest 50 with "Type to find more", and typing an
  older epic's title or key finds it; given a filter or field already set to
  that older epic, then its chip or field names it. Given fewer epics, then
  the pickers look and behave as before (BR-4c).

## Validation

`CreateIssueInput`: `type` (enum, required), `title` (1–200 chars,
required), `description` (optional, sanitized on render, not on write —
raw Markdown source stored per `docs/03_Database/01_Database_Design.md §6`
open item), `priority` (enum, defaults `MEDIUM`), `storyPoints` (optional,
0–100 int), `startDate` (optional ISO date-time, not after `dueDate` —
BR-20), `sprintId` (optional, nullable), `labelIds` and `componentIds`
(optional, at most 50 each, duplicates ignored — BR-12). `UpdateIssueInput` mirrors the same field constraints,
all optional, and adds `reporterId` (optional, non-empty, not nullable;
`LEAD` only and an active project member — BR-16).
`EpicListQuery` (`GET /projects/{projectId}/epics`, BR-4c): `q` (optional,
trimmed, at most 100 characters, no NUL), `take` (1–100, default 50), `ids`
(optional, comma-separated, at most 20, duplicates ignored); anything else
is a 422.

## Future Scope

- Subtasks (distinct from the Epic→Story/Task/Bug hierarchy).
- Custom fields per project/issue type.
- Configurable workflows (today: one fixed workflow, BR-5).
- Issue linking (`blocks` / `relates to` / `duplicates`).
