# ADR-0069: The Stitch 13 Issues workspace — view panel, view counts, people picker

**Status:** Accepted (2026-12-16, under the approved plan: module 10 and §8 "extra sorting")
**Date:** 2026-12-16
**Deciders:** Founders (Stitch 13, 13b and 13c approved 2026-11-20; plan module 10 lists the data below)
**Amends:** ADR-0040 (saved views), the Phase 0 gate decision that replaced the view rail with a toolbar switcher

## Context

`/issues` is the cross-project list with saved views (22_saved_views, ADR-0040).
It still has the pre-Stitch layout: a toolbar dropdown of views, one "Save view"
button, a table with the type merged into the key and no project column, and
numbered pages.

The approved Stitch 13 brings back a **view panel** beside the list: All issues
with a count, MY VIEWS and SHARED WITH ME with a count per view, "View all", and
"+ New view". The header carries the view's name, Private or Shared, "Unsaved
changes", and Discard · Save as new · Save. 13b is the save dialog; 13c the empty
result and the broken-view warning.

The panel was removed in Phase 0 on purpose (`06_Issues_Gate_Report.md`): it sat
beside the old **240px** sidebar, two rails to reach a short list. The Stitch
shell (step 1) replaced that sidebar with a **64px** icon rail, so the panel now
costs what the old sidebar alone cost, and the design shows it at 1280.

Four things the design shows have no data today:

1. **A count per view** and for All issues. Only the list itself is counted.
2. **An icon per view.** There is no icon field.
3. **An Assignee picker.** The bar offers Me and Unassigned; anyone else arrives
   by link as "One person" (UI-42). There is no list of people the viewer may
   pick.
4. **Sort by key, descending.** `SavedViewSort` has `KEY_ASC` only.

And one defect is due here: one bad value in an `/issues` link drops every
filter without a word (UI-44).

## Decision

### 1. The view panel returns, at `xl` (1280px) and wider

- 232px wide (the Stitch code; the brief's 248 includes its padding), between
  the shell rail and the list. Below `xl` it is hidden and the existing view
  dropdown stands in: at 1024 the panel left the table too narrow, and a phone
  never shows two columns.
- **All issues**, then **My views** (at most 8) and **Shared with me** (at most
  5, each with its owner's name and avatar). Either list, when longer, ends in
  "View all N views →", which opens a dialog listing every view the caller may
  see, with delete for the ones they may edit.
- **+ New view** opens the save dialog for the current filter.
- The active view is marked. A view whose stored filter is broken (BR-8) shows
  "—" instead of a count.

### 2. Counts are capped, and only for what the panel shows

- Each count uses the **same filter builder and the same scope** as the list
  (BR-9a), so a view's number and its list never disagree, and the same cap:
  10,000, shown as "10,000+".
- Counted: All issues, and the views the panel actually shows (at most 13
  counts). The "View all" dialog shows no counts.
- Worked out on the server when the page renders, in parallel, inside a
  Suspense boundary so the list does not wait for the panel. **No new API
  route**: the page calls the service, as Home does. A saved view, rename or
  delete refreshes the route, which recounts.

### 3. A view's icon comes from its filter

No icon field. The icon is chosen from the stored filter, first match wins:
Bug type only → `bug_report`; a due filter → `calendar_today`; blocked →
`block`; no estimate → `hourglass_empty`; assigned to me → `person`; anything
else → `filter_list`. Shared views show their owner's avatar instead, as in
the design. Picking an icon by hand is future scope.

### 4. The Assignee picker lists the people the viewer may see

- People who are active members of at least one project in the viewer's scope
  (BR-1/2); for an org admin, every active person in the org. Bounded by the
  organisation's size (500), sorted by name, searchable in the menu.
- Read by the service and passed to the page. No new API route.
- "Me" and "Unassigned" stay at the top. A person picked by link who is not in
  the list still shows, by name if the list knows them, else as "One person".
- **Due days** (UI-42): "More filters" gains From and To date fields beside
  Overdue, Due this week and No due date.

### 5. One bad value drops only itself (UI-44)

The page parses the query string key by key. A value that fails is left out and
the page says so: "Part of this link wasn't understood and was left out:
priority." The API keeps refusing a bad value with a 422; only the page is
forgiving, because a person can fix a link they can see but not one that opened
empty.

### 6. Sort by key, descending (migration)

`KEY_DESC` is added to `SavedViewSort`, the shared sort list and the OpenAPI
enum. Keys still sort as text, so `PL-99` comes after `PL-142`; fixing that
needs an issue number column and is logged as SV-3.

### 7. The header, the sort pill and paging follow the design

- Title is the view's name ("All issues" with none). Private or Shared chip.
  "Unsaved changes" when the filter or sort differs from the view.
- **Save** writes the change into the view straight away, for its owner or an
  org admin (BR-5); it is not offered to anyone else. **Save as new** opens the
  dialog. **Discard** returns to the view's filter and sort. With no view
  loaded, a changed filter offers "Save view", which opens the dialog.
- ⋯ on a view the caller may edit: Rename, Sharing (both in the dialog) and
  Delete (confirm).
- Sort moves to a **Sort** pill in the filter row. The column headers no longer
  sort.
- Paging is **Previous / Next** with "Showing 1–50 of 312" and Rows per page,
  no page numbers (the brief: keyset paging cannot jump). The count is the
  capped one, so past the cap it reads "of 10,000+".

### 8. The table

Checkbox · Type · Key · Title (+ "Blocked" chip) · Project (key chip and name) ·
Status pill · Priority (icon and word) · Assignee · Due. The Updated column goes
(the design has none; the sort still offers it). No story points. Parts are the
Stitch 06 ones (`TypeIcon`, `PriorityMark`, the status pill, `ProjectKeyChip`).
A row opens the issue page; the drawer stays on project pages (UI-61).

## Consequences

- Opening `/issues` runs up to 14 capped counts besides the list. Each is an
  indexed count with `take` at the cap (BR-9a); they run in parallel and do not
  hold up the list. If that proves slow at 500 people, counts can move to the
  client after first paint (logged as SV-2). Measured 2026-12-30 at 500k issues: 14
  counts take 76–94 ms (132–173 ms before ADR-0104), off the list's path;
  SV-2 closed with no change.
- Removing the numbered pages changes several browser tests; they move to
  Previous and Next.
- One migration: an enum value. Nothing to backfill.

## Alternatives considered

- **Keep the dropdown and skip the panel.** Rejected: the panel is the approved
  design, and the reason it was removed no longer applies.
- **A counts API called by the browser.** More moving parts for the same
  numbers; kept as the fallback if server counts prove slow.
- **An icon column on `saved_views`.** A migration and a picker for decoration;
  the filter already says what the view is.
