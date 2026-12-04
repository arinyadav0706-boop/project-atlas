# Screen 16 — Project reports
Route `/projects/:id/reports` (tab after Calendar). Source: 11_reports.md, ADR-0020 (registry), ADR-0036 (ECharts builders), ADR-0037 (burndown), 12_Metrics/01_Metric_Definitions.md. Module scheme: Insights (umber #845C58, tint #F5EEED) — chrome stays grey so charts carry colour.
Shell copied from Calendar v1 (`4e9653fd…`).

## Real rules used (differs from the prompt pack where noted)
- Four reports only: **Sprint burndown**, **Velocity**, **Status breakdown**, **Cycle time** (BR-1…4).
- **No date-range picker and no Export** — custom ranges and CSV export are Future Scope (prompt pack had both).
- **Burndown** (BR-4): the only interactive card — sprint picker + Points / Issues / Hours toggle. Remaining vs straight ideal, today marker. Under it: the cohort caveat ("Uses the sprint's issues now — issues added or removed mid-sprint are not reflected.") and the two counters (`unsized`, `untrackedDone`). A not-started sprint shows a reason, never a flat line.
- **Velocity** (BR-1): completed points per COMPLETED sprint, most recent ~8, chronological. No committed/say-do bar (deferred). Average line is drawn from the bars shown.
- **Status breakdown** (BR-2): donut over every live issue, Done included, ordered by workflow; counts sum to the project total. **No "Blocked" slice** — blocked is a link, not a status (prompt pack had it).
- **Cycle time** (BR-3): one stat card — **average** In Progress → Done over the trailing 30 days with "based on N issues"; no delta pill (not specified). Not a chart.
- Every chart: axis, gridlines, legend/labels, and a basis line.

## Sample data (consistent with 02/07/14/15)
Today Tue Nov 17 2026. Sprint 24 Nov 10–21 (active), 62 pts.
- Burndown Sprint 24 (Points): 62 on Nov 10 → 20 remaining on Nov 17 (42 done, matches Home/Board). Ideal 62 → 0 by Nov 21. Counters: "2 unsized · 1 Done without a recorded transition".
- Velocity, Sprints 18–23: 48, 52, 55, 51, 58, 60 pts → avg 54. Basis: "6 completed sprints".
- Status breakdown, 148 issues: To do 46 (31%), In progress 38 (26%), In review 14 (9%), Done 50 (34%).
- Cycle time: 3.4 days average, based on 37 issues done in the last 30 days.

## States
- 16 — main.
- 16b — new project: velocity "No completed sprints yet — velocity appears after your first sprint", burndown "Sprint 1 hasn't started — the burndown begins on its start date", cycle time "Not enough data — no issues reached Done in the last 30 days", status donut with real counts (never fake zeros).
