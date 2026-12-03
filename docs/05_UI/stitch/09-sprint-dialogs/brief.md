# Screen 09 — Start / Complete sprint dialogs (brief)

Over Backlog (08 v2). Source: `07_sprint.md`, `sprint-controls.tsx`.

## Real rules
- Start (LEAD): requires name, start date, end date, endDate > startDate; goal optional. Only one ACTIVE sprint per project (409).
- Complete (LEAD): every non-Done issue moves to Backlog OR a chosen PLANNED sprint, keeping rank. Completed sprints are frozen.
- No story points (user rule): summaries use issue counts.

## Dialogs (560px, radius 16, white, 24px padding, 24% dark scrim, no gradients except primary button)
- 09a Start Sprint 25: name, goal textarea, start/end date fields + duration chips (1 wk · 2 wks · 3 wks · Custom), summary row "6 issues · 2 unassigned", Cancel + "Start sprint".
- 09b Complete Sprint 24: "11 of 18 issues done" with progress bar + status breakdown (Done 11 · In Review 2 · In Progress 3 · To Do 2), radio "Move 7 open issues to: Backlog / Sprint 25 (planned)", note "Completed sprints can't be reopened.", Cancel + "Complete sprint".
- 09c Start blocked: Start Sprint 26 while Sprint 24 is active → inline alert "Sprint 24 is still active. Complete it before starting another sprint." + end-date validation error "End date must be after start date"; primary disabled.
