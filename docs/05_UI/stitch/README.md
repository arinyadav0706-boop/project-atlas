# EAGLES × Stitch — design tracking and build handoff

This folder is the single source of truth for which Stitch design is final for each EAGLES screen.
Stitch is the scratchpad; this folder is the record. Nothing is built from Stitch directly.

- Screen prompts, foundation prompt and locked rules: [PROMPT_PACK.md](PROMPT_PACK.md) (replaces the 13 Nov PDF).
- Design system: [DESIGN.md](../../../DESIGN.md) at the repo root.
- Moved here from the `~/EAGLES` checkout on 2026-12-03 so design and implementation live in the same repo.
  Keep everything as Markdown/JSON in the repo; do not move it to Claude Docs or Artifacts.

## Folder layout

```
docs/05_UI/stitch/
├── README.md          ← this file
├── manifest.json      ← every screen, every Stitch version, its status and what to keep/drop
└── NN-slug/           ← created only when a screen is APPROVED
    ├── final.html     ← Stitch HTML of the approved version (reference markup, Tailwind classes)
    ├── final.png      ← screenshot of the approved version
    ├── states/        ← approved extra states (error, empty, loading, dialog) as html/png
    └── notes.md       ← decisions, deviations from DESIGN.md, components to build/reuse
```

## The loop (one screen at a time)

1. **Generate**: Claude sends the screen prompt (from the Prompt Pack) to Stitch via MCP.
2. **Review**: Claude checks every screen against [QUALITY_BAR.md](QUALITY_BAR.md) and the module doc (since 2026-12-13; before that Arin reviewed).
3. **Revise**: one consolidated edit per round, which creates a new version, `vN`.
4. **Record**: every version is added to `manifest.json` with status `candidate` / `rejected` and a one-line keep/drop note, so good ideas from rejected versions are not lost.
5. **Approve**: Claude approves when every gate passes. Claude downloads `final.html` and `final.png` from Stitch into `NN-slug/`, writes `notes.md`, and sets the status to `approved`.
6. **Next screen.**

Naming in Stitch: `SCREEN NN — Name vN` (states: `SCREEN NN — Name · Error`). Rejected versions may be hidden or deleted in Stitch once recorded here.

## How we build from it (presentation layer only, per ANTIGRAVITY.md)

Stitch HTML is a *visual reference*, not code to paste. It uses its own Tailwind classes and invented markup.
We build in this order:

1. **Tokens first (once)**: map DESIGN.md v2 into `src/app/globals.css` CSS variables and `tailwind.config.ts`
   (colours, module accents, radii 12/16/20/24/28/pill, shadows, Google Sans Flex/Inter).
   Every screen inherits this.
2. **Primitives**: update `src/shared/components/ui/*` (Button pill, Input pill, Card 24px, StatTile, Badge, Tabs,
   SegmentedControl, Drawer 28px, Toast) so they look like the approved screens.
3. **Shell from Home (02)**: `sidebar.tsx`, `top-bar.tsx`, `PageHeader`; then every page inherits it.
4. **Screen by screen**: for each approved folder, Claude Code / Antigravity reads `final.html` + `final.png` +
   `notes.md` and rebuilds the layout with existing feature components and primitives, wired to the existing
   services/APIs. Never touch prisma, services, repositories, API routes or RBAC.
5. **Verify**: compare the running page with `final.png` at 1440 and 1920 wide, then typecheck, lint and run the tests.

Stitch can also export to Figma or code from its Export menu if a designer wants to tweak by hand. This folder
still records which version is final.

## Status board (update on every approval)

| # | Screen | Design (Stitch canvas) | Code | Notes |
|---|---|---|---|---|
| 01 | Sign in | ✅ approved v11 | not started | timesheet bars need a fix when we export it |
| 02 | Home | ✅ approved v14 | not started | ClickUp-style grid, validated palette, duotone KPI icons |
| 03 | Command palette ⌘K | ✅ approved v3 (+03b, 03c) | not started | |
| 04 | Inbox | ✅ approved v2 (+04b, 04c) | not started | grouped notifications, type badges, bell popover, empty state |
| 05 | Projects + Create project | ✅ approved v1 (+05b, 05c v2) | not started | key chip colours from chart palette; create = name, key, description only |
| 06 | Project issues list | ✅ approved v3 (+06b, 06c) | not started | grouped by status, blocked badge, bulk bar |
| 07 | Board | ✅ approved v2 (+07b, 07c) | not started | 4 fixed columns, workflow-aware drag, per-column load more |
| 08 | Backlog + sprint planning | ✅ approved v2 (+08b, 08c) | not started | sprint sections above backlog, paging, group by epic |
| 09 | Start / complete sprint dialogs | ✅ approved v1 (09a, 09b, 09c) | not started | one active sprint, move open issues to sprint or backlog |
| 10 | Issue detail drawer | ✅ approved v3 (+10b, 10c v3, 10d v1) | not started | 640px drawer, Details/Comments/Activity/Time, paged work log |
| 11 | Issue full page (+11b development view all) | ✅ approved v4 (+11b) | not started | bounded sections + view-all routes |
| 12 | Create issue dialog (+12b validation, 12c success) | ✅ approved v3 | not started | real create fields only; estimate LEAD-only; required custom fields |
| 13 | Issues workspace (cross-project + saved views) | ✅ approved v2 (+13b, 13c v2) | not started | view rail bounded, keyset paging, Save/Save as |
| 14 | Timeline | ✅ approved v4 (+14b–14e) | not started | bars, roll-up epics, red conflict arrows, sprint bands, unscheduled tray |
| 15 | Calendar | ✅ approved | not started | all states: 15b, 15c, 15d |
| 16 | Reports | ✅ approved | not started | all states: 16b |
| 17 | Dashboards | 🟡 main approved | not started | left: 17b, 17c, 17d, 17e |
| 18 | Workload | ⬜ in generation | not started | left: 18b, 18c, 18d, 18e |
| 19 | Workload people & projects | ⬜ in generation | not started | left: 19b, 19c, 19d |
| 20 | My team | ⬜ in generation | not started | left: 20b, 20c |
| 21 | My timesheet | ⬜ in generation | not started | left: 21b, 21c, 21d, 21e, 21f, 21g, 21g2, 21h, 21i |
| 22 | Project settings | 🟡 main approved | not started | left: 22b, 22c, 22d, 22e, 22f, 22g, 22h, 22i |
| 23 | Automations + Recurring work | ⬜ in generation | not started | left: 23b, 23c, 23d, 23e, 23f, 23g |
| 24 | Admin: Organization, Users, Teams | 🟡 main approved | not started | left: 24c, 24d, 24e, 24f, 24g |
| 25 | Admin: Custom fields, Code, Flags, Audit | 🟡 main approved | not started | left: 25b, 25c, 25d, 25e, 25f, 25g, 25h |
| 26 | Developer | ⬜ in generation | not started | left: 26b, 26c, 26d, 26e, 26f, 26g |
| 27 | Profile | ⬜ in generation | not started | left: 27b, 27c, 27d, 27e, 27f |
| 28 | System states | 🟡 main approved | not started | left: 28c, 28d, 28e, 28f |

## Workflow (agreed 2026-11-13)
1. **Design in Stitch, one screen at a time.** The Stitch canvas is the source of truth. Every version is logged in `manifest.json` (candidate → rejected or approved).
2. **On approval:** the approved screen stays on the canvas and the others are hidden. Its PNG and notes are saved in `NN-slug/`.
3. **Nothing goes into production code during the design phase.** UI screen design comes first; the timesheets module is already live.
4. **Implementation phase (later):** export each approved screen from Stitch (HTML/code, or Figma) and implement it screen by screen in the presentation layer only (ANTIGRAVITY.md).
5. **Reuse parts:** pieces like the gradient, frosted-glass cards, KPI cards and the timesheet widget become shared components in `src/shared/components/ui` when we implement, so later screens mostly reuse them.

## Colour use (agreed 2026-11-13)
- The product blue gradient (#2F7EDA → #1B5FB8) is used only where blue has a job: primary buttons, active tabs, progress fills, the main chart series, today/selected states.
- No full-width gradient banners on app screens. The big sky gradient belongs to Sign In only.
- Module accents (amber, violet, red, teal) appear only on small details: icon tiles, chips, dots, sparklines.

## Locked rules added 2026-11-15 (apply to every screen)
1. **Lists scale.** Any list or group may hold 1000s of rows. Groups are collapsible and show a bounded page (25 by default) with "Showing 1–25 of 1,000 · Show 25 more · View all →", page controls and a rows-per-page select. No endless scrolling.
2. **Table headers.** Every list/table has a column header row (TYPE · KEY · TITLE · STATUS · PRIORITY · ASSIGNEE · DUE …). No story-points column in lists.
3. **Group headers carry no actions.** No '+ Add issue' on the right of a group header (it collides with the last column); use the '+ Create issue' row at the bottom of the group.
4. **Every growing section is bounded and has a full page** (added 2026-11-19). Development, subtasks, linked issues, attachments, comments, activity and work log show a top-N and a "View all N →" link to a designed full page (e.g. 11b Development view all).
5. **Before showing a screen**: every tab/button/link has a designed destination, and every number on screen adds up.
