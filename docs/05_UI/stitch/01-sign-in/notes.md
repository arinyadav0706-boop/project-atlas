# 01 — Sign In · APPROVED (Stitch v11, 2026-11-13)

Stitch screen: `3de45a991e41460c9ed4b0efa3ec3b7a` (project 14319523404461837560)
Stitch HTML file: `projects/14319523404461837560/files/4d4c03ca68fb48f78e133f568c1f99e3`

| File | What |
|---|---|
| final-stitch.png | Stitch render of v11 (2560×2048) |
| final-built.png | Our React build at 1440×1024 (source of truth) |
| final.html | Self-contained render of the React build |

Not implemented yet (design phase). Implement later from the Stitch export.

## Specs
- Layout: 60% gradient brand panel / 40% pure-white auth panel (card max-w 440, radius 28).
- Gradient: 19 stops, dark hold to 32% (behind white text) then 15-shade fade to #F2F9FF — see `HERO_GRADIENT`.
- Glass (inline on every widget): 84% white + 135° sheen, blur(22px) saturate(160%), 1px white/70 border, inset highlight + two navy-tinted shadows — see `GLASS`.
- Widgets (absolute, 640×500 zone, tilts −2°…+2.5°, float 6–8px, off under prefers-reduced-motion): Done this sprint · Needs attention · Sprint 24 card (70%, 336px) · Timesheet (202px, tall 12px pill bars, navy "3h 30m so far" over Friday) · EAG-1423 card · Platform team chip.
- Fix vs Stitch: Stitch rendered timesheet bars ~30px tall; build uses 80–110px bars, colour-dot Billable/Non-billable rows, no stray "·".
- Controls: all pills (9999px), height 44, Eagle Blue #276ECA primary, focus ring #276ECA/20.
