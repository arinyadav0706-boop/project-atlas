# Stitch quality bar (auto-approval)

From 2026-12-13 Claude approves screens without manual review. A screen or state is approved only when it passes **every** gate below; one failure means a targeted fix edit, then re-check. Baseline for visual quality is **Reports v3** (`ca98072c…`): later screens must look at least that polished, never plainer.

## Gate 1 — Truth (blocking)
1. Every feature, field, control and label maps to the module doc in `docs/02_Modules/` (and the brief). Nothing invented: no extra widgets, options, metrics, AI, upsells, forecasts.
2. Every number adds up and agrees with other screens' sample data; a person keeps the same org role and project role everywhere (org admins: Arin, Priya, Rahul; Platform: Arin + Priya Lead, Rahul + Sarah + Anil Member, Rohit Viewer) (sprint 24 = 62 pts, 42 done, today Tue Nov 17 2026, same people/keys).
3. Rules from the doc are visible where they matter (limits, caveats, read-only, unavailable, empty).

## Gate 2 — Layout (blocking)
4. Nothing overlaps or clips: no label over a bar/value, no text cut mid-word in titles, no popover hiding the content it explains.
5. Shell identical to approved screens: 64px icon rail that reaches the bottom of the frame, header pattern, tabs where the page has them. Which rail items a person sees is decided by role in `sidebar.tsx` (My team: team managers; Workload: managers + org admins; Admin: org admins); artboards share one drawn rail, the build follows the role rule.
6. Lists bounded (top-N + "View all"/paging); tables have header rows; group headers carry no actions.
7. Frame tall enough to show everything the state is about.

## Gate 3 — Visual polish (blocking)
8. White page, white 14px cards, 1px #E8EAED border, near-zero shadow; pills for controls.
9. Colour from the validated palette only (#2F7EDA, #F76707, #7950F2, #40C057, #E64980, #15AABF) + status colours; colour in charts, icon tiles, pills — never card backgrounds; module accent only on the header chip.
10. Duotone 40px icon tiles for stats; tabular numbers; clear hierarchy (one hero number per card at most).
11. Text contrast: only #0B0D12 / #2E3440 / #5F6672; no grey-on-grey.
12. Rich but calm: gradients only on functional blue (primary button, main series), rounded bars, legends/labels on every chart.

## Gate 4 — Completeness (blocking)
13. Every state the brief lists is drawn (empty, read-only/permission, error/unavailable, dialogs).
14. Every button/link/tab has a designed destination or is an existing approved screen.

## Gate 5 — Motion note (non-blocking, recorded in brief)
15. Each brief carries a short motion spec for the build (enter, hover, state change, reduced-motion).

## Process
- Score each screen; record pass/fail per gate in `manifest.json` (`review` field) with the PNG in the screen folder.
- Fix = one consolidated edit per round, max 3 rounds; if a defect is purely code-level (exact tooltip value, label offset) it may be recorded as a build note instead of another round.
- Superseded screens are hidden with a full-list `update_project` (never partial).
