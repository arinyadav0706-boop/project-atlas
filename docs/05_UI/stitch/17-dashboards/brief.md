# Screen 17 — Dashboards
Route `/dashboards` (sidebar, everyone). Source: 25_dashboards.md, ADR-0044, ADR-0036 (chart kit). Module scheme: Insights (umber #845C58 accent on the header chip only). Visual style: the colourful Reports v3 look (`ca98072c…`) — white 14px cards, validated palette in charts and icon tiles only.
Shell copied from Reports v3.

## Real rules used (differs from the prompt pack where noted)
- **Three widget types only: STAT, BREAKDOWN, LIST** (BR-6). No line chart, no "Created vs resolved", no donut (prompt pack had both).
- **BREAKDOWN = horizontal bars** by status / priority / type / assignee; max 12 groups + "Other" (BR-6, BR-10).
- **LIST** max 10 rows; scrolls inside its card (BR-10, UI §Grid).
- Max **12 widgets** (BR-7). Width SMALL/MEDIUM/LARGE = 1/2/3 of a 3-column grid; every row the same fixed height (BR-8, UI).
- Every card footer states what it counts and over how many projects, e.g. "type = Bug · not Done · 3 projects" (UI §Widget card).
- Source is either an inline filter or a saved view, never both (BR-4). A widget on someone's private view renders **"Unavailable"**, never unfiltered (BR-5). A corrupt filter shows a warning on that widget only (BR-12).
- Visibility PRIVATE / SHARED; only owner or org admin edits (BR-2). Read-only viewers see no Edit and no Add.
- Edit mode = one toggle: drag grip + pencil per card, delete/rename appear (UI §Edit mode). Add/edit = one dialog: type, title, size, breakdown dimension, source either/or; remove lives in the dialog.
- No deltas/trends on STAT (no history stored) — prompt pack's delta pill dropped.

## Sample data (3 projects: Platform, Mobile App, Billing API)
Rail — MY DASHBOARDS: Platform health (active), My week · SHARED: Leadership weekly (Priya Sharma), QA board (Sarah Chen) · + New dashboard.
Header: "Platform health" · pill "Shared with everyone" · "Owned by you" · Edit toggle.
Widgets (7 of 12):
1. STAT S "Open bugs" 23 — "type = Bug · not Done · 3 projects".
2. STAT S "Due this week" 17 — "due by Sun Nov 22 · not Done · 3 projects".
3. STAT S "Unassigned" 9 — "no assignee · not Done · 3 projects".
4. BREAKDOWN M "Open work by status" — To do 112, In progress 74, In review 31 — "not Done · by status · 3 projects".
5. BREAKDOWN S "By priority" — Highest 9, High 41, Medium 112, Low 55 (= 217, same set as widget 4) — "not Done · by priority · 3 projects".
6. BREAKDOWN M "Open by assignee" — Priya Sharma 9, Rahul Mehta 7, Arin Yadav 6, Sarah Chen 3 (= 25, same as Workload 18) — "saved view: Platform squad work". (v1 totalled 86 from a bugs view holding 23 bugs, and showed "Other" below 12 groups.)
7. LIST S "Oldest open bugs" 8 rows (PL-118, MA-204, BA-77 …) — "type = Bug · oldest first · 3 projects".

## States
- 17 — main (view mode).
- 17b — edit mode: grips + pencils, dashed outlines, one card mid-drag, dashed "+ Add widget" tile, "7 of 12 widgets".
- 17c — add/edit widget dialog (BREAKDOWN by assignee, source = saved view).
- 17d — read-only shared dashboard (Leadership weekly, owned by Priya) with one "Unavailable" widget.
- 17e — empty dashboard.
