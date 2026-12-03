# Screen 06 — Project home: issues list (brief)

Route `/projects/:id/issues`. Data: `src/features/issues/validation/*.ts`, `docs/02_Modules/04_issues.md`, 22 saved views, 26 subtasks, 27 dependencies, 17 labels, 18 components, 24 custom fields.

## Real data
- Types EPIC, STORY, TASK, BUG, SUBTASK. Status TODO, IN_PROGRESS, IN_REVIEW, DONE (no "Blocked" status: blocked = has open "blocked by" dependency, shown as a badge).
- Priority LOWEST, LOW, MEDIUM, HIGH, HIGHEST. Epic = parent (one level). Subtasks counted. Labels, components, sprint, assignee, story points, due date.
- Filter ops eq/contains/gt/lt/any_of/is_empty; subtask only/exclude.

## Design opinion
- Shell = Home v14 (eagle rail, Projects active). Project header: PL chip + "Platform" + golden star + member stack; ClickUp-style view switcher (Issues active · Board · Backlog · Timeline · Calendar · Reports · Settings) as underline tabs; right: "+ Create issue" gradient.
- One filter row of pill chips: search, Type, Status, Assignee facepile, Priority, Labels, Epic, Sprint, + Filter, Clear; right: Group by Status, Sort, density, columns.
- One card with the list grouped by status (collapsible headers with status pill + count). 44px rows: checkbox, type icon, JetBrains Mono key, title, label chips, epic chip (violet tint), subtask "2/5", "Blocked by 1" coral badge, assignee avatar, priority icon+word, points, due (coral if overdue). Inline "+ Add issue" row per group.
- Status pill colours = locked tokens. Type icons: Epic violet #7950F2, Story green #40C057, Task blue #2F7EDA, Bug coral #E64980, Subtask cyan #15AABF.
- No accent bars, white page, 14px cards.

## States
- 06b: 3 rows selected → bulk bar (white card, shadow, bottom-centred inside page, not a footer): "3 selected · Status · Assignee · Priority · Sprint · Delete · ✕".
- 06c: filtered empty "No issues match these filters" + Clear filters.
