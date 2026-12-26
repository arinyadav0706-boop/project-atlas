# Module: Board

**Status:** v2.1 — Implemented; v2.1 adds sort, swimlanes and drop hints (module 6) · **Owner:** Founding CTO
· **Last Updated:** 2026-12-15 · **Decisions:** ADR-0009 (ordering), ADR-0008 (scope/filters), ADR-0064 (swimlanes and sort)

> **Implementation (2026-07-20):** `src/features/board/` (repository → service → DTO)
> + `IssueService.reorder` (the shared `PATCH /issues/{id}/rank` write, also used by
> Backlog); UI in `src/features/board/components/` (dnd-kit; filter-agnostic
> `BoardView` + `BoardFilterBar`, optimistic move with animate-back, VIEWER
> read-only). Ordering by string `rank` (ADR-0009). Deferrals logged: UX-5 (load
> more), UX-6 (live cross-column drag preview), FUT-4 (sprint/epic/label filters),
> TEST-4 (board E2E).

## Overview

A Kanban view of a **project's** issues, grouped into the four fixed status
columns (`To Do / In Progress / In Review / Done`), with drag-and-drop
reordering and status transitions. The Board is a **project-level
visualization**; any scoping (Sprint, Epic, Assignee, Labels, …) is an optional
**filter** layered on top of the same board — not a separate board (ADR-0008).

## Business Rules

- **BR-1:** The Board shows the project's issues, grouped by `status` into the
  four columns, each ordered by `rank` (ADR-0009). With **no filter**, it
  shows all of the project's non-deleted issues.
- **BR-2:** Scoping is a **composable `BoardFilter`** applied server-side:
  `{ sprintId?, epicId?, assigneeId?, type?, priority?, labelIds?, search? }`.
  Filters combine (AND). Any subset may be empty. Adding a new filter later
  reuses this contract — no board redesign.
  - V1 activates the filters whose data exists today: **assignee, type,
    priority**. `sprintId`/`epicId`/`labelIds` are accepted by the contract and
    activate as those features ship (Sprint = Phase 5). **Saved Filters** (a
    stored, named `BoardFilter`) is a future item.
- **BR-3:** Dragging a card to a different column runs the **same workflow
  validation** as any status change (`04_issues.md` BR-5). An illegal move
  (e.g. `To Do → Done`) is rejected server-side; the card animates back to its
  origin column.
- **BR-4:** Reordering (within or across columns) updates `rank` via
  `PATCH /issues/{id}/rank`, computing a key **between the destination
  neighbours** (ADR-0009). Only the moved row is written.
- **BR-5:** `VIEWER` can see the Board; drag-and-drop is **disabled** for them
  (read-only, per `03_projects.md` / `15_roles.md`). Enforced server-side too.
- **BR-6:** Empty state — if the project has no issues (under the active
  filter), show an empty state inviting issue creation (Kanban-first); there is
  **no** "start a sprint" requirement.
- **BR-7 (filtered reorder):** When a filter is active, a reorder positions the
  card relative to its **visible** neighbours; a hidden card between them keeps
  its own rank (ADR-0008, accepted trade-off).

- **BR-10 (sort, ADR-0064):** The board reads every column in one order:
  **Rank** (default), **Highest priority first**, **Due soonest**, **Newest
  first** or **Recently updated** (the Issues page's sort names). Under Rank,
  drag reorders within a column and moves across columns (BR-3, BR-4). Under
  any other sort a card may still move to another column (a status change
  that keeps its rank, through the transition write), but not within one,
  and the board says so while dragging. After such a move the target column
  is read again, so the card lands where the sort puts it.
- **BR-11 (swimlanes, ADR-0064):** Group by **Assignee**, **Epic** or
  **Priority** draws one horizontal lane per value that has issues under the
  filter, each holding the project's columns.
  - Empty-value lanes: "Unassigned" and "No epic", last. Priority has none.
  - Order: people by name; epics oldest first; priorities Highest → Lowest.
  - A subtask sits in its parent's epic lane (26_subtasks BR-3).
  - Each lane shows its total and per-column counts (server counts), can be
    collapsed, and pages each of its columns on its own, 20 at a time.
  - A card moves only within its lane: dropping it in another lane is
    refused on the client and changes nothing.
  - At most 50 lanes; the first 3 arrive with their cards and the rest load
    when opened. Past 50, the board names the total and asks to narrow the
    filter (BOARD-1).
- **BR-12 (drop hints):** While a card is dragged, a column it can't move to
  under the project's workflow is dimmed with "Can't move {from} → {to}".
  Only a project that enforces its transitions (30_workflow BR-10) shows
  this; without enforcement every column accepts the card.
- **BR-13 (state in the URL):** Filters, group and sort live in the board's
  URL (as on the Issues page, 04_issues BR-10), so a board can be shared and
  Back restores it. The Status filter narrows the board to that one column,
  and each swimlane's count is then that column's count, not the lane's whole
  total (audit P-12).
- **BR-14 (the card is the link, audit P-13/P-14):** a click anywhere on a
  card opens its issue in the drawer; a drag (past 5px) never does. "Blocked by
  N" is a link of its own to the same drawer at its Linked issues
  (`#linked-issues`), where the blockers are listed: the card carries how many
  open issues block it, not which, so the list is where "the blocker" is.

## Database

Reads `Issue` filtered by `projectId` + the `BoardFilter`, grouped by `status`,
ordered by `rank`. Writes `Issue.status` and `Issue.rank`. **No new
tables.** `rank` is a string fractional key (ADR-0009); index
`issues(projectId, status, rank)`. See `docs/03_Database/01_Database_Design.md`.

## API

- **`GET /api/projects/{projectId}/board`** — query params are the `BoardFilter`
  fields plus `sort` (`RANK` default, `PRIORITY_DESC`, `DUE_DATE_ASC`,
  `CREATED_DESC`, `UPDATED_DESC`) and `group` (`NONE` default, `ASSIGNEE`,
  `EPIC`, `PRIORITY`). Returns:
  ```
  BoardDto {
    columns: {
      status: WorkflowStatusDto
      items: IssueListItemDto[]     // one PAGE, 50
      count: number                 // live filtered total for this column
      nextCursor: string | null     // keyset cursor for this column's next page
    }[]
    counts: IssueStatusCounts       // per category + ALL
    appliedFilter: BoardFilter      // echoed
    sort, group                     // echoed
    canWrite: boolean
    // null when the project doesn't enforce transitions (BR-12)
    allowedMoves: Record<fromStatusId, toStatusId[]> | null
    // only when grouped (BR-11); columns' items are then empty and their
    // counts are the board-wide column totals
    lanes: BoardLaneDto[] | null
    lanesTotal: number              // lanes before the cap of 50
  }
  BoardLaneDto {
    key: string                     // user id, epic id, priority, or "none"
    label: string                   // a name, an epic's title, "Highest", "Unassigned", "No epic"
    avatarUrl: string | null        // assignee lanes
    issueKey: string | null         // epic lanes: the epic's key
    count: number
    counts: Record<statusId, number>
    columns: BoardColumnDto[] | null   // the first 3 lanes; null = load on open
  }
  ```
  **BR-9 — each column is PAGED, not capped.** 50 cards per page, keyset by
  rank; the header carries the column's live filtered total and a `Load N more`
  control names exactly how many are still hidden. Paging is per column, because
  columns fill at wildly different rates — a Done column holding a year of work
  sits beside a Blocked column holding two — and one board-wide cursor would
  make the short columns wait for the long one. Retrieval stays keyset; the
  board never uses an offset.

  It used to be a hard cap of 100 with **no way to reach card 101**, while the
  header cheerfully counted 137 — a number the reader had no way to reconcile
  with the list under it (UX-5). Reuses the existing `IssueListItemDto`.
- **`GET /api/projects/{projectId}/board/columns/{statusId}?cursor=&sort=&group=&lane=&<BoardFilter>`**
  — the next page of ONE column. Separate from the board read so growing one
  column does not re-read the other eleven or discard their paging. The filter
  is parsed with the same parser, because a page-two request under a different
  filter would append cards that do not belong in the column.
- **`GET /api/projects/{projectId}/board/lanes/{lane}?group=&sort=&<BoardFilter>`**
  — one lane's columns, first page each (20), for a lane opened after the
  board loaded (BR-11). `lane` is the lane's `key`. Returns
  `{ columns: BoardColumnDto[] }`.
- The column page read also takes `sort`, `group` and `lane`, so page two of
  a lane's column continues that lane, in that order.
- **`PATCH /api/issues/{issueId}/rank`** — body:
  ```
  { status?: IssueStatusDto; beforeId?: string | null; afterId?: string | null }
  ```
  Server: verify `beforeId`/`afterId` (if present) are issues in the **same
  project and destination status** (validated, not trusted from the client); if
  `status` differs from current, apply the transition (BR-3 workflow check);
  compute `rank` between the neighbours (`generateKeyBetween`, ADR-0009); write
  the one row. Returns the
  updated `IssueDetailDto`. RBAC: MEMBER/LEAD only (VIEWER → 403).
- Status-only moves may also use the existing `POST /issues/{id}/transition`;
  `rank` handles combined move + reorder in one call.

See `docs/04_API/openapi.yaml`.

## UI

Screen #6 in `docs/05_UI/02_Screens_and_Information_Architecture.md`. Four
columns; drag-and-drop via **dnd-kit**, animated (Design Principles §4 — fluid,
not a jump-cut). A filter-agnostic `<Board columns filter onFilterChange
canWrite />` component with a `<BoardFilterBar>` rendering the currently-available
filters. **Instant-feel:** an optimistic move updates the columns immediately and
calls `rank`; on server rejection (illegal transition / lost race) the card
animates back — no full-page refresh. Card click opens the issue detail.

## Acceptance Criteria

- Given a project with issues, when a user opens the Board, then they see those
  issues grouped into the four columns, each ordered by `rank`.
- Given a `BoardFilter` (e.g. `assigneeId`), when applied, then only matching
  issues show, counts reflect the filter, and the same component renders.
- Given a `VIEWER`, when they attempt to drag, then it is disabled/no-ops with a
  tooltip; a direct `rank` API call returns 403.
- Given a card dragged to an invalid transition target (BR-3), when dropped,
  then it animates back and no state changes.
- Given a card dropped between two cards, when persisted, then its `rank`
  is strictly between the neighbours and survives reload.

- Given Sort = Due soonest, when the board loads, then each column lists
  its cards by due date with undated cards last, and a card can be moved to
  another column but not reordered inside one.
- Given Group = Assignee, when the board loads, then there is one lane per
  assignee with issues under the filter, named and ordered by name, an
  "Unassigned" lane last, and each lane's counts match its cards.
- Given a lane, when a card is dropped into another lane, then nothing
  changes.
- Given a project that enforces transitions, when a card is dragged, then
  columns it can't move to are dimmed with "Can't move {from} → {to}"; in a
  project that doesn't, no column is dimmed.

## Validation

`sort` and `group` accept only the values above; anything else falls back
to the default, so an old link still opens. `lane` must be a key the group
can produce (`none`, a priority, or an id up to 64 characters).
`PATCH /issues/{id}/rank`: `beforeId`/`afterId` must reference non-deleted issues
in the **same project** and the **destination status** (or be null for column
ends) — validated server-side. `status` must be a legal transition from the
card's current status.

## Future Scope

- **Sprint filter** (Phase 5), **Epic filter**, **Label filter**, **Saved
  Filters** (stored named `BoardFilter`) — all reuse the `BoardFilter` contract
  and the same board component (ADR-0008).
- WIP limits, configurable columns.
- Drag a card between swimlanes to reassign it or change its epic or
  priority (ADR-0064 keeps lanes read-only for now).
- Page the lanes themselves past 50 (BOARD-1).

