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

## v3 visual direction (2026-12-13, Arin: "too basic — beautiful, professional, colourful, animated")
Same four reports and the same real data; only the presentation gets richer. Nothing new is computed except facts already in these reports.
- **KPI strip on top (4 tiles, duotone 40px icon tiles as on Home v14)** — every number comes from the reports below:
  Sprint 24 progress **68%** (42 / 62 pts, from burndown) · Average velocity **54 pts** (6 sprints) · Cycle time **3.4 days** (37 issues) · Open issues **98** of 148 (from status breakdown).
- **Colour:** the validated chart palette in order (#2F7EDA, #F76707, #7950F2, #40C057, #E64980, #15AABF); KPI tiles each take one palette colour as a 12% tint + solid glyph. Cards stay white with 14px radius; colour lives in charts, icons and deltas, never in card backgrounds.
- **Burndown:** blue gradient area under Remaining, dashed Ideal, today marker pill, end-of-sprint projection shown only as the ideal (no invented forecast). Small "68% done" ring in the card header.
- **Velocity:** gradient bars (#2F7EDA → #6AA5EB), latest sprint full colour, earlier sprints 70% opacity, avg line with label, value labels.
- **Status breakdown:** thick donut with rounded segment ends + a 100%-stacked horizontal bar under the legend for the same counts.
- **Cycle time:** big number with an umber accent ring and the sample size; still a stat, not a chart.

## Motion spec (for the build; Stitch is static)
- On first paint: cards fade+rise 8px, staggered 60ms; line draws left→right 700ms; bars grow from baseline 500ms staggered 40ms; donut sweeps clockwise 700ms; all ease-out (cubic-bezier(.2,.8,.2,1)).
- Numbers count up only when their value changes (locked rule) — not on every load.
- Hover: tooltip with exact value; hovered bar/segment lifts, others dim to 60%.
- Switching Points/Issues/Hours or sprint: chart morphs 300ms, no full reload.
- `prefers-reduced-motion`: no draw/grow/sweep; instant render.
