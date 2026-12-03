# Screen 08 — Backlog + sprint planning (brief)

Route `/projects/:id/backlog`. Sources: `06_backlog.md`, `07_sprint.md` (ADR-0013/14/15/26).

## Real data / rules
- Backlog = issues with sprintId = null, ordered by one rank; keyset-paginated with total ("Showing 1–25 of 2,140").
- Sprint sections sit ABOVE the backlog: ACTIVE first, then every PLANNED sprint (each droppable). Completed sprints listed in a "Completed sprints" history row.
- Sprint lifecycle PLANNED → ACTIVE → COMPLETED; one ACTIVE per project. LEAD: create, edit (name/goal/dates), start, complete, delete (planned/completed only), reorder planned queue (up/down). MEMBER/LEAD: move issues; VIEWER read-only.
- Progress derived from status (done vs total issues). No story points shown (user rule).
- Group by: None | Epic (epic sections + "No epic"). Filters same as Board.
- Inline "+ Create issue" at the bottom of the backlog creates a TASK. Bulk move (multi-select → Move to sprint / Backlog).

## Design opinion
- Shell/header/tabs (Backlog active)/one-line filter row = 06 v3; right of filter row: "Group: None", "+ Create sprint" (outlined).
- Card per sprint: title row "Sprint 24" + Active pill + dates "9–18 Nov · 3 days left" + goal; right: progress "11 of 18 done" + thin stacked bar (To Do/In Progress/In Review/Done colours) + "Complete sprint" (outlined) + ⋯. Column header row (TYPE · KEY · TITLE · STATUS · PRIORITY · ASSIGNEE · DUE) then rows; collapsible; per-section paging footer.
- Planned sprint "Sprint 25" with "Start sprint" (solid blue), up/down queue arrows in ⋯; one planned sprint empty → dashed drop zone "Drag issues here to plan Sprint 26".
- Backlog card: "Backlog 2,140 issues", header row, 5 rows, "+ Create issue", paging footer "Showing 1–5 of 2,140 · Show 25 more · View all → · 25 ▾ · ‹ 1 2 3 … 86 ›".
- Collapsed row "Completed sprints (23)" at bottom.
- No buttons in group/section header rows other than the sprint's own lifecycle controls (those are card titles, not table group headers).

## States
- 08b: 3 backlog rows selected + bulk bar "3 selected · Move to sprint ▾ · Assignee ▾ · Priority ▾ · Delete · ✕", and one row mid-drag into Sprint 25 with blue insertion line.
- 08c: Group by Epic view of the backlog (epic sections with violet chips + counts, "No epic").
