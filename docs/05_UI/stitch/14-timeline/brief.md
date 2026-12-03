# Screen 14 — Timeline (project Gantt)
Route `/projects/:id/timeline` (tab after Backlog). Source: 28_timeline.md, ADR-0047.

## Real rules used
Bar = startDate→dueDate; due only = one-day bar (min 30px); no due = unscheduled tray (cap 50). Epic without own dates = outlined roll-up, read-only. Done = struck through. Arrows = BLOCKS links; blocker due > dependent start = red conflict, counted in header (warning only). Sprint bands behind bars. Zoom Day/Week/Month, today line. Cap 200 bars by soonest due + truncation notice. Shared IssueFilter bar. Drag = move/resize (snaps to days, never moves others); click opens issue.

## Sample data (consistent with 10–13)
Today Tue Nov 17 2026. Sprint 24 Nov 10–21 (active), Sprint 25 Nov 24–Dec 5 (planned).
Epic SSO revamp (roll-up Nov 4–28): PL-142 Nov 4–12 (In Progress, overdue), PL-131 Nov 10–14 (In Review), PL-157 due Nov 28 only (one-day).
Epic PL-120 Migrate sessions to Redis (own dates Nov 3–20): PL-145 Nov 16–18, PL-150 Nov 19–22.
PL-151 Nov 5–7 Done (struck). PL-139 Nov 24–30. PL-133 Nov 26–Dec 5.
Arrows: PL-131→PL-142 RED (Nov 14 > Nov 4) — matches "Blocked by PL-131" on 10/11; PL-145→PL-150 grey. Header "1 scheduling conflict".
Unscheduled 12 (show 4 + "View all 12").

## States
14 main (Week); 14b dragging PL-150 (ghost + date tooltip); 14c no BLOCKS links notice + truncation notice (200 of 236).
