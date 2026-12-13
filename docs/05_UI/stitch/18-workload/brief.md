# Screen 18 — Workload overview
Route `/workload` (sidebar "Workload", shown to team managers and org admins; the boundary is server-side, BR-8). Source: 21_workload.md v2.0, ADR-0034 (+ working-week amendment), ADR-0035, ADR-0032, ADR-0036, 12_Metrics §1–2. Module scheme: People & time (teal #1A9C95 accent on the header chip only, tint #E6F5F4). Visual style: the colourful Reports v3 look (`ca98072c…`) — white 14px cards, validated palette in charts and icon tiles only.
Shell copied from Reports v3. Viewer: Rohit Mehra (team manager, org Member).
Band colours, identical in every chart, pill, tile and heading (doc §5): Overloaded coral #E8706E · Balanced #2F7EDA · Has room #40C057 · No open work #C9CDD3 (label #5F6672). Teal is not a band colour.

## Real rules used (differs from the prompt pack where noted)
- **Read-only instrument.** No reassign, drag or edit anywhere; people link to 19, issues to 11 (where reassigning happens).
- Load = remaining effort `max(estimate − logged, 0)` on open (not Done) issues, across **every** project; no project filter (BR-1–3).
- Weeks = remaining ÷ org week (8h × 5 d = 40h). Bands: No open work (0 issues) · Has room < 0.5 wk · Balanced 0.5–2 wk · Overloaded > 2 wk (BR-5/6). Prompt pack's "near limit" amber band and >3/>5-week thresholds do not exist.
- Header: chip + "Workload", subtitle "Unfinished work queued against each person, across every project." Controls row: team picker (alphabetical, "Platform squad · 5 people") + segmented **By person | By week**. Opens on the largest team in scope, not the first alphabetically (BR-12). **No horizon 2w/4w/8w, no Export, no date chips** (prompt pack had all three).
- 4 KPI tiles: **People · Open issues · Work remaining · Overloaded** (coral only when > 0). **No deltas, no sparklines** (UI-4). Prompt pack's "Team capacity 640h", "Committed 92%" and "Has room" tiles dropped — no capacity/committed metric exists (team forecast blocked on WL-1).
- Estimate-coverage banner, only when unestimated > 0: "6 of these 25 open issues have no estimate, so the figures below understate the real load." + "View unestimated →" (`/issues?hasEstimate=false&openOnly=true`, screen 13). Info tint, not amber.
- 3-column grid. Left: **Team mix** (donut by **band**, not work type; team size in the hole; DOM legend label · count · %), **People at a glance** (4 band tiles, each printing its threshold — not 3 bands with avatar stacks), **Overloaded**, **Has room** (≤ 5 rows: avatar, name, weeks pill, chevron → `/workload/people?teamId=…&person=…`; "View all N" only past 5; empty = one compact line). Right (2 cols): **Weeks queued per person**, **Project balance**. No full lists on this page.
- Weeks queued: horizontal bars on a shared zero-based week axis, most loaded on top, band-coloured, dashed reference lines at **0.5** and **2**, caption "remaining · N issues"; names only on the axis (no avatars); idle people excluded with "1 with no open work not shown" in the card header.
- Project balance (BR-16): ranked by **remaining** (not "committed hours"); bar segmented **by person, coloured by that person's band**; "N people · N issues"; "~N wk per person" with the card note "even split among people already on it — a spread, not a forecast". Max 5 rows, header pill = true count, link always present ("View project detail →", or "View all N projects →" past 5) → `/workload/projects?teamId=…`.
- By week (ADR-0035): Overdue (only if non-empty) · 4 real-dated week columns ("this week" marked) · Later (only if non-empty) · Unscheduled (always). Cells = hours **and** % of 40h on a single-hue blue opacity ramp; > 100% adds a ring + coral text. `S` = placed from sprint dates, with legend. Unscheduled shows hours only. Sticky first column, scroll inside the card. Footnote: "demand by due date, not a plan". Fixed 4 weeks (8 weeks rejected in ADR-0035).
- Basis footnote under By person: "Based on a 8h × 5 days = 40h week. Two of those weeks queued counts as overloaded. An admin can change it in Admin → Organization."

## Sample data (Rohit's scope: Platform squad · 5 people, Platform QA pod · 0 people)
| Person | Open (unest.) | Remaining | Weeks | Band | By project |
|---|---|---|---|---|---|
| Priya Sharma | 9 (2) | 104h | 2.6 | Overloaded | PL 64h · BA 40h |
| Rahul Mehta | 7 (1) | 88h | 2.2 | Overloaded | PL 54h · MA 34h |
| Arin Yadav | 6 (2) | 48h | 1.2 | Balanced | PL 28h · DS 20h · AN 0h |
| Sarah Chen | 3 (1) | 12h | 0.3 | Has room | DS 12h · MA 0h |
| Anil Kumar | 0 | — | — | No open work | — |
- Tiles: People 5 · Open issues 25 (9+7+6+3+0) · Work remaining 252h (104+88+48+12) · Overloaded 2. Unestimated 6 (2+1+2+1).
- Team mix 5: Overloaded 2 (40%), Balanced 1 (20%), Has room 1 (20%), No open work 1 (20%). Glance tiles 2 / 1 / 1 / 1.
- Overloaded list: Priya 2.6 wk, Rahul 2.2 wk. Has room: Sarah 0.3 wk. Chart: 4 bars (104h · 9 issues, 88h · 7, 48h · 6, 12h · 3); axis 0–3 wk.
- Project balance (5 of 5, sum 252h / 25 issues / 6 unest.): Platform PL 146h (Priya 64 + Rahul 54 + Arin 28) · 3 people · 12 issues · ~1.2 wk/person (146÷3÷40); Billing API BA 40h (Priya) · 1 · 4 · ~1.0; Mobile App MA 34h (Rahul 34 + Sarah 0) · 2 · 4 · ~0.4; Design System DS 32h (Arin 20 + Sarah 12) · 2 · 4 · ~0.4; Analytics AN — (Arin, 1 unestimated issue) · 1 · 1 · ~0 — still listed (AC 20).
- By week (weeks Nov 16–20 this week, Nov 23–27, Nov 30–Dec 4, Dec 7–11), each row sums to its remaining (BR-14):
  Priya Overdue 8h (20%) · 44h (110%, ring) · 30h (75%) · 10h (25%) · — · Later 4h (10%) · Unsched 8h = 104 ·
  Rahul — · 20h S (50%) · 36h (90%) · 16h (40%) · 6h (15%) · — · 10h = 88 ·
  Arin 6h (15%) · 12h S (30%) · 8h (20%) · 4h (10%) · — · — · 18h = 48 ·
  Sarah — · 4h (10%) · 8h (20%) · — · — · — · — = 12 · Anil all —. Column totals 14+80+82+30+6+4+36 = 252h. `S` cells = no due date, in Sprint 24 (Nov 10–21).

## States
- 18 — main, By person (Platform squad).
- 18b — By week grid (same team, data above).
- 18c — team picker set to Platform QA pod: tiles People 0 · Open issues 0 · Work remaining — · Overloaded 0 (neutral), no banner, empty card "This team has no members yet — Add people to the team in Admin → Teams and their load will appear here."
- 18d — no scope (e.g. Sarah Chen via direct URL): header only, no picker or tiles, empty card "You don't manage a team yet — An admin can assign you as a team manager, and this page will show that team's load."
- 18e — illustrative edge, nobody has open work: tiles 5 · 0 · — · 0; Team mix 100% No open work; chart header "5 with no open work not shown"; Project balance "No open work — Nobody on this team has an open issue in any project."; Overloaded "Nobody is over two weeks queued."; Has room "Nobody has spare capacity right now." (compact one-liners).

## Motion spec (for the build; Stitch is static)
- First paint: cards fade + rise 8px, staggered 60ms; bars grow from zero 500ms staggered 40ms; donut sweeps clockwise 700ms; project segments fill left→right 400ms; ease-out cubic-bezier(.2,.8,.2,1).
- Numbers count up only when their value changes (locked rule) — e.g. after switching team, not on every load.
- Team switch: charts morph 300ms from old to new values; By person ↔ By week crossfades 200ms. Hover: bar/segment tooltip (name, hours, weeks), others dim to 60%.
- `prefers-reduced-motion`: instant render, no grow/sweep/morph.
