# Screen 07 — Board (brief)

Route `/projects/:id/board`. Source: `docs/02_Modules/05_board.md`.

## Real data / rules
- 4 fixed columns To Do / In Progress / In Review / Done, ordered by rank. No WIP limits, no custom columns, no swimlanes in V1 (don't invent).
- Filters: assignee, type, priority live; sprint/epic/labels accepted. Same filter row as Screen 06.
- Drag = status change with workflow validation (TODO→DONE illegal → card animates back). Show allowed/blocked drop targets while dragging.
- Columns are bounded server-side → per-column "Load more" (locked LISTS SCALE rule).
- VIEWER: read-only, no drag.

## Design opinion
- Shell + project header + tabs identical to 06 v3 (Board tab active). Filter row identical (one line).
- Columns = light wells #F8F9FA, radius 12, 1px #E8EAED, header: status pill + count (no actions on header — locked rule), "+ Create issue" at column bottom.
- Cards white radius 10, 1px #E8EAED: type icon + mono key, 2-line title, labels/epic chips, footer: priority icon, due (coral if overdue), subtasks n/m, assignee avatar. Blocked badge when blocked. No story points.
- Column footer: "Showing 20 of 1,248 · Load 20 more".
- One card mid-drag (lifted, shadow, 2° tilt) over In Progress (blue dashed drop slot); Done column dimmed with "Can't move To Do → Done" hint.

## States
- 07b Viewer read-only (banner "You have view access", no grips).
- 07c Empty board under filter: "No issues on this board" + Create issue.
