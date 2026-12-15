# ADR-0064: Board swimlanes and sort

**Status:** Accepted
**Date:** 2026-12-15
**Deciders:** Founders (Arin chose both on 2026-12-15)
**Related:** ADR-0008 (one board, filters on top), ADR-0009 (rank),
05_board BR-9 to BR-12, 26_subtasks BR-3, Stitch 07, implementation plan
module 6

## Context

The approved board (Stitch 07) has "Group: None" and "Sort: Rank" at the
right of its filter row, like the Issues page. Until now the board had one
order (rank) and no grouping, and 05_board listed swimlanes as future scope.

## Decision

1. **Sort.** The board offers Rank (the default), Highest priority first,
   Due soonest, Newest first and Recently updated: the Issues page's sorts,
   with the same names. Every column is read in that order, ending in `id`
   so paging is stable.
   - Under **Rank**, drag works as today: across columns and within one.
   - Under **any other sort**, a card can still be dragged to another
     column, which changes its status and keeps its rank. It can't be
     reordered inside a column, because its place there is set by the sort,
     and a hint says so. After the move the target column is read again so
     the card lands where the sort puts it.
2. **Swimlanes.** Group by **Assignee**, **Epic** or **Priority**. Each
   group is a horizontal lane with the project's columns inside it.
   - A lane exists for each value that has issues under the filter, plus
     "Unassigned" or "No epic" when some issues have none. Priority has no
     empty lane.
   - Order: people by name, then Unassigned; epics oldest first, then No
     epic; priorities Highest to Lowest.
   - A subtask sits in its parent's epic lane (26_subtasks BR-3: it reaches
     its epic through its parent).
   - Each lane shows its total and per-column counts from the server, can be
     collapsed, and pages each of its columns on its own (Load more).
   - Cards move only inside their lane. Dragging into another lane is off,
     so grouping never reassigns, re-prioritises or re-parents anything.
3. **Bounded reads.** The board read returns at most **50 lanes** with their
   counts (one grouped count query), and cards for the **first 3**, 20 per
   column. Other lanes load their cards when opened. A board with more than
   50 lanes says how many there are and asks to narrow the filter.
4. Group and sort live in the board's URL, like its filters, so a grouped
   board can be shared and Back restores it.

## Consequences

- No schema change. The board read gains `sort` and `group`; there is a new
  lane read; the column page read gains `sort`, `group` and `lane`.
- Reordering inside a lane uses the existing rank write with the lane's
  visible neighbours (05_board BR-7, the filtered-reorder trade-off).
- A project with hundreds of epics or assignees shows only the first 50
  lanes. Logged as BOARD-1 with the fix (page the lanes) if it bites.

## Alternatives considered

- **Leave Group out** and log the gap. Rejected by Arin: Stitch draws it and
  teams moving from Jira expect assignee and epic swimlanes.
- **Drag between lanes to reassign** (Jira does this). Rejected for now: a
  drag that silently changes the assignee or epic is easy to do by accident,
  and the drawer already edits both.
- **Group on the client** from the cards already loaded. Rejected: lane
  counts would only count what was loaded, and a lane could show 3 of an
  unknown total.
