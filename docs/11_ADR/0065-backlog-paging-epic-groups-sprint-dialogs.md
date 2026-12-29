# ADR-0065: Backlog paging, epic groups and the sprint dialogs

**Status:** Accepted
**Date:** 2026-12-15
**Deciders:** Founders (within the approved Stitch 08/09 screens, module 7)
**Related:** ADR-0008 (one filter language), ADR-0013 (one rank),
ADR-0014/0015 (sprints on the Backlog page), ADR-0026 (group by epic),
ADR-0064 (board lanes), 06_backlog BR-8 and BR-10 to BR-13, 07_sprint BR-7 and
BR-13 to BR-15, Stitch 08/08b/08c/09a/09b/09c, implementation plan module 7

## Context

The approved Backlog (Stitch 08) shows every sprint and the backlog as cards
with paged tables ("Showing 1–5 of 18 · Show 13 more"), a status split per
sprint, filters that narrow every card, epic groups with true totals (08c,
"SSO revamp 412"), and start/complete dialogs that quote counts ("6 issues ·
2 unassigned", "Move 7 open issues to … Backlog, 2,140 issues").

Today the page cannot say any of that honestly:

- A sprint section loads **all** its issues in one unbounded read.
- Filters narrow only the backlog list.
- Group by epic groups the backlog rows already loaded, so a group's count
  is "how many of the first 50 happen to be in it".
- The dialogs count from the loaded rows.

## Decision

1. **Every section pages.** A sprint card reads its first 25 issues under
   the filter, with the filtered total and a cursor. More come from a new
   read, `GET /api/sprints/{sprintId}/issues` (the shared filter, cursor,
   take). The backlog card already pages; it keeps its endpoint. Both use
   the Issues page footer: Show N more, page numbers for pages already
   reached (keyset), and on the backlog 25/50/100 per page.
2. **Filters narrow every section.** The filter row narrows the sprint cards
   and the backlog alike. A sprint's header progress stays the sprint's
   whole progress, not the filtered slice, because it describes the sprint.
3. **Progress carries the status split.** `SprintProgressDto` gains counts
   per status category (To Do, In Progress, In Review, Done) and the number
   of open issues nobody is assigned to. Still derived at read time.
4. **Epic groups are counted on the server.** `GET …/backlog?group=EPIC`
   returns the groups with true counts under the filter, and the first page
   of the first 3 groups that have issues. A group shows when it has issues
   under the filter, or its epic is not done (so an open epic is a drop
   target even when empty). No epic comes last. A group's further pages, or
   a closed group's first, come from the same endpoint with `epicId` or the
   new shared filter field `noEpic=true`.
5. **While a filter is on, dragging is off in every section.** Rank is a
   position in the whole list, and hidden rows sit between the visible ones
   (06_backlog BR-8, now applied to sprints too). The row menu and the bulk
   bar still move issues.
6. **Filters and group live in the URL**, like the Board (05_board BR-13).
7. **Dialog counts come from the server**: the progress split and the
   unassigned count above, plus the unfiltered backlog size on the panel.
   The complete dialog's open-issue list reads the new sprint issue read
   with `openOnly=true`.
8. **Start on an empty sprint is not offered in the UI** (Jira does the
   same). The API still accepts it; see SPRINT-1.

## Consequences

- No schema change. One new read, one new filter field (`noEpic`), new
  fields on three DTOs, `group` on the backlog read.
- The panel read is bounded: at most 25 issues per open sprint.
- The view is split into parts before the port (no visible change), so the
  Stitch port lands in reviewable pieces.

## Alternatives considered

- **Keep loading whole sprints.** Rejected: a long-running sprint with a few
  hundred issues makes the Backlog page as slow as its biggest sprint, and
  the Stitch footer would lie about paging.
- **Group by epic on the client** (today). Rejected for the same reason as
  board lanes (ADR-0064): counts must be true.
- **A separate epic-groups endpoint.** Rejected: `group=EPIC` on the
  backlog read mirrors the board and keeps one place that knows what the
  backlog is.
- **Allow reorder while filtered** by dropping between visible neighbours.
  Rejected: it changes positions relative to rows the user cannot see.

## Amendment — 2026-12-29: epic groups come a page at a time (PERF-31)

The grouped read listed every epic in the project, because every open epic is
a group and a drop target even when empty; a plain cap would have hidden
groups people drag into. It now reads the epic groups 50 at a time, keyset by
(`createdAt`, `id`) — the same order — with the group rule moved into the
query (an epic with backlog issues under the filter, or any not-done epic
when unfiltered). The response adds `epicCursor` and `moreEpics`; a request
with `epicCursor` returns the next 50 epic groups only, all closed. Deleted
epic and No epic come with the first page, which the page draws after the
loaded epic groups and a "Show N more epics" row, so the final order is
unchanged. Deleted-epic groups are found by a grouped read of backlog issues
whose epic is no longer a live epic of the project. A group from a later page
opens and accepts drops like any other; an epic not loaded yet stays reachable
through the issue's epic field. Projects with 50 epics or fewer see no change.
06_backlog BR-11.
