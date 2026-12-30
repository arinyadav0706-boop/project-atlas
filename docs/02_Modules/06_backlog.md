# Module: Backlog

**Status:** v2.1 (Stitch 08 port) · **Owner:** Founding CTO · **Last Updated:** 2026-12-15
· **Decisions:** ADR-0009 (rank), ADR-0011 (OCC), ADR-0013 (unified rank + scoped reorder), ADR-0065 (paging, epic groups, dialogs)

## Overview

The **Backlog** is the ordered list of a project's **unscheduled** issues
(`sprintId = null`) — the groomable queue teams sequence and, once Sprint ships
(Phase 5), pull into a sprint. It is a **view over issues**, like the Board: same
entity, same `rank`, a different filter (ADR-0013). No new tables.

## Ordering model — one rank, many views (ADR-0013)

An issue has a **single `rank`** (ADR-0009). Every view orders by it under its own
filter: the **Board** groups by `status`, the **Backlog** filters `sprintId = null`,
a future **Sprint board** filters `sprintId = X`. Moving an issue is always the
same operation — place it between two visible neighbours and compute a key between
their ranks (`PATCH /issues/{id}/rank`, one-row write, OCC).

Because neighbours differ per view, reorder carries a **`scope`** telling the
server which set to validate the neighbours against:
- `board` (default) — neighbours must be in the same project **and destination
  status** (a drop can also change status).
- `backlog` — neighbours must be in the same project **and unscheduled**
  (`sprintId = null`); no status change.
New scopes (e.g. `sprint`) are added without touching existing callers.

## Business Rules

- **BR-1:** the Backlog lists non-deleted issues where `projectId = P` and
  `sprintId = null`, ordered by `rank` (ADR-0009), independent of status. Bounded
  by keyset pagination (like the issue list) — backlogs grow large.
- **BR-2:** new issues created without a sprint default to the Backlog
  (`sprintId = null`) and append to its end — already true (`createWithKey`). A
  Jira-style **inline "add issue"** input at the bottom of the backlog creates a
  `TASK` via the existing create endpoint (MEMBER/LEAD).
- **BR-3 (reorder):** `MEMBER`/`LEAD` reorder via `PATCH /issues/{id}/rank` with
  `scope = backlog`; neighbours validated as unscheduled (ADR-0013). Single-row
  write, optimistic-concurrency guarded (ADR-0011). `VIEWER` is read-only.
- **BR-4 (assign to sprint):** setting `sprintId` moves an issue out of the
  Backlog and into that sprint's scope. **Activates when the Sprint module ships
  (Phase 5)** — the Backlog is fully usable before then as a standalone ordered,
  groomable queue.
- **BR-5 (scope & privacy):** all reads are org- and membership-scoped (F-1);
  archived projects are read-only (no reorder).
- **BR-6 (return from sprint):** closing a sprint returns its incomplete issues
  to the Backlog (`sprintId = null`) — owned by the Sprint module (`07_sprint.md`
  BR-3); they simply reappear here, ordered by their existing rank.
- **BR-7 (group by epic — ADR-0026):** a **view toggle** (None | Epic) groups the
  backlog into a collapsible section per project epic + a **"No epic"** section.
  Grouping is a *view* only — the backlog stays one rank space (BR-3, ADR-0013);
  each group shows the backlog filtered to that parent. **Dragging a card into a
  different epic group reassigns its parent** (`epicId`) **and** repositions it in
  the **same atomic, version-checked write** as the reorder — the existing
  `PATCH /issues/{id}/rank` (scope=backlog) and `PATCH /issues/{id}/sprint` each
  gained an optional `epicId`; no separate move logic. Hierarchy guards apply
  (an Epic can't be dropped into an epic group — ADR-0026, rejected server-side).

- BR-7 (**Search + filters**, 2026-08-07): the backlog accepts the same
  composable filter the Board uses (`IssueFilter`, ADR-0008) — free-text title
  search plus assignee, type, priority, epic, labels and components. Applied
  **server-side**: the list is keyset-paginated, so a client-side filter would
  only narrow the page already loaded, not the backlog.
  - `sprintId` is not offered and is ignored — the backlog *is* the unsprinted
    set. The repository pins `sprintId: null` after the filter spread, so no
    caller can widen it.
  - `total` is returned alongside the page, because a keyset-paginated list can
    otherwise only say "50 loaded", never "50 matched".
  - Changing a filter re-reads **page one**. A cursor is a position in the old
    result set; carrying it over would page into a list that no longer exists.
  - Any pending row selection is cleared on a filter change — a bulk move
    against a set the user can no longer see is a footgun.
- BR-8 (**Reordering is disabled while filtered**): `rank` is a position in the
  *whole* backlog. With rows hidden, a drop between two visible rows does
  something the user did not intend, so drag is off until the filter is
  cleared, with an on-screen note saying why. Jira takes the same line.
- BR-9 (**Row chips**): backlog rows and sprint rows carry the same epic/component/label chips
  as board cards (`IssueChips`, ADR-0018/0026), capped at three with a `+N`
  overflow so a dense single-line row never grows taller than its neighbours.
  Since Stitch 08 (ADR-0065) the rows are the Issues table's rows, so they
  show the epic chip in the Epic column as Stitch draws it.
- BR-8 (**amended 2026-12-15, ADR-0065**): the filter now narrows the sprint
  cards too (07_sprint BR-13), so the same rule covers every section: while a
  filter is on, **dragging is off everywhere**. The bulk bar (select rows,
  then "Move to sprint") still moves issues; rows have no "⋯" menu (UI-58).
- BR-10 (**Paging, Stitch 08**): the backlog card reads 25 issues per page
  (25, 50 or 100 to choose), with the Issues page footer: "Showing 1–25 of
  2,140", "Show N more" (appends), and page numbers for the pages already
  reached (keyset paging can only jump to a page whose cursor it has seen).
- BR-11 (**Group by epic, true counts — supersedes BR-7's grouping read**):
  `group=EPIC` asks the server for the groups. Each group carries its count
  under the filter; the first 3 groups with issues carry their first page and
  are open, the rest are closed and read their first page when opened.
  - A group shows when it has issues under the filter, **or** its epic is not
    done (an open epic is a drop target even when empty). Epics oldest first;
    **No epic** last.
  - A group pages on its own: the backlog read with `epicId=<id>`, or
    `noEpic=true` for No epic (a new field of the shared filter, ADR-0065).
  - Dragging into a group still reassigns the epic (BR-7), unfiltered only
    (BR-8).
  - **Epic groups come 50 at a time** (PERF-31, 2026-12-29). The first
    response carries the first 50 epic groups in the order above, then
    Deleted epic and No epic; when more epics head groups, a **"Show N more
    epics"** row under the loaded epic groups reads the next 50
    (`epicCursor`), which join the list above it. Once every page is in, the
    order is the one above. Groups from a later page start closed; opened,
    each reads its first page and is a drop target like any other. A refresh
    after a write keeps the groups already loaded; a filter or group change
    starts again from the first page. An epic not loaded yet can still be
    given an issue through the issue's epic field (drawer, create dialog) or
    the bulk bar's paths, as before. A project with 50 epics or fewer sees
    every group at once, exactly as before.
- BR-12 (**URL state**): the filter and the group live in the page URL, like
  the Board (05_board BR-13), so a filtered, grouped backlog can be shared and
  Back restores it.
- BR-12a (**Create in a group**, audit P-7): "+ Create issue" under an epic's
  group opens the create dialog with that epic chosen; under "No epic", none.
- BR-13 (**Bulk bar, Stitch 08b**): selecting rows (in any section) shows the
  Issues page bulk bar with **Move to sprint** (any open sprint, or Backlog),
  Assignee, Priority and Delete, all through the bulk-edit endpoint
  (23_bulk_edit). Selection clears when the filter or group changes.
- BR-14 (**Inline edit, FILT-15**, 2026-12-30): a row's status, priority,
  assignee and due date edit in place — the backlog's rows, its epic groups'
  and the open sprint cards' alike — exactly as on the project Issues page
  (04_issues BR-21): the same cells and menus, the same writes
  (`POST /issues/{id}/transition`, `PATCH /issues/{id}`,
  `PATCH /issues/{id}/schedule`), optimistic with a rollback and a toast. Who
  may edit is the page's answer for the project, the Issues page's own rule:
  ACTIVE, and a LEAD or MEMBER (an org admin counts as a lead); a VIEWER sees
  values. The status menu offers the workflow's moves from the row's status;
  the assignee menu the project's members. An edited row stays in its list
  and place until the page is next read, and a sprint card's numbers wait
  too. Editing works while a filter is on (dragging doesn't, BR-8).
  - **Drag and edit don't mix.** A press on a cell, or anywhere in its open
    menu, never starts a drag (pointer or keyboard); a drag that ends over a
    cell doesn't open it (the drop's click is swallowed); the card the
    pointer carries is a picture with no controls.

## Database

Reads/writes `Issue` (`sprintId`, `rank`, `version`) — **no new tables**. Adds a
covering index **`issues(projectId, sprintId, rank)`** for the backlog query
(`WHERE projectId, sprintId IS NULL ORDER BY rank`); `rank` keeps `COLLATE "C"`
(ADR-0009). See `docs/03_Database/01_Database_Design.md`.

## API

- **`GET /api/projects/{projectId}/backlog`** — keyset-paginated list of
  unscheduled issues ordered by `rank`. Returns `IssueListItemDto[]` + `nextCursor`
  + `canWrite`. Reuses the shared issue card DTO.
  Takes the shared filter (`IssueFilter`, now including `noEpic=true`),
  `cursor` and `take`. With **`group=EPIC`** (and no `epicId`/`noEpic`) it
  returns `groups: BacklogEpicGroupDto[]` (`epicId`, `epicKey`, `title`,
  `count`, `items` or null when closed, `nextCursor`) and an empty `items`
  (BR-11, ADR-0065). Epic groups come 50 at a time: `epicCursor` and
  `moreEpics` in the response, and `epicCursor=<id>` on the request for the
  next 50 (only epic groups, all closed) (PERF-31).
- **`PATCH /api/issues/{issueId}/rank`** with `scope: "backlog"` — reorder within
  the backlog (ADR-0013). Shared endpoint with the Board.
- **`PATCH /api/issues/{issueId}`** (`sprintId`) — assign to a sprint (activates
  with Sprint, Phase 5).

See `docs/04_API/openapi.yaml`.

## UI

Screen #7 in `docs/05_UI/02_Screens_and_Information_Architecture.md`: a single
ordered list, drag-to-reorder via **dnd-kit** (same motion as the Board),
optimistic move + animate-back on server rejection (illegal/lost-race), OCC. A
**Backlog** tab in the project nav. When Sprint ships, a "Sprint" section header
appears above the list so dragging an issue into it assigns `sprintId` in one
motion (BR-4). `VIEWER` sees a read-only list.

**Stitch 08 (2026-12-15, ADR-0065):** the page is a column of cards under the
shared filter row ("Group: None | Epic" and "+ Create sprint" on the right):
one card per open sprint (07_sprint UI), then the **Backlog** card (title, a
count chip, the 06 table: Type, Key, Title, Status, Priority, Assignee, Due;
"+ Create issue"; the paging footer), then a closed **Completed sprints (n)**
card that opens the history. 08b adds row checkboxes and the bulk bar; 08c
splits the Backlog card into epic groups, each with its own count and footer.
The Backlog card's ⋯ (Stitch 08, right of the count chip) holds **Create
issue** into the backlog, for people who can write; a viewer gets no ⋯
rather than an empty one (2026-12-16, Arin: every ⋯ gets one real action).
Rows edit in place (BR-14, FILT-15): Status, Priority, Assignee and Due are
buttons in Stitch 08's own type (the 12px pill, the backlog priority mark,
the solid avatar, the muted date), each with a hover ground and a focus ring.

## Acceptance Criteria

- Given unscheduled issues, when a user opens the Backlog, then they see them
  ordered by `rank`; issues assigned to a sprint do **not** appear.
- Given a user drags to reorder, then `rank` reflects the new order, persists
  across reload, and only the moved row is written.
- Given two users reorder the same issue concurrently, then the stale one is
  rejected (`409`) rather than silently overwritten (ADR-0011).
- Given a `VIEWER`, when they attempt to reorder, then it is disabled; a direct
  API call returns `403`.
- Given a reorder with `scope=backlog`, when a neighbour is not unscheduled
  (`sprintId != null`), then it is rejected server-side.
- Given a MEMBER, when they change a backlog row's priority, status or due
  date in place, then the row shows it at once, stays where it is, and a
  reload shows it saved; given the write is refused, then the row goes back
  and a toast says why. Given a VIEWER, then the cells are values (BR-14).
- Given a MEMBER presses a row's status cell and moves the pointer, then no
  drag starts and the menu opens; a press-and-drag on the row's key still
  reorders (BR-14).

## Validation

`PATCH /issues/{id}/rank` (`scope=backlog`): `beforeId`/`afterId` must reference
non-deleted, unscheduled issues in the same project (or null for list ends),
validated server-side; `expectedVersion` required (OCC).

## Future Scope

- **Assign to sprint** via drag (Sprint, Phase 5) — the "Sprint" section header.
- Epic grouping / swimlanes; story-point sum per (future) sprint capacity.
- Bulk multi-select move/assign; saved backlog filters (label/assignee/epic).
- Per-column/section "load more" as backlogs get very large (keyset already in place).
