# Screen 13 — Issues workspace (cross-project + saved views)

Route `/issues` (sidebar top level). Sources: 22_saved_views.md, ADR-0040, issue-filter.schemas.ts, saved-views components (view-rail, issue-filter-bar, save-view-dialog, cross-project-row).

## Real rules
- Results = projects the viewer can see ∩ view's projectIds (BR-1/3). Views: PRIVATE or SHARED (read-only for others) (BR-4/5).
- Filter keys: projects (≤50), status, openOnly, hasEstimate, sprint, epic, assignee, type, subtask only/exclude, blocked, priority, labels, components, search, custom-field predicates.
- Sort: created / updated / due / priority / key, asc|desc; default Updated ↓ (BR-6).
- Keyset paging, 50 default, max 100 (BR-9) → "Showing 1–50 of 312", Prev/Next (no page numbers), rows 25/50/100.
- Save / Save as appear only when filter differs from loaded view. Name 1–80, unique per owner → 409 "You already have a view with this name" (BR-10).
- Rotted stored filter → empty filter + visible warning (BR-8).
- Row = same issue row as project list + PROJECT column. Headers TYPE · KEY · TITLE · PROJECT · STATUS · PRIORITY · ASSIGNEE · DUE. No story points. Checkbox column (bulk edit module).

## Layout
Rail 64 + view panel 248 (MY VIEWS bounded to 8 + "View all", SHARED WITH ME bounded + "View all", "+ New view") + main.

## States
13 main (view "Open bugs · all projects" with unsaved change → "Save · Save as new"), 13b Save view dialog (incl. duplicate-name error), 13c no results + rotted-view warning.
