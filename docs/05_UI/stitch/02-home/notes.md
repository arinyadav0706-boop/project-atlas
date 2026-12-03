# 02 — Home · v4 candidate (built in code, 2026-11-13)

Why v4: the three Stitch Home versions (23e0fabb…, 2aa67367…, fc3d4b6d…) shared the same problems —
- one flat navy/blue for everything, so the 5 KPI cards looked identical and nothing stood out;
- small corner radii (~8–12px) instead of the 24px card radius in DESIGN.md;
- issue keys ("EAG-↵1423") and status chips ("In↵Progress") wrapping, titles cut off;
- faded secondary text (below 4.5:1), left-border "bars" on cards, big empty gaps.

v4 fixes:
- Hero band reuses the Sign In gradient, so it looks like the same product; KPI cards float on its lower edge.
- Each KPI has its own colour: blue (open), amber (due), violet (review), red (blocked), teal (done). Colour only appears on icon tiles, delta pills and sparklines (the 90/8/2 rule).
- Chart series use the checked palette: actual #276ECA, Sprint 23 #C97A2C, ideal grey. Stories/tasks/bugs are blue/violet/red.
- All cards are 24px radius with a soft shadow and no borders; wells are 20px, inner tiles 18px, and controls are pills.
- Table columns have fixed widths, keys and chips never wrap, and long titles truncate.
- Timesheet matches the approved Sign In widget.

Files: home-v4.tsx (React reference, Tailwind + inline tokens), v4-candidate.html (self-contained render), v4-candidate.png (1440 full page).
To build: split into src/features/home/components/* using shared primitives (Card, Pill, KpiTile) once approved.

---
# APPROVED: Home v14 (14 Nov 2026)
Stitch screen `e1255ec9e3d34cd6ba372ebe3c44bee7`. final.png is the full page (2560×4086).
v14 is v13 with custom duotone KPI icons (source in kpi-icons.html): open issues = inbox (blue), due = calendar (orange), in progress = progress pie (violet), blocked = stop octagon (pink), completed = check rosette with gold spark (green). Each sits on a 40px tile, radius 12, with a gradient tint.
