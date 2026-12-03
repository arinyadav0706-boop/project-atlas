---
version: alpha
name: EAGLES — Calm Analytics v2 (very rounded)
description: >-
  Design system for EAGLES (Enterprise Agile Governance, Lifecycle & Execution
  System), a self-hosted enterprise work-management platform: projects, issues,
  boards, backlogs, sprints, workload, timesheets, dashboards. Light-first,
  near-monochrome cool-slate UI with one trustworthy blue, a periwinkle
  "insight" accent and strictly reserved status colours. Visual direction:
  premium B2B analytics dashboard (white cards on a pale slate canvas, KPI
  strips, soft gradient line charts, hairline borders) with Apple-grade
  restraint and Google-grade density.
colors:
  # ── Neutrals: cool slate ramp (the 90%) ──────────────────────────────
  canvas: "#F3F5F8"            # page body behind cards
  surface: "#FFFFFF"           # cards, sidebar, top bar, drawers
  surface-subtle: "#F9FAFB"    # table header, hover row, input fill
  well: "#EDEFF3"              # recessed areas: kanban columns, sprint drop zones, segmented-control track
  border-subtle: "#ECEEF1"     # row dividers inside cards
  border: "#E3E5E9"            # card hairline, input border
  border-strong: "#D2D6DB"     # hovered input, focused-row outline, chart axis
  disabled: "#C6D1D7"
  placeholder: "#9FA0B5"       # placeholder & decorative icons only — never body text
  ink-muted: "#6B6D7C"         # captions, axis labels, metadata (5.1:1 on white)
  ink-secondary: "#555663"     # secondary text, inactive nav (7.3:1)
  ink: "#16181D"               # primary text & numbers (17.8:1)
  ink-inverse: "#FFFFFF"
  # ── Brand blue ───────────────────────────────────────────────────────
  brand: "#2F7EDA"             # Eagle Blue: logo, chart series 1, focus ring, active-nav indicator
  primary: "#276ECA"           # action fill & link text (5.0:1 with white — AA)
  primary-hover: "#2163B6"
  primary-pressed: "#1E57A3"
  primary-container: "#EAF2FC" # active nav item, selected row, primary tint chips
  sky: "#40AAF8"               # secondary data series, info dots, gradient stop
  ice: "#8BCAF9"               # area-fill tint, sparkline fills, skeleton shimmer accent
  # ── Insight / AI accent (analogous to blue) ─────────────────────────
  insight: "#637AD5"
  insight-text: "#4B5FBF"
  insight-container: "#EEF0FB"
  # ── Status (reserved — never used as decoration or as a chart series) ─
  success: "#1F9D63"
  success-text: "#16794B"
  success-container: "#E7F5EE"
  warning: "#E59A2F"
  warning-text: "#9A5B0B"
  warning-container: "#FDF3E3"
  danger: "#E8706E"            # coral: dots, bars, blocked markers, over-capacity cells
  danger-text: "#C2413F"       # destructive button fill & error text (5.1:1)
  danger-container: "#FDEDEC"
  info-text: "#1679C2"
  clay: "#845C58"              # warm umber: archived/locked/approved-history accents, rare
  # ── Categorical chart order (validated: CVD ΔE ≥ 8, light & dark) ────
  chart-1: "#276ECA"           # blue
  chart-2: "#C97A2C"           # ochre
  chart-3: "#7A5CD6"           # violet
  chart-4: "#1A9C95"           # teal
  chart-5: "#B5534F"           # clay-red
  chart-6: "#4FA3E8"           # sky (below 3:1 — always direct-labelled)
  chart-neutral: "#D2D6DB"     # "everything else" bars, comparison series, Other
  # ── Module accents (page icon chip, module sidebar icon, empty-state art, one highlight) ─
  module-welcome: "#1297FD"
  module-welcome-tint: "#E6F4FE"
  module-overview: "#2F7EDA"
  module-overview-tint: "#EAF2FC"
  module-work: "#40AAF8"
  module-work-glyph: "#1679C2"
  module-work-tint: "#E6F4FE"
  module-plan: "#7A5CD6"
  module-plan-tint: "#F1EDFB"
  module-insights: "#845C58"
  module-insights-tint: "#F5EEED"
  module-people: "#1A9C95"
  module-people-tint: "#E6F5F4"
  module-platform: "#637AD5"
  module-platform-tint: "#EEF0FB"
  module-admin: "#5E5A73"
  module-admin-tint: "#F1F0F4"
  module-personal: "#353536"
  module-personal-tint: "#EBEDF1"
  heat-1: "#EEECEC"
  heat-2: "#D7D6D7"
  heat-3: "#B6B5B5"
  # ── Dark mode (opt-in, secondary) ────────────────────────────────────
  dark-canvas: "#0F1115"
  dark-surface: "#14161B"
  dark-surface-raised: "#1C1F26"
  dark-border: "#272B34"
  dark-ink: "#ECEEF2"
  dark-ink-secondary: "#A9ADBA"
  dark-ink-muted: "#8A8F9E"
  dark-primary: "#5B9BEB"
typography:
  display-kpi:
    fontFamily: Google Sans Flex
    fontSize: 30px
    fontWeight: 600
    lineHeight: 36px
    letterSpacing: -0.02em
    fontFeature: '"tnum" 1, "cv11" 1'
  headline:
    fontFamily: Google Sans Flex
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.015em
  title:
    fontFamily: Google Sans Flex
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.01em
  stat-value:
    fontFamily: Google Sans Flex
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.015em
    fontFeature: '"tnum" 1'
  body:
    fontFamily: Google Sans Flex
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
  body-strong:
    fontFamily: Google Sans Flex
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
  body-sm:
    fontFamily: Google Sans Flex
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
  label:
    fontFamily: Google Sans Flex
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
  caption:
    fontFamily: Google Sans Flex
    fontSize: 11px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.06em
  mono-key:
    fontFamily: JetBrains Mono
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
rounded:
  xs: 9999px   # badges, chips, status pills
  sm: 9999px   # buttons, inputs, search, nav items, tabs, segmented controls
  tip: 12px    # tooltips
  md: 16px     # board cards, list cards, menus, popovers, widget previews
  well: 20px   # wells, board columns, inner panels, chart insets
  lg: 24px     # cards, panels, KPI tiles
  xl: 28px     # dialogs, drawers (leading corners), command palette, toasts
  full: 9999px # avatars, toggles, progress bars, dots
spacing:
  "0.5": 2px
  "1": 4px
  "2": 8px
  "3": 12px
  "4": 16px
  "5": 20px
  "6": 24px
  "8": 32px
  "10": 40px
  sidebar-expanded: 248px
  sidebar-collapsed: 64px
  topbar-height: 64px
  page-gutter: 24px
  card-gap: 16px
  card-padding: 24px
  row-comfortable: 44px
  row-compact: 32px
components:
  app-canvas:
    backgroundColor: "{colors.canvas}"
  sidebar:
    backgroundColor: "{colors.surface}"
    width: 248px
  sidebar-item:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-secondary}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.sm}"
    height: 40px
    padding: 0 14px
  sidebar-item-hover:
    backgroundColor: "{colors.surface-subtle}"
    textColor: "{colors.ink}"
  sidebar-item-active:
    backgroundColor: "{colors.primary-container}"
    textColor: "{colors.primary}"
  sidebar-section-label:
    textColor: "{colors.ink-muted}"
    typography: "{typography.caption}"
  topbar:
    backgroundColor: "{colors.surface}"
    height: 64px
  search-omnibox:
    backgroundColor: "{colors.surface-subtle}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.sm}"
    height: 40px
    width: 420px
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.ink-inverse}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.sm}"
    height: 40px
    padding: 0 14px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-primary-pressed:
    backgroundColor: "{colors.primary-pressed}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.sm}"
    height: 40px
    padding: 0 12px
  button-secondary-hover:
    backgroundColor: "{colors.surface-subtle}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink-secondary}"
    rounded: "{rounded.sm}"
    height: 32px
  button-destructive:
    backgroundColor: "{colors.danger-text}"
    textColor: "{colors.ink-inverse}"
    rounded: "{rounded.sm}"
    height: 40px
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    height: 36px
    padding: 0 12px
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: 20px
  card-header-title:
    textColor: "{colors.ink}"
    typography: "{typography.title}"
  kpi-tile:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.stat-value}"
    rounded: "{rounded.lg}"
    padding: 16px 20px
  kpi-icon-chip:
    backgroundColor: "{colors.primary-container}"
    textColor: "{colors.primary}"
    rounded: "{rounded.full}"
    size: 36px
  delta-pill-up:
    backgroundColor: "{colors.success-container}"
    textColor: "{colors.success-text}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: 2px 8px
  delta-pill-down:
    backgroundColor: "{colors.danger-container}"
    textColor: "{colors.danger-text}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: 2px 8px
  delta-pill-flat:
    backgroundColor: "{colors.well}"
    textColor: "{colors.ink-secondary}"
    rounded: "{rounded.full}"
  status-badge-todo:
    backgroundColor: "{colors.well}"
    textColor: "{colors.ink-secondary}"
    typography: "{typography.label}"
    rounded: "{rounded.xs}"
    padding: 2px 8px
  status-badge-in-progress:
    backgroundColor: "{colors.primary-container}"
    textColor: "{colors.primary}"
    rounded: "{rounded.xs}"
  status-badge-in-review:
    backgroundColor: "{colors.insight-container}"
    textColor: "{colors.insight-text}"
    rounded: "{rounded.xs}"
  status-badge-done:
    backgroundColor: "{colors.success-container}"
    textColor: "{colors.success-text}"
    rounded: "{rounded.xs}"
  status-badge-blocked:
    backgroundColor: "{colors.danger-container}"
    textColor: "{colors.danger-text}"
    rounded: "{rounded.xs}"
  issue-key:
    textColor: "{colors.primary}"
    typography: "{typography.mono-key}"
  table-header:
    backgroundColor: "{colors.surface-subtle}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.caption}"
    height: 36px
  table-row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    height: 40px
  table-row-hover:
    backgroundColor: "{colors.surface-subtle}"
  table-row-selected:
    backgroundColor: "{colors.primary-container}"
  tab:
    textColor: "{colors.ink-muted}"
    typography: "{typography.body-strong}"
    height: 36px
  tab-active:
    textColor: "{colors.ink}"
  segmented-control:
    backgroundColor: "{colors.well}"
    rounded: "{rounded.sm}"
    height: 32px
  segmented-control-active:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
  board-column:
    backgroundColor: "{colors.well}"
    rounded: "{rounded.well}"
    padding: 8px
  board-card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: 12px
  drawer:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.xl}"
    width: 600px
  tooltip:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ink-inverse}"
    typography: "{typography.label}"
    rounded: "{rounded.tip}"
    padding: 6px 10px
  insight-card:
    backgroundColor: "{colors.insight-container}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: 16px
  progress-track:
    backgroundColor: "{colors.well}"
    rounded: "{rounded.full}"
    height: 6px
  progress-fill:
    backgroundColor: "{colors.brand}"
    rounded: "{rounded.full}"
  sprint-spotlight-card:
    backgroundColor: "#16243A"
    textColor: "{colors.ink-inverse}"
    rounded: "{rounded.lg}"
    padding: 16px
---

## Overview

EAGLES is an internal work-management platform for a 500-person organisation,
covering projects, issues, board, backlog, sprints, workload, timesheets, dashboards
and admin. The makeover moves it from "clean MVP" to **calm analytics**. The
reference is the premium B2B analytics dashboard look: a pale slate canvas, white
cards with hairline borders, a strip of KPI tiles, one hero chart with a soft
gradient fill, and a single confident blue. The UI should feel like
an instrument panel for the team's work, not an admin template.

Three ideas carry the whole system:

1. **90 / 8 / 2 colour budget.** About 90% of every screen is the cool-slate neutral
   ramp. About 8% is Eagle Blue: actions, the active nav item, the primary data series,
   focus. At most 2% is status colour, and it always means something: blocked,
   overdue, done, over capacity. If a screen looks colourful, something is wrong.
2. **Canvas → card → well.** Three legible depths. The canvas (`#F3F5F8`) is the
   page. Cards (`#FFFFFF`) sit on it with a hairline and an almost-invisible shadow.
   Wells (`#EDEFF3`) are recessed regions inside cards, such as kanban columns and
   sprint drop zones. There are never cards inside cards.
3. **Numbers are the hero.** KPI values, story points, hours and percentages use
   tabular figures in a large, tight setting. Labels around them stay quiet.

Personality: trustworthy, precise, unhurried, and premium without decoration.
The influences are Linear's restraint, Stripe's charts and Apple's calm, combined
with Google Cloud Console density where the data needs it (tables, the timesheet
grid, the workload heat-grid).

### Colour theory behind the palette

The palette was built from seven reference SaaS palettes (Branded SaaS, SaaS
Landing, SaaS Dashboard, SaaS Analytics, SaaS Performance, API Integrations,
Multi-tenant). Six of the seven are 4–6 near-neutral steps plus one or two accents,
so neutrals-first is the industry norm. This system follows that norm.

- **Neutral ramp (cool slate, hue about 215–235°).** It merges the blue-grey steps of
  the Dashboard (`#EDEFF3`, `#C6D1D7`, `#9FA0B5`, `#555663`), Analytics (`#E8EAEC`,
  `#D2D6DB`, `#B7BAC3`, `#8892A9`) and Multi-tenant (`#F9FAFB`, `#EFF1F4`) palettes.
  A slight blue cast in the greys makes the blue accent feel native rather than
  pasted on. That is the same-hue-family harmony that makes Stripe and Linear
  feel coherent.
- **Primary: Eagle Blue `#2F7EDA`.** This comes straight from the SaaS Dashboard
  palette. Blue is the conventional colour of trust, stability and focus, and it is
  the most legible accent for long working sessions. It also survives every common
  colour-vision deficiency. On white it measures 4.1:1, which is below AA for
  14px button text. So `#2F7EDA` is kept for brand, focus and chart use, and the
  action fill steps one shade darker to `#276ECA` (5.0:1, AA). Hover is `#2163B6`
  and pressed is `#1E57A3`.
- **Analogous support: sky `#40AAF8` / ice `#8BCAF9`** (SaaS Landing) **and
  periwinkle `#637AD5`** (API Integrations). Both sit within ±20° of the primary,
  forming an analogous scheme. Sky and ice give gradient stops and light data
  fills. Periwinkle is the "insight" voice: In-Review status, AI or automation
  suggestions, and the Epic issue type. It is related to the brand blue but clearly
  a different speaker.
- **Complementary alerts: coral `#E8706E`** (SaaS Performance) **and amber
  `#E59A2F`**. Coral (about 1°) and amber (about 35°) sit opposite the blue on the
  wheel. Because everything else is cool, they read as alarms with very little
  area, which is why they work at 2%. Green `#1F9D63` completes a balanced
  status triad (red / amber / green), pulled toward teal so it harmonises with the
  cool base.
- **Warm umber "clay" `#845C58`** (SaaS Analytics). This is a rare, quiet, warm accent
  for things that are historical or settled, such as archived projects, a locked or
  approved timesheet, or the audit log. It adds warmth without adding noise.
- **Every text pairing meets WCAG AA.** Ink is 17.8:1, secondary 7.3:1 and muted 5.1:1
  on white. Status text uses the `-text` shade (5.1–5.7:1). Saturated status hues
  (`danger`, `warning`, `success`) are for dots, bars, borders and icons, never for
  small text.

## Colors

**Neutrals do the work.**

- `canvas` is the page body only. The sidebar and top bar are `surface` (white), so
  the chrome reads as one continuous frame around a tinted content area.
- `ink` (`#16181D`) is for titles, numbers and primary cell text. `ink-secondary` is
  for body and descriptions. `ink-muted` is for metadata, axis labels, timestamps
  and table headers.
- `placeholder` (`#9FA0B5`) is decorative. Never set readable content in it.
- Dividers inside a card use `border-subtle`. A card's own edge uses `border`. A
  focused or hovered field uses `border-strong`.

**Blue is for action and "you are here".** Use it for the primary button (one per
view), links, issue keys, the active nav item (`primary-container` fill + `primary`
text + a 3px `brand` bar at the left edge), the selected row, the focus ring
(2px `brand` at 40% plus a 2px white offset), progress fills, and series 1 of every
chart.

**Status mapping. Every colour is always paired with an icon and a label.**

| Domain value | Colour | Badge | Icon |
|---|---|---|---|
| Status · TODO | neutral | `well` / `ink-secondary` | hollow circle |
| Status · IN_PROGRESS | blue | `primary-container` / `primary` | half circle |
| Status · IN_REVIEW | periwinkle | `insight-container` / `insight-text` | eye |
| Status · DONE | green | `success-container` / `success-text` | check circle |
| Blocked / dependency waiting | coral | `danger-container` / `danger-text` | octagon |
| Priority · HIGHEST | coral | text `danger-text` | double chevron up |
| Priority · HIGH | amber | text `warning-text` | chevron up |
| Priority · MEDIUM | blue | text `primary` | equals |
| Priority · LOW / LOWEST | slate | text `ink-muted` | chevron down / double down |
| Type · EPIC | periwinkle square | | bolt |
| Type · STORY | green square | | bookmark |
| Type · TASK | blue square | | check square |
| Type · BUG | coral square | | bug |
| Type · SUBTASK | sky square | | sub-arrow |
| Sprint · PLANNED / ACTIVE / COMPLETED | slate / blue / clay | | |
| Timesheet · Draft / Submitted / Approved / Locked | amber / blue / green / clay | | |
| Workload · under / healthy / near / over capacity | ice / blue / amber / coral + border + label | | |

**Charts.**

- Categorical series always use `chart-1` → `chart-6` in this fixed order. A seventh
  series folds into "Other" (`chart-neutral`). Colour follows the entity, so a
  filter never repaints the series that remain.
- Status hues are never used as series colours.
- Sequential (magnitude) data uses a single-hue blue ramp from `ice` to `primary-pressed`.
- Diverging data runs from coral through a neutral `#E3E5E9` midpoint to blue.
- The palette is validated in light (surface `#FFFFFF`) and dark (surface `#14161B`).
  Dark steps are `#4F8FE0, #BD7B34, #9580EA, #22A098, #D3716C, #4D97D0`.
  `chart-6` (sky) is below 3:1 on white, so it is always direct-labelled.

## Typography

- Google Sans Flex (Inter as fallback) for everything, with tabular numerals (`tnum`) on every number that can
  change or be compared: KPIs, story points, hours, percentages, table numerics.
  The product build may substitute the system stack
  (`-apple-system, "SF Pro Text", Inter`), and metrics are identical.
- JetBrains Mono at 12px is for issue keys (`EAG-1423`) and code-integration refs only.
- There are six text tiers and no size below 11px.
  - `display-kpi` (30px) is for the one hero number per page, such as total
    logged hours or sprint completion.
  - `headline` (22px) is the page title.
  - `title` (16px) is a card title.
  - `body` (14px) is default text, and `body-sm` (13px) is for table cells and dense
    lists.
  - `label` (12px) is for badges, buttons and form labels.
  - `caption` (11px, +0.06em, uppercase) is for table headers and sidebar section
    labels.
- Weights are 400 for body, 500 for UI labels and 600 for titles and numbers.
  Never use 700+: heavy weights read as shouting in a calm UI.
- Big numbers get negative tracking (−0.02em) so they feel engineered, not typed.
- Sentence case everywhere ("Create issue", not "Create Issue"). Only `caption`
  is uppercase.

## Layout

- **App shell.**
  - A 240px white sidebar (collapses to a 64px icon rail).
  - A 56px white top bar holding the ⌘K omnibox (360px), the "+ Create" primary
    button, the notification bell and the avatar.
  - The content area is full-bleed (`100vw − sidebar`), never centred in a
    max-width box. It has a 24px gutter at ≥1280px and 16px below that.
- **Sidebar IA (grouped, bottom-anchored).**
  - Org header first.
  - PERSONAL: Home, My Work, Inbox (count badge).
  - WORKSPACE: Projects, Issues, Dashboards, Workload, Timesheets, Reports.
  - RECENT: up to 5 items with a type icon.
  - A spacer.
  - Bottom-anchored: Admin (if permitted), Settings, Help, then the account row.
  - Count badges are small `well` pills with `ink-secondary` text, so a nav count
    never competes with status colour.
- **Inside a project**, a contextual rail or tab strip offers Board · Backlog ·
  Sprints · Timeline · Reports · Settings.
- **Page header pattern (one row, 56px).** Title (`headline`) plus an optional subtitle
  on the left. On the right go the date-range picker, the period segmented control
  ("Last 30 days"), a secondary action (Add widget / Filter / Export) and at most one
  primary action. Breadcrumbs are merged into this row; there is no separate
  back-link row.
- **Grid.** 12 columns with a 16px gap. Typical dashboard composition:
  - Row 1: a KPI strip of 4–5 equal tiles.
  - Row 2: a hero chart card (8 cols) plus a secondary card (4 cols), for example a
    sprint-completion gauge or "most active day" bars.
  - Row 3: a data table card (8 cols) plus an activity, attention or upcoming card
    (4 cols).
- **Spacing.** Use a 4px base. Card padding is 20px, the gap between cards 16px,
  the gap between a card title and its content 16px, and table row height 40px
  comfortable or 32px compact (a density toggle in the view menu).
- **Wide data.** Tables, the timesheet grid and the workload heat-grid scroll
  horizontally inside their own card, with a sticky first column and a sticky
  header. The page itself never scrolls sideways.
- **"View all" goes to a route, never an in-page anchor.** Summary cards show a
  bounded top-N and state the true total ("View all 32 →").

## Elevation & Depth

Depth comes from tone and hairlines, not shadows.

| Level | Use | Treatment |
|---|---|---|
| 0 — canvas | page body | `#F3F5F8`, no border |
| 1 — card | panels, KPI tiles, sidebar | white + 1px `border` + `0 1px 2px rgba(16,24,40,0.04)` |
| 1h — interactive card hover | clickable cards only | `border-strong` + `0 4px 12px rgba(16,24,40,0.06)`, lift −1px |
| −1 — well | kanban columns, sprint zones, segmented track | `well` fill, no border, no shadow |
| 2 — popover | menus, popovers, date picker, tooltips | white + `border` + `0 8px 24px rgba(16,24,40,0.10)` |
| 3 — overlay | drawer, dialog, command palette, drag overlay | white + `0 16px 48px rgba(16,24,40,0.16)` over a `rgba(22,24,29,0.24)` scrim with a 2px backdrop blur |

- Items inside a card (table rows, comment bubbles, attachment rows) are flat: a
  divider or a hairline, never their own shadow.
- The top bar may use a translucent white (`rgba(255,255,255,0.85)` plus a 12px
  blur) once content scrolls under it.
- Charts use one gradient: the series-1 area fill runs from `brand` at 18% opacity
  at the line down to 0% at the baseline. No other gradients appear in the UI,
  except the subtle `ice → insight-container` wash allowed on the insight card.

## Shapes

Very rounded, curvy and friendly, in the spirit of Material 3 Expressive. The container is always softer than what sits inside it.

- Pill (`9999px`): buttons, inputs, search, nav items, tabs, segmented controls, chips, badges, avatars, progress bars, toggles.
- `xl` 28px: dialogs, drawers (leading corners), command palette, toasts.
- `lg` 24px: cards, panels, KPI tiles.
- `well` 20px: wells, board columns, inner panels, chart insets.
- `md` 16px: board cards, list cards, menus, popovers, widget previews.
- `tip` 12px: tooltips.
- Chart bars: 6px rounded top, flat on the baseline.
- Icons are Lucide-style rounded strokes at 1.75px, 16px in UI and 20px in empty states. Icon chips are round, 36px, in the tint of their meaning or module.
- Avatars are 24px in tables and 32px in the top bar. Stacks overlap by −6px with a 2px white ring and cap at "+N".

### Module accents

Each module keeps the shared base and primary blue, and adds one accent from the reference palettes. The accent goes on the page-header icon chip, the module's sidebar icon, empty-state art and one highlight per page, and never on buttons or status. The mapping:

- Welcome = azure (SaaS Landing)
- Overview = Eagle Blue (SaaS Dashboard)
- Work = sky (SaaS Landing)
- Plan = violet
- Insights = umber (SaaS Analytics)
- People & time = teal, with Performance warm-grey heat steps
- Platform = periwinkle (API Integrations)
- Admin = lavender ink (Multi-tenant)
- Personal = ink (Branded SaaS)

On tints, sky and azure glyphs use `module-work-glyph` for 3:1 contrast.

## Components

- **KPI tile.**
  - Label (`label`, `ink-muted`) sits top-left, with a 28px icon chip top-right.
  - Below it is the value (`stat-value`, tabular).
  - Next to the value is a delta pill (`delta-pill-up` / `-down` / `-flat`) with a
    direction arrow and percentage.
  - Under it, a comparison line in `caption` text ("vs last sprint", "vs last week").
  - Five tiles max in a strip, all the same height.
  - Only show a delta that can be computed truthfully. Otherwise show the basis
    ("across 37 issues").
- **Hero chart card.**
  - Card title plus a "⋯" menu at the top.
  - The `display-kpi` number with its delta pill and comparison text.
  - A line chart: 2px `brand` line, gradient area, recessive dashed gridlines in
    `border-subtle`, axis labels in `ink-muted` at 11px, and a dashed `chart-neutral`
    comparison series for the previous period.
  - Hovering shows a crosshair plus a dark tooltip listing both periods.
  - Below the chart, a segmented breakdown row: 3–4 mini-stats, each with an icon,
    a value and a label, sitting on a 4px colour underline bar (e.g. Stories /
    Tasks / Bugs, or Billable / Non-billable / Leave).
- **Highlight bar chart.** Gray `chart-neutral` bars with one bar in `brand` (today,
  the current sprint, or the peak) carrying a value bubble. Use it for "most active
  day", sprint velocity (with a dashed average line) and throughput.
- **Gauge / ring.** A semicircle or ring made of segmented ticks in `success` (or
  `brand`) on a `well` track, with a large centred percentage. Use it for sprint
  completion, timesheet "% of expected" and focus progress.
- **Data table.**
  - The header uses `caption` text on `surface-subtle`, and sorting is shown by a
    chevron.
  - Rows are 40/32px, divided by `border-subtle`, with a `surface-subtle` hover and a
    leading checkbox.
  - Issue key in mono `primary`, title in `ink`, status as a badge, priority as
    icon + word, assignee as avatar + name, dates as relative ("Today", "Dec 12")
    with overdue in `danger-text`.
  - Bulk-selection reveals a floating action bar at level 2.
- **Board.** Columns are `well` with a count in the header plus a WIP limit. Over the
  limit, the column header turns `warning-text` with an icon.
  - Cards are white, `md`-rounded, 12px padded and flat at rest.
  - A card shows the type icon + key, then a 2-line title, then a footer with
    priority, points, due date and avatar.
  - While dragging, the card lifts to level 3 with a 1° tilt, and the drop slot is a
    dashed `brand` outline.
- **Drawer (issue inspector / add widget).**
  - A right-side panel 480px wide (560px for issue detail), `lg`-rounded on the
    leading corners, with a header holding the title, an "expand to page" icon and
    close.
  - Content tabs use `tab` underline style.
  - The **Add widget** drawer on Dashboards lists widget cards: a preview
    thumbnail, title, a one-line description, a `#category` chip and a "Select"
    small primary button.
- **Insight card.** Uses the `insight-container` wash, a periwinkle sparkle icon, a
  one-sentence finding and a ghost "Review" action. Show it only for a real computed
  finding, such as "3 issues blocked > 2 days" or "Sprint scope grew 18%". Never use
  it as filler or a fake AI promise.
- **Sprint spotlight card (sidebar footer or Home).** A deep navy card (`#16243A`)
  holding the active sprint name, "4 days left", a progress bar and a "Open board"
  button. It is the only dark surface in light mode, and it replaces the
  reference's upsell card, because EAGLES has no paid tiers.
- **Attention list.** Each row has a 32px circular icon chip tinted by severity
  (coral = failing or blocked, periwinkle = review requested, amber = overdue),
  key + title, a one-line reason, and a relative time.
- **Timesheet grid.**
  - Days are columns, with today's column tinted `primary-container`, weekends
    `surface-subtle`, and leave or holiday columns `success-container` with a label.
  - Cells are right-aligned tabular numbers. An over-8h cell shows `danger-text`
    on `danger-container`. An invalid cell gets a 1px `danger` border and an icon.
  - A sticky footer holds the row total, a "Logged 25h 30m / 24h expected" progress
    bar, and Billable / Non-billable split pills.
  - State chip top-right: Draft (amber), Submitted (blue), Approved (green),
    Locked (clay).
- **Workload heat-grid.** Rows are people and columns are weeks. Cell fill steps
  from `ice` to `primary` with load. Over-capacity cells get a `danger` 1.5px border
  plus a "112%" label, never colour alone.
- **Empty state.** A 40px icon in a `well` circle, one `title` line that states the
  situation, one `body-sm` line that says what will fill it, and one primary or
  secondary action.
- **Toast.** Dark `ink` surface with white text, bottom-centre, and an **Undo** action
  for 6–8s after any destructive or state-changing action.
- **Motion.** 150–250ms ease-out (`cubic-bezier(0.2, 0.8, 0.2, 1)`). Drawers slide
  and fade. Numbers count up only on value change. Never use entrance animations
  that delay reading.

## Do's and Don'ts

**Do**
- Keep every screen roughly 90% neutral, with blue for action and status colour only
  for meaning.
- Use one primary button per view. Everything else is secondary or ghost.
- Pair every status colour with an icon and a word.
- Put the most important number in the biggest type, and set numbers in tabular
  figures.
- Use full-bleed layouts that fill 1440–1920px screens, with tables and grids
  scrolling inside their card.
- Keep the canvas → card → well depth model. Rows inside cards stay flat.
- State the basis next to every metric (window, sample size, unit).
- Design light mode first. Dark mode uses its own validated steps.

**Don't**
- Don't nest cards inside cards, or give list rows their own shadow.
- Don't use status colours (coral, amber, green) as decoration, chart series or
  illustration fills.
- Don't put saturated hues behind small text. Use the `-text` shade on a
  `-container` tint.
- Don't use pure black (`#000`) text or pure gray placeholder text for content.
- Don't use sharp corners (under 12px) on containers, heavy drop shadows, gradients on
  buttons, or glassmorphism on cards.
- Don't use dual-axis charts, rainbow palettes, 3D charts, or pie charts with more
  than 5 slices (use a bar).
- Don't build fake upsells, "Upgrade to Pro" cards, or AI insight cards without a
  real computation behind them.
- Don't centre content in a fixed max-width column on large monitors.
- Don't use more than one accent hue in a single component.
