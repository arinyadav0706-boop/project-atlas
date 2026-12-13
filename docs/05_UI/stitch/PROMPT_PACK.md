# EAGLES × Google Stitch — Screen-by-Screen Prompt Pack

Started 13 Nov 2026 by Arin Yadav · moved into the repo from the PDF on 3 Dec 2026 and maintained here from now on.
Per-version tracking is in [manifest.json](manifest.json); the status board and the build hand-off are in [README.md](README.md).

## How to use this pack

Design one EAGLES screen per Stitch session, in the order of the roadmap below. Every session starts from the same
foundation, so screen 1 and screen 28 look like one product.

1. **Set up once.** Stitch project `projects/14319523404461837560` ("EAGLES — UI Makeover (v2)"). The design system is
   [DESIGN.md](../../../DESIGN.md) at the repo root (v2, very rounded). References: `EAGLES Product Dashboard Overview.png`
   and the timesheet states image.
2. **Foundation.** Paste the Master foundation prompt and then the Locked rules (below) into *Additional instructions*.
   Keep them there for every screen. **Where the two conflict, the Locked rules win.**
3. **Paste exactly one Screen Prompt** together with that screen's `NN-slug/brief.md` (the brief has the real business
   rules and consistent sample data). Generate at **Web, 1440 px** wide.
4. **Review before moving on** with the checklist below, then ask Stitch for at most 2 targeted fixes per round.
5. **Record and approve.** Log every version in `manifest.json` (keep/drop note). On approval save the PNG(s) and
   notes into `docs/05_UI/stitch/NN-slug/` and update the README status board and the roadmap table here.
6. **Next screen.** Start the next prompt with: *"Same design system and shell as the previous EAGLES screens."*

### Review checklist for every screen

- Same rail, top bar and page-header pattern as the approved Home (02 v14)
- Cards, buttons, inputs and chips follow the Locked rules (cards 14 px, controls pill-shaped, chips fully rounded)
- Roughly 90% neutral; brand blue only for actions and active state; the module accent only on its header chip and highlights
- Status colours always come with an icon and a word
- Numbers in tabular figures; one hero number per screen at most
- Loading, empty and error states are drawn, at least as a side artboard
- Nothing invented: no pricing upsells, no fake AI, every feature maps to an EAGLES module doc (`docs/02_Modules/`)
- Every tab/button/link has a designed destination, and every number on screen adds up
- Read the `lessons` in `manifest.json` before prompting (Stitch drops `<style>` rules, invents badges, lags in `list_screens`, …)

## Master foundation prompt

> **Precedence.** This prompt was written before the Home reviews. The **Locked rules** section overrides it. In
> particular: the page is white `#FFFFFF` (not the `#F3F5F8` canvas), cards are 14 px with a `#E8EAED` border (not 24 px),
> navigation is a 64 px icon rail that expands on hover (not a 248 px sidebar), the search is a compact pill on the right
> of the top bar, and charts use the validated palette `#2F7EDA, #F76707, #7950F2, #40C057, #E64980, #15AABF`.
> Approved screens 06–14 use project-scoped issue keys (`PL-142`) — use those, not `EAG-1xxx`.

```text
PRODUCT
EAGLES (Enterprise Agile Governance, Lifecycle & Execution System) is a
self-hosted work-management platform for a 500-person company, replacing
Jira. Modules: Home, Inbox, Projects, Board, Backlog, Sprints, Issues
(saved views), Timeline, Calendar, Reports, Dashboards, Workload, My
Team, Timesheets, Project Settings (workflow, labels, components, custom
fields, automations, recurring issues, code integration), Admin
(organization, users, teams, custom fields, feature flags, audit log),
Developer (API tokens, webhooks), Profile.
Users: Contributor, Project Lead, Team Manager, Org Admin, Viewer.

DIRECTION
A modern SaaS product that looks like Google designed it (Material 3
Expressive: soft tonal surfaces, generous rounding, confident type) and
works like ClickUp (fast, dense where it matters, view switchers, inline
editing, everything one click away). Beautiful AND productive. Light
theme first. Desktop web, 1440 px, full-bleed (no centred max-width
box).

SHELL (identical on every screen)
- Left sidebar 248 px, white, 16 px inner padding. Top: EAGLES logo
(blue rounded-square mark with a white eagle-wing chevron) + collapse
button.
- Sidebar groups with small uppercase labels: PERSONAL (Home, My work,
Inbox with count), WORKSPACE (Projects, Issues, Dashboards, Workload,
Timesheets, Reports), RECENT (4 items with coloured type squares).
Bottom-anchored: Active-sprint card (deep navy #16243A, white text,
progress bar, "Open board" pill button), Admin, account row (avatar,
name, role).
- Nav items are 40 px tall pills (radius 999). Active item: tint
#EAF2FC, text #276ECA, filled icon.
- Top bar 64 px, white: wide pill search field "Search issues, projects,
people… ⌘K", then right side: blue pill "+ Create" button, notification
bell with coral dot, help icon, avatar.
- Page header row: 40 px module icon chip (module accent tint) + page
title + one-line subtitle on the left; date range / view switcher /
filters / secondary actions / one primary action on the right.
Breadcrumbs live in this row.
- Content area: canvas #F3F5F8, 24 px gutters, 12-column grid, 16 px
gaps.

COLOUR (90 / 8 / 2 rule)
- 90% cool-slate neutrals: canvas #F3F5F8, cards #FFFFFF, subtle fill
#F9FAFB, well/recess #EDEFF3, borders #E3E5E9 / #ECEEF1, text #16181D /
#555663 / #6B6D7C.
- 8% Eagle Blue: brand #2F7EDA, buttons and links #276ECA (hover
#2163B6), tint #EAF2FC. Primary actions are ALWAYS this blue on every
screen.
- 2% status, always with icon + label: success #1F9D63 (text #16794B,
tint #E7F5EE), warning #E59A2F (text #9A5B0B, tint #FDF3E3), danger
coral #E8706E (text #C2413F, tint #FDEDEC), insight periwinkle #637AD5
(text #4B5FBF, tint #EEF0FB).
- Each module has ONE accent (given in the screen prompt) used only for:
the page-header icon chip, the module's sidebar icon, empty-state
illustration, and one highlight per page. Never for buttons or status.
- Charts: categorical order #276ECA, #C97A2C, #7A5CD6, #1A9C95, #B5534F,
#4FA3E8; gray #D2D6DB for comparison bars; line charts use a 2 px line
with a soft gradient fill fading to 0%.
- Issue status: To do = gray, In progress = blue, In review =
periwinkle, Done = green, Blocked = coral. Priority: Highest coral
double-chevron, High amber chevron, Medium blue equals, Low gray
chevron-down. Issue types: Epic periwinkle bolt, Story green bookmark,
Task blue check, Bug coral bug, Subtask sky arrow.

SHAPE — VERY ROUNDED, CURVY, FRIENDLY
- Cards and panels 24 px radius. Nested inner panels / wells / board
columns 20 px. Board and list cards 16 px. Dialogs and drawers 28 px.
Menus and popovers 16 px. Tooltips 12 px.
- Buttons, inputs, search, tabs, segmented controls, chips, badges,
avatars, progress bars: fully pill-shaped (radius 999).
- Elevation is soft and tonal: cards = white + 1 px #E3E5E9 border +
shadow 0 1px 2px rgba(16,24,40,.04); hover = shadow 0 8px 24px
rgba(16,24,40,.08); menus 0 12px 32px rgba(16,24,40,.12); overlays sit
on a 24% dark scrim with 2 px blur. No harsh shadows, no gradients on
buttons.

TYPE
- Google Sans Flex (fallback Inter) for everything; tabular numerals for
all numbers; JetBrains Mono 12 px for issue keys like EAG-1423.
- Scale: hero number 32/600, page title 24/600, card title 18/600, body
14/400, dense table 13/400, label 12/500, caption 11/500 uppercase +6%
tracking. Sentence case. No weight above 600.

COMPONENT RULES
- KPI tile: label, round 36 px icon chip, big tabular value, delta pill
(green up / coral down / gray flat), small comparison line.
- Tables: 44 px rows (32 px compact toggle), header on #F9FAFB with
caption text, row hover #F9FAFB, checkbox column, sticky header,
horizontal scroll inside the card.
- Every list or card shows a bounded top-N and a "View all N" link to a
full route.
- Destructive actions use a toast with Undo (dark pill toast, bottom
centre).
- Draw empty, loading (skeleton shimmer) and error states for every data
area.
- No card inside a card. Rows inside cards are flat with hairline
dividers.
- No pricing/upgrade upsells, no fake AI. An "Insight" card (periwinkle
tint, sparkle icon) only shows a real computed fact.
- Use realistic sample data: people Arin Yadav, Priya Sharma, Rahul
Mehta, Sarah Chen, Anil Kumar, Rohit Mehra; projects Platform (PL),
Design System (DS), Mobile App (MA), Analytics (AN), Billing API (BA);
issue keys EAG-1xxx; Sprint 24; dates in November 2026.
```

## Locked rules (from the reviews — override the master prompt)

From Home v14 (14 Nov 2026):

- **Page:** white `#FFFFFF`, no grey canvas. Cards white, 1 px `#E8EAED` border, 14 px radius, near-zero shadow.
- **Text:** only `#0B0D12` (titles, values), `#2E3440` (body) and `#5F6672` (lightest allowed). Never grey text on grey.
- **Brand:** azure `#2F7EDA`, tint `#EAF3FD`. The gradient `#3B8BEB → #2569C9` is only for the primary button (and other functional blue: active tabs, progress fills, main chart series, today/selected).
- **Charts:** one validated palette in this fixed order: `#2F7EDA, #F76707, #7950F2, #40C057, #E64980, #15AABF`, always with labels or legends.
- **Status pills:** text on a 12% tint. Favourite star golden `#F5B400`.
- **Layout:** one CSS grid with fixed row heights and spans. No sticky or absolute side rails, so no overlaps or holes.
- **Widgets:** every widget has a title and a ⋯ menu. Tabs sit under the title, never in place of it.
- **Navigation:** fixed 64 px icon rail that expands to about 232 px on hover, as an overlay. Only the content scrolls.
- **Top bar:** compact pill search (about 260 px) on the right, next to + Create, bell and avatar.
- **KPI icons:** duotone tiles, 40 px, radius 12, gradient tint (source: `02-home/kpi-icons.html`).
- **Light theme only** for now. Every screen is reviewed by Claude against its brief before Arin sees it.

Added 15–19 Nov 2026 (all screens):

- **Lists scale:** any list or group can hold thousands of rows. Groups are collapsible and show a bounded page (25 by default) with a footer "Showing 1–25 of 1,000 · Show 25 more · View all →", page controls (‹ 1 2 3 … 40 ›) and a rows-per-page select (25 / 50 / 100). Never render everything and never rely on endless scrolling.
- **Table headers:** every list or table has a column header row (12 px, 600, uppercase, `#5F6672` on `#F8F9FA`, 40 px), e.g. TYPE · KEY · TITLE · STATUS · PRIORITY · ASSIGNEE · DUE. No story-points column in lists.
- **Group headers carry no actions:** no "+ Add issue" on the right of a group header (it collides with the last column). Creating happens only in the "+ Create issue" row at the bottom of each group.
- **Every growing section is bounded and has a full page:** development, subtasks, linked issues, attachments, comments, activity and work log show a top-N and a "View all N →" link to a designed full page (e.g. 11b).
- **Durations** are entered as Hours + Minutes inputs, never a free "1h 30m" text box.

## Colour theory and module schemes

One shared base, plus one quiet accent per module. Primary actions stay Eagle Blue everywhere, as in Google Workspace:
you always know where to click. The module accent tells you where you are, the way ClickUp colours each space.

**Why the base works**

- **Neutrals first (90%).** The cool-slate ramp's slight blue cast makes the blue accent look native.
- **One trustworthy blue (8%).** `#2F7EDA`. Buttons use `#276ECA` because white text on `#2F7EDA` is only 4.1:1; one shade darker gives 5.0:1 (AA).
- **Analogous helpers.** Sky `#40AAF8` / ice `#8BCAF9` and periwinkle `#637AD5` sit within about 20° of the brand blue.
- **Complementary alarms (2%).** Coral `#E8706E` and amber read as alerts with very little area against an all-cool screen.
- **Warm umber `#845C58`** for settled, historical things: archived, locked, approved.
- **Contrast.** All text pairs pass WCAG AA; the chart palette passed a colour-blind separation check.

**Module schemes**: the accent appears only on the page-header icon chip, the module's rail icon, empty-state art and one highlight per page.

| Module | Screens | Accent | Tint | Mood |
|---|---|---|---|---|
| Welcome | Sign in, first-run | Azure `#1297FD` | Ice `#E6F4FE` on `#FCFCFC` | The one place with a soft sky gradient |
| Overview | Home, Inbox, Search | Eagle Blue `#2F7EDA` | `#EAF2FC` | The front door wears the brand colour |
| Work | Projects, Board, Backlog, Sprints, Issue detail, Issues | Sky `#40AAF8` (glyph `#1679C2`) | `#E6F4FE` | Lighter, energetic blue for doing |
| Plan | Timeline, Calendar | Violet `#7A5CD6` | `#F1EDFB` | Time and the future, reflective |
| Insights | Reports, Dashboards | Umber `#845C58` | `#F5EEED` | Greyscale chrome so charts carry colour |
| People & time | Workload, My team, Timesheets | Teal `#1A9C95` | `#E6F5F4` | Teal = healthy capacity; coral only for over-capacity |
| Platform | Developer, Automations, Code integration | Periwinkle `#637AD5` (text `#4B5FBF`) | `#EEF0FB` | Systems talking to systems; dark code blocks `#16181D` |
| Admin | Organization, Users, Teams, Fields, Flags, Audit log | Lavender ink `#5E5A73` | `#F1F0F4` | Quiet "control room" |
| Personal | Profile, preferences | Ink `#353536` | `#EBEDF1` | Monochrome; it is about you |

Icon glyphs on a tint chip need 3:1 contrast. Azure and sky fall short (2.7:1, 2.3:1), so Welcome and Work chips draw
their glyph in `#1679C2` (4.1:1). Teal passes at exactly 3.0:1.

## Typography and shape

| Role | Size / line | Weight | Used for |
|---|---|---|---|
| Hero number | 32 / 40, −2% | 600 | The one key metric on a page |
| Page title | 24 / 32, −1.5% | 600 | Header row of every screen |
| Card title | 18 / 26, −1% | 600 | Card and drawer headings |
| KPI value | 26 / 32, −2% | 600 | Number tiles |
| Body | 14 / 20 | 400 | Descriptions, comments, forms |
| Dense | 13 / 18 | 400 | Table cells, list rows, board cards |
| Label | 12 / 16 | 500 | Buttons, badges, chips, field labels |
| Caption | 11 / 14, +6%, uppercase | 500 | Table headers, rail group labels |
| Key | 12 / 16 mono | 500 | PL-142 |

| Element | Radius |
|---|---|
| Buttons, inputs, search, tabs, segmented controls, chips, badges, avatars, progress bars | 999 (pill) |
| Cards, panels, KPI tiles | **14 (locked rule)** — prompt pack originally said 24 |
| Wells, board columns, inner panels, chart insets | 20 |
| Board cards, list cards, widget previews | 16 |
| Menus, popovers, date picker | 16 |
| Tooltips | 12 |
| Dialogs, drawers (leading corners), command palette | 28 |
| Chart bars | 6 rounded top, flat on the baseline |

**Rhythm:** 4 px base, 16 px card gap, 20–24 px card padding, 40 px controls, 44 px table rows (32 px compact).
Motion 150–250 ms ease-out, springs on drag. Numbers count up only when their value changes.

## Screen roadmap and status

28 screens in 6 phases, in the order a person meets them. Home is the shell template. Routes come from `src/app`.
Approved IDs and states are recorded in `manifest.json`; this table is the summary.

| # | Screen | Route | Scheme | Status |
|---|---|---|---|---|
| **A — Arrive** | | | | |
| 01 | Sign in | `/sign-in` | Welcome | ✅ v11 (13 Nov) |
| 02 | Home (shell template) | `/home` | Overview | ✅ v14 (14 Nov) |
| 03 | Command palette ⌘K | overlay, `/search` | Overview | ✅ v3 + 03b, 03c (14 Nov) |
| 04 | Inbox / notifications | `/notifications` + bell popover | Overview | ✅ v2 + 04b, 04c (15 Nov) |
| **B — Do the work** | | | | |
| 05 | Projects list + Create project | `/projects` | Work | ✅ v1 + 05b, 05c v2 (15 Nov) |
| 06 | Project issues list | `/projects/:id/issues` | Work | ✅ v3 + 06b, 06c (15 Nov) |
| 07 | Board (kanban) | `/projects/:id/board` | Work | ✅ v2 + 07b, 07c (16 Nov) |
| 08 | Backlog + sprint planning | `/projects/:id/backlog` | Work | ✅ v2 + 08b, 08c (17 Nov) |
| 09 | Start / complete sprint dialogs | modals on Backlog | Work | ✅ 09a, 09b, 09c (17 Nov) |
| 10 | Issue detail drawer | over Board / Backlog / Issues | Work | ✅ v3 + 10b, 10c v3, 10d v1 (18 Nov) |
| 11 | Issue full page | `/projects/:id/issues/:issueId` | Work | ✅ v4 + 11b (19 Nov) |
| 12 | Create issue dialog | modal from + Create | Work | ✅ v3 + 12b v2, 12c v2 (20 Nov) |
| 13 | Issues workspace (saved views, bulk edit) | `/issues` | Work | ✅ v2 + 13b, 13c v2 (20 Nov) |
| **C — Plan** | | | | |
| 14 | Timeline (Gantt) | `/projects/:id/timeline` | Plan | ✅ v4 + 14b–14e (4 Dec) |
| 15 | Calendar | `/projects/:id/calendar` | Plan | ✅ + 15b, 15c, 15d (13 Dec) |
| **D — Measure** | | | | |
| 16 | Project reports | `/projects/:id/reports` | Insights | ✅ + 16b (13 Dec) |
| 17 | Dashboards + Add widget drawer | `/dashboards` | Insights | ✅ + 17b, 17c, 17d, 17e (13 Dec) |
| **E — People & time** | | | | |
| 18 | Workload overview | `/workload` | People & time | ✅ + 18b, 18c, 18d, 18e (13 Dec) |
| 19 | Workload people detail | `/workload/people` (+ `/workload/projects`) | People & time | ✅ + 19b, 19c, 19d (13 Dec) |
| 20 | My team | `/my-team` | People & time | ✅ + 20b, 20c (13 Dec) |
| 21 | My timesheet (Draft, Blocked, Approved, No-HR) | `/timesheets` | People & time | ✅ + 21b, 21c, 21d, 21e, 21f, 21g, 21g2, 21h, 21i (13 Dec) |
| **F — Configure** | | | | |
| 22 | Project settings | `/projects/:id/settings` | Work | ✅ + 22b, 22c, 22d, 22e, 22f, 22g, 22h, 22i (13 Dec) |
| 23 | Automations + rule builder + recurring work | Project settings tabs | Platform | ✅ + 23b, 23c, 23d, 23e, 23f, 23g (13 Dec) |
| 24 | Admin: Organization, Users, Teams | `/admin/*` | Admin | ✅ + 24b, 24c, 24d, 24e, 24f, 24g (13 Dec) |
| 25 | Admin: Custom fields, Feature flags, Audit log, Code | `/admin/*` | Admin | ✅ + 25b, 25c, 25d, 25e, 25f, 25g, 25h (13 Dec) |
| 26 | Developer: API tokens, Webhooks | `/developer` | Platform | ✅ + 26b, 26c, 26d, 26e, 26f, 26g (13 Dec) |
| 27 | Profile + notification preferences | `/profile` | Personal | ✅ + 27b, 27c, 27d, 27e, 27f (13 Dec) |
| 28 | System states: 404, error, empty, loading, toasts | `not-found`, `error` | Overview | ✅ + 28b, 28c, 28d, 28e, 28f (13 Dec) |

Timesheets (21) are live in production (`/timesheets`, module doc `37_timesheets.md`); the PDF's "V2, no route yet"
note is out of date. Design 21 against the shipped module and its approved four-state mockup, and invent nothing it
doesn't support.

## Screen prompts

Paste one prompt per Stitch session, after the foundation. Features come from `docs/02_Modules`. Before sending,
write `NN-slug/brief.md` with the real rules from the module doc and sample data consistent with earlier screens.

### Phase A — Arrive

#### 01 · Sign in

```text
SCREEN 01 — EAGLES Sign in (/sign-in). Module scheme: Welcome — accent
Azure #1297FD, ice tint #E6F4FE, page #FCFCFC. No sidebar or top bar on
this screen.
Layout: split 1440 px screen. Left 55%: a soft sky-gradient brand panel
(#E6F4FE → #8BCAF9 → #40AAF8 diagonal, very subtle) with large rounded
EAGLES logo, the line "Plan, track and ship work — together." and a
floating, tilted 28 px-radius preview card of the Home screen (KPI tiles
+ burn-up chart) with a soft shadow. Right 45%: white panel with a
centred 440 px sign-in card (radius 28).
Card content: logo mark, "Sign in to EAGLES", subtitle "Use your company
account." Two full-width pill buttons: "Continue with Google" and
"Continue with Microsoft" (white, 1 px border, provider icon). Divider
"or". Collapsed link "Sign in with email and password" that expands into
email + password pill inputs, "Forgot password?" link and a blue pill
"Sign in" button.
Footer: "Need access? Ask your EAGLES admin." and a small privacy link.
Draw three extra small artboards of the card in error state, each with a
coral-tinted rounded inline alert and icon: "Your email domain isn't
allowed in this workspace", "This account has been deactivated — contact
your admin", "Email or password is incorrect".
```

#### 02 · Home (the shell template)

```text
SCREEN 02 — EAGLES Home (/home) for Arin Yadav. Module scheme: Overview
— accent Eagle Blue #2F7EDA, tint #EAF2FC. This screen defines the shell
every other screen reuses; draw sidebar, top bar and header with care.
Header: sun icon chip, "Good morning, Arin", subtitle "5 issues due this
week · 2 blocked · Sprint 24 ends Tuesday". Right: pill date-range "9–15
Nov 2026", segmented pill "This week | Sprint | 30 days", ghost pill
"Customize".
Row 1 — five KPI tiles: My open issues 12 (▼3 green), Due this week 5 (2
today), In review 4, Blocked 2 (▲1 coral), Done this sprint 18 (▲6).
Row 2 — 8 cols: "Sprint 24 burn-up" hero card: 42 / 62 pts with green
pill "12 pts ahead vs Sprint 23"; line chart days D1–D10 (blue 2 px line
with gradient fill, dashed gray Sprint 23, dashed thin Ideal), hover
tooltip at D7, legend; below, three mini-stats on a 20 px-radius inset:
Stories 24 pts (green bar), Tasks 12 pts (blue), Bugs 6 pts (coral). 4
cols: "Your sprint share" ring 69% (18 of 26 pts), Remaining 8 pts /
Days left 4, and a periwinkle Insight card "Scope grew 18% since
planning — 3 issues added Wednesday" with "Review added issues".
Row 3 — 8 cols: "My work" card with pill tabs Assigned 12 | Created 7 |
Mentioned 3 and a 6-row table (type square, mono key, title, project,
status pill, priority icon+word, points, due — overdue in coral). 4
cols: "Needs your attention" list: blocked, review requested, overdue,
mention — each with a round tinted icon chip, key, title, reason, time.
Row 4 — 8 cols: "Continue working" + "Starred projects" (4 project tiles
with coloured rounded code chip, open count, sprint progress pill bar).
4 cols: "This week's time" — 34h 30m / 40h, 7 rounded gray bars with
today (Fri) in blue and a dark pill "3h 30m so far", Draft amber pill,
Billable/Non-billable chips, "Open my timesheet".
Row 5 — 8 cols: Recent activity feed (avatar, sentence with mono key,
quoted comment, time). 4 cols: Today agenda with coloured 4 px time
bars.
Also draw: the same Home in a loading state (skeleton shimmer pills) as
a second artboard.
```

#### 03 · Command palette (⌘K)

```text
SCREEN 03 — EAGLES Command palette overlay (⌘K) over a dimmed Home.
Module scheme: Overview (Eagle Blue).
A 680 px wide, 28 px-radius floating palette, top third of the screen,
24% scrim with blur. Top: large search input "Search or jump to…" with
search icon and an "Esc" key chip. Typed query: "login".
Results grouped with caption headers: ISSUES (4 rows: type square, mono
key, highlighted match in title, project, status pill; first row
selected with #EAF2FC pill highlight), PROJECTS (2 rows with code
chips), PEOPLE (2 rows with avatars), ACTIONS ("Create issue", "Go to
Board", "Open my timesheet" with shortcut chips like C, G B).
Footer strip: "↑↓ to navigate · ↵ to open · ⌘↵ open in new tab".
Second artboard: empty-query state showing Recent (5 items) and Quick
actions. Third: no-results state "No matches for 'xyz' — try a key like
EAG-1423".
```

#### 04 · Inbox / notifications

```text
SCREEN 04 — EAGLES Inbox (/notifications) + bell popover. Module scheme:
Overview (Eagle Blue). Sidebar "Inbox 4" active.
Header: inbox icon chip, "Inbox", subtitle "4 unread". Right: segmented
pill "All | Unread | Mentions | Assigned", ghost pill "Mark all as
read".
Body: one wide card, list grouped by Today / Yesterday / Earlier this
week. Each 64 px row: round avatar or icon chip, sentence ("Priya Sharma
mentioned you in EAG-1398", "Rahul Mehta changed EAG-1389 to In review",
"You were assigned EAG-1376", "EAG-1290 is done — EAG-1356 is
unblocked", "New comment on EAG-1423"), issue title in muted text,
relative time, unread blue dot. Notification types: Assigned, Mentioned,
Status changed, Comment added, Unblocked (green). Hover row shows "Mark
read" and "Open".
Right 360 px rail: filter by project chips + "Notification settings"
link.
Second artboard: the top-bar bell popover (16 px radius, 400 px wide)
showing the latest 6 with "View all in Inbox". Third: empty "You're all
caught up" state with a friendly rounded illustration in blue tint.
```

### Phase B — Do the work

All Work screens share a project header: project code chip (sky tint, glyph `#1679C2`), project name with star,
member avatar stack, and a view switcher **Issues · Board · Backlog · Timeline · Calendar · Reports · Settings**.

#### 05 · Projects list + Create project

```text
SCREEN 05 — EAGLES Projects (/projects). Module scheme: Work — accent
Sky #40AAF8 (glyph #1679C2), tint #E6F4FE. Sidebar "Projects" active.
Header: folder chip, "Projects", subtitle "9 projects · 5 starred".
Right: pill search "Filter projects", segmented pill "Active |
Archived", grid/list toggle, blue pill "+ New project".
Starred row: 4 large project cards (24 px radius): coloured rounded-
square code chip (PL, DS, MA, AN), name, description, lead avatar +
member stack, "24 open · 3 in review", active sprint name with pill
progress bar and %, star filled.
All projects: table card — name + key chip, lead, members, open issues,
active sprint, last activity, status pill (Active green / Archived
umber), star, row "…" menu (Settings, Archive).
Second artboard: "Create project" dialog (28 px radius, 560 px): name,
key (auto-generated, mono, editable, "PL"), description, lead picker,
colour swatch row of 6 round swatches, visibility note "Visible to
everyone in the organization", Cancel ghost pill + blue "Create project"
pill. Inline validation on key already in use.
Third: empty state "No projects yet — create the first one" with sky-
tint illustration.
```

#### 06 · Project home: issues list

```text
SCREEN 06 — EAGLES project "Platform" issues list (/projects/pl/issues),
the project's default view. Module scheme: Work (Sky).
Project header with "Issues" active in the view switcher; right side:
blue pill "+ Create issue".
Filter bar in ONE row of pill chips: search, Type, Status, Assignee
(avatar facepile picker), Priority, Labels, Epic, Sprint, "Has
estimate", "+ Filter", Clear; right: Group by
(None/Status/Assignee/Epic), Sort, density toggle, column picker.
List grouped by status with collapsible group headers (status pill +
count): rows show checkbox, type square, mono key, title, label chips,
epic chip (periwinkle), subtask count "2/5", blocked badge (coral,
"Blocked by 1"), assignee avatar, priority icon, points, due date,
custom field "Customer" column.
Inline "+ Add issue" row at the end of each group. Clicking a row opens
the issue drawer (screen 10).
Second artboard: empty filter result "No issues match these filters"
with a Clear filters pill.
```

#### 07 · Board

```text
SCREEN 07 — EAGLES Board (/projects/pl/board) for Sprint 24. Module
scheme: Work (Sky). View switcher on "Board".
Sprint strip under the header: "Sprint 24 · 9–18 Nov · 4 days left",
goal text, pill progress 42/62 pts, avatars, "Complete sprint" secondary
pill.
Filter bar (one row of pills): search, Assignee facepile toggles, Type,
Priority, Labels, Epic, "Only my issues", "Blocked only"; right: Group
by Swimlane (None/Assignee/Epic), board settings.
Columns are project statuses in order: To do, In progress, In review,
QA, Done — each a #EDEFF3 well with 20 px radius, header with status
colour dot, name, count, WIP limit "4/5" (amber when exceeded with
icon), "+" add.
Cards (white, 16 px radius, 12 px padding): type square + mono key, 2-
line title, label chips, epic chip, footer with priority icon, story-
point pill, due date (coral if overdue), subtask "3/5",
attachment/comment counts, assignee avatar. One card shows a coral
"Blocked by 2" badge. One card is mid-drag: lifted with shadow, 2° tilt,
dashed blue drop slot in another column.
Done column cards slightly muted with strike-free checkmark.
Second artboard: Board with Swimlanes by Assignee. Third: read-only
Viewer state (no drag handles, banner "You have view access").
```

#### 08 · Backlog + sprint planning

```text
SCREEN 08 — EAGLES Backlog (/projects/pl/backlog). Module scheme: Work
(Sky). View switcher on "Backlog".
Top: Sprint section card (24 px radius): "Sprint 24" with Active green
pill, goal, dates 9–18 Nov, duration "10 days", "14 issues · 62 pts",
pill progress bar, status mini-bar (To do / In progress / Done
segments), button "Complete sprint". Rows inside (flat, 44 px): drag
grip, type, key, title, labels, epic, assignee, status pill, points, "…"
menu (Open, Move to sprint ›, Move to backlog).
Second sprint card: "Sprint 25" Planned (gray pill), "Start sprint" blue
pill, drop zone dashed when empty "Drag issues here to plan Sprint 25".
Below: Backlog card "Backlog · 38 issues · 112 pts" with inline create
row "+ What needs to be done?" (type picker + title + Enter), ranked
rows with drag grips, epic filter chips at top, "Create sprint" ghost
pill.
Right rail 320 px: Epics panel — list of epics with periwinkle progress
bars and issue counts; clicking filters.
Show one row being dragged from Backlog into Sprint 25 with a blue
insertion line.
Sticky bottom bulk bar when 3 rows are selected: "3 selected · Move to
sprint · Priority · Assignee · Clear".
```

#### 09 · Start / complete sprint dialogs

```text
SCREEN 09 — EAGLES sprint lifecycle dialogs over a dimmed Backlog.
Module scheme: Work (Sky). Two artboards.
A) "Start Sprint 25" dialog (28 px radius, 520 px): sprint name, goal
textarea, start date and end date pill pickers with "2 weeks" duration
chips (1w / 2w / 3w / custom), summary "12 issues · 48 pts · team
capacity 52 pts" with a teal capacity bar, warning row if any issue is
unestimated ("3 issues have no estimate" amber), Cancel + blue "Start
sprint".
B) "Complete Sprint 24" dialog: big ring 42/62 pts done (68%), two stat
pills "11 issues done" (green) and "3 issues open" (amber), choice "Move
open issues to: [Sprint 25 ▾] / Backlog" as a pill select, list of the 3
open issues, note "Completed sprints can't be reopened", Cancel + blue
"Complete sprint".
```

#### 10 · Issue detail drawer

```text
SCREEN 10 — EAGLES Issue detail drawer over the Board. Module scheme:
Work (Sky). Drawer 600 px wide on the right, 28 px radius on leading
corners, board dimmed behind.
Drawer header: breadcrumb "Platform / EAG-1423", icons: copy link,
expand to full page, watch, "…", close.
Title (editable, 22 px), then a row of pill controls: Status pill
dropdown "In progress" (lists project statuses; unreachable ones
disabled with reason), Assignee, Priority, Points, Sprint.
Tabs (pill): Details | Comments 6 | Activity | Time.
Details tab: description in an editable rich-text area with "Add a
description" placeholder style; Subtasks panel (pill progress "3 of 5
done", rows with type/key/title/assignee/status, inline "+ Add subtask"
with "More options"); Linked issues grouped by sentence headings
"Blocked by", "Blocks", "Relates to" with "+ Link issue"; Attachments
drop zone (dashed, 20 px radius) + 2 file rows.
Right-side metadata column inside the drawer (or below on narrow):
Reporter, Labels chips + add, Components, Epic, Due date, Start date,
custom fields (Customer: "Northwind Retail", Environment: Production),
Created/Updated.
Second artboard: drawer on the Comments tab — composer with @mention
autocomplete open, threaded comments with 3 replies indented and "View
all 7 replies", edited marker.
```

#### 11 · Issue full page

```text
SCREEN 11 — EAGLES Issue full page (/projects/pl/issues/EAG-1423).
Module scheme: Work (Sky).
Breadcrumb: Platform › Epic EAG-1300 Auth revamp › EAG-1423. Title
large, status pill, actions: Watch, Share, "Repeat this…", "…" (Convert
to subtask, Move, Delete).
Two columns: main 2/3 and a sticky metadata rail 1/3 (cards with 24 px
radius).
Main: Description (rich text with a code snippet and checklist);
Subtasks panel (progress, rolled-up remaining "6h 30m", rows, inline
add); Linked issues (grouped by sentence); Development panel (periwinkle
Platform accent): branch "feature/EAG-1423-sso-redirect", 3 commits,
merge request "!482 Open" with status pill and link-out icons, empty-
state explanation of branch naming; Attachments; Comments thread with
composer; Activity history toggle.
Rail: Details card (assignee, reporter, priority, points, sprint, epic,
labels, components, start/due dates), Custom fields card (required field
missing shown with amber marker), Time tracking card: Estimate 8h ·
Logged 6h 30m · Remaining 1h 30m, pill bar (over-logged shown coral),
"Log time" pill opening an inline form (duration "1h 30m", date, note)
and a log list with avatars.
```

#### 12 · Create issue dialog

```text
SCREEN 12 — EAGLES Create issue dialog opened from the top-bar "+
Create". Module scheme: Work (Sky). Dialog 720 px, 28 px radius, over
dimmed Board.
Top row of pill selects: Project "Platform", Issue type with coloured
type squares (Epic, Story, Task, Bug, Subtask).
Fields: Summary (large input), Description (rich text with toolbar),
then a 2-column grid of pill fields: Assignee ("Assign to me" link),
Priority, Story points, Sprint, Epic, Labels (chips + create),
Components, Start date, Due date, Estimate ("1h 30m" format hint),
custom fields for this project (Customer select — required asterisk).
Footer: checkbox "Create another", ghost "Cancel", blue pill "Create
issue" with ⌘↵ hint.
Second artboard: validation state (summary empty, required custom field
missing) with coral helper text. Third: success toast "EAG-1431 created
· View" bottom centre.
```

#### 13 · Issues workspace (saved views + bulk edit)

```text
SCREEN 13 — EAGLES Issues (/issues), cross-project. Module scheme: Work
(Sky). Sidebar "Issues" active.
Left view rail 260 px inside the page (white card, 24 px radius): MY
VIEWS ("My open work" active pill, "Due this week", "Unestimated"),
SHARED VIEWS ("Platform bugs", "Release 2.4"), "+ New view".
Main: header "My open work" with "Save" / "Save as…" pills appearing
because the filter changed (show a small "Unsaved changes" dot), share-
link icon.
Filter bar one row: Project, Type, Status, Assignee, Priority, Labels,
Has estimate, Due, + Filter.
Table with Project column first (code chip), then type, key, title,
status, priority, assignee, points, estimate, due, updated. 3 rows
selected via checkboxes.
Sticky bottom action bar (dark #16181D pill, 28 px radius, centred): "3
selected · Status ▾ · Priority ▾ · Assignee: Me / Unassign · Apply ·
Clear".
Second artboard: result toast "37 updated · 1 unchanged · 2 couldn't be
changed" in amber warning style listing EAG-1290 and EAG-1301 with
reasons. Third: "Save view" dialog (name, visibility Private/Shared pill
toggle).
```

### Phase C — Plan

#### 14 · Timeline

```text
SCREEN 14 — EAGLES Timeline (/projects/pl/timeline). Module scheme: Plan
— accent Violet #7A5CD6, tint #F1EDFB. Project header with "Timeline"
active.
Toolbar row: zoom segmented pill "Day | Week | Month" (Week active),
"Today" pill, filters (Epic, Assignee, Type), header counter "2
impossible dependencies" in a coral pill, "Unscheduled 6" toggle.
Left fixed rail 320 px: rows with type square, mono key, title, grouped
under epics (collapsible, periwinkle epic rows).
Right scrolling grid: month + week headers, weekend columns tinted
#F9FAFB, a violet vertical "Today" line with a pill label, shaded named
sprint bands behind everything ("Sprint 24", "Sprint 25", very light
violet).
Bars: fully rounded pills, coloured by status (blue in progress, gray to
do, green done with strike-through title), epic roll-up bars outlined
only; resize handles at both ends visible on hover; one bar being
dragged with a ghost.
Dependency arrows: smooth curved SVG lines from blocker's right edge to
dependent's left edge; one arrow coral where the plan is impossible.
Right slide-in tray "Unscheduled" (white, 24 px radius): 6 undated
issues each with start/due pill inputs, "Schedule" button and one-click
"This week" chip.
Second artboard: Month zoom. Third: empty state "No dated issues yet —
add start and due dates or drag from Unscheduled".
```

**v4 fixes (from review of v3, 3 Dec 2026)** — send as one consolidated edit:
1. PL-157 (due Nov 28 only) must be a one-day bar ≥ 30 px wide with its key, not a grey "28" chip.
2. PL-145 bar label reads "PL-145" (it shows "145").
3. Move the "Dependency conflict" label and the AY avatar off PL-142's bar text; the conflict is already counted in the header pill.
4. Unscheduled tray rows become 44 px table rows with a column header row (KEY · TITLE · START · DUE · ACTION); "This week" is a chip.
5. Then 14b (dragging PL-150: ghost + date tooltip, must not hide the PL-145→PL-150 arrow) and 14c (no BLOCKS links notice + "Showing 200 of 236" truncation notice) as NEW screens copied from v4.

#### 15 · Calendar

```text
SCREEN 15 — EAGLES Calendar (/projects/pl/calendar). Module scheme: Plan
(Violet). View switcher on "Calendar".
Header row: "November 2026" large, ‹ › round icon buttons, "Today" pill,
segmented pill "Month | Week", filters.
Month grid (white card, 24 px radius): 7 columns Monday-first, 6 week
rows, days outside month dimmed, weekend cells tinted, today (13) as a
filled violet circle.
Issue bars as rounded pills coloured by status with a priority dot, mono
key and title; multi-day bars span cells with continuation arrows at
week edges; done bars struck through; "+3 more" pill opening a 16 px-
radius popover listing that day.
Right sidebar 300 px (not below): "Unscheduled · 8" list of draggable
cards with a grip and a keyboard-friendly date pill input; one card
being dragged with the target day cell highlighted violet tint.
Second artboard: Week view with time-less day columns and stacked pills.
```

### Phase D — Measure

#### 16 · Project reports

```text
SCREEN 16 — EAGLES Reports (/projects/pl/reports). Module scheme:
Insights — accent Umber #845C58, tint #F5EEED. Chrome stays grayscale so
charts carry colour. View switcher on "Reports".
Header right: date range pill, "Export" ghost pill.
Grid of report cards (24 px radius), every chart with a readable axis,
gridlines, legend, and a basis line ("across 37 issues in the last 30
days"):
1) Sprint burndown (8 cols): sprint picker pill "Sprint 24 ▾" and toggle
pill "Points | Issues | Hours"; remaining (blue line + gradient) vs
ideal (dashed); today marker; under it the caveat "3 issues added mid-
sprint · 2 unestimated".
2) Cycle time (4 cols): a KPI card — "3.4 days" median, delta pill vs
previous 30 days, sample "37 issues".
3) Velocity (6 cols): rounded bars for last 6 sprints in blue, a dashed
average line with label "avg 54 pts", value labels on bars, explicit
zero shown as a thin baseline marker.
4) Status breakdown (6 cols): donut ordered by workflow (To do gray, In
progress blue, In review periwinkle, Done green, Blocked coral) with
centre total "148" and a legend showing count + %.
Second artboard: empty state "No completed sprints yet — velocity
appears after your first sprint" versus a genuine zero.
```

#### 17 · Dashboards + Add widget

```text
SCREEN 17 — EAGLES Dashboards (/dashboards). Module scheme: Insights
(Umber). Sidebar "Dashboards" active.
Left rail inside page (white card, 24 px radius): MY DASHBOARDS
("Platform health" active, "My week"), SHARED ("Leadership weekly", "QA
board"), "+ New dashboard".
Header: "Platform health", owner avatar + "Shared with Engineering",
pills: "Edit" toggle (ClickUp-style), "Share", blue "+ Add widget".
3-column grid of widget cards with equal heights per row: KPI "Open bugs
23" with delta; line chart "Created vs resolved (8 weeks)"; bar "Issues
by assignee" (gray bars, top one blue); donut "By priority"; list
"Oldest blocked issues" (5 rows); table "Due this week". Each card
footer states its basis: "Filter: Platform · type = Bug · 3 projects".
EDIT MODE artboard: each card shows a drag grip, pencil and "…", dashed
outline, one card being dragged; a dashed "+ Add widget" placeholder
tile at the end.
ADD WIDGET artboard: right drawer 480 px, 28 px radius: search, category
chips (Numbers, Charts, Lists, Tables), widget cards each with a rounded
preview thumbnail, title, one-line description, "#Performance" chip and
a small blue "Select" pill; then the configure step: type, title, size
(S/M/L pills), breakdown dimension, Source either/or toggle "Build a
filter | Use a saved view".
Read-only artboard: a shared dashboard owned by someone else shows no
Edit/Add, and a small banner "Owned by Priya Sharma".
```

### Phase E — People & time

Capacity colours for this phase: under = ice `#8BCAF9`, healthy = teal `#1A9C95`, near limit = amber, over = coral
with a border and a % label. Heat cells step through warm greys (`#EEECEC → #D7D6D7 → #B6B5B5`) before turning teal.

#### 18 · Workload overview

```text
SCREEN 18 — EAGLES Workload (/workload) for team manager Rohit Mehra.
Module scheme: People & time — accent Teal #1A9C95, tint #E6F5F4.
Sidebar "Workload" active.
Header: gauge chip, "Workload", subtitle "Engineering · 17 people".
Right: Team pill select "Engineering ▾", horizon segmented "2w | 4w |
8w", "Export".
Row 1 — 4 KPI tiles: Team capacity 640h, Committed 586h (92%),
Overloaded 3 people (coral), Has room 5 people (teal).
Estimate-coverage banner (amber tint, 20 px radius, icon): "14 open
issues have no estimate — load may be understated" with link "Review
unestimated →".
Grid: left column (4 cols): "Team mix" donut by work type with legend;
"People at a glance" bands (Overloaded / Healthy / Has room) with avatar
stacks and counts; "Overloaded" top-3 list with load % pills; "Has room"
top-3. Right (8 cols): "Weeks queued per person" horizontal rounded bars
per person (teal, amber over 3 weeks, coral over 5), sorted; "Project
balance" top-5 projects by committed hours with stacked rounded bars and
"View all 12 projects →".
Every card ends with a "View all →" link to a route, never an in-page
scroll.
```

#### 19 · Workload people detail

```text
SCREEN 19 — EAGLES Workload › People (/workload/people?teamId=eng).
Module scheme: People & time (Teal).
Back link "‹ Workload" in the header row, title "People · Engineering".
Heat grid card (24 px radius): sticky left column with avatar, name,
role, capacity "40h/wk"; columns = next 8 weeks (week of 16 Nov
highlighted); each cell a 16 px-radius rounded tile with hours "36h" and
fill stepping from warm grey to teal by load; over-capacity cells coral-
bordered with "112%" label; leave weeks hatched with "Leave" label.
Rows grouped by band (Overloaded, Healthy, Has room) with collapsible
headers.
One row expanded (deep-linked ?person=priya): Priya's focus list — her
assigned issues with key, title, project chip, estimate, due, and a mini
stacked bar per project.
Second artboard: Workload › Projects (/workload/projects) — full ranked
table of projects with committed hours, people count, and a rounded
stacked bar.
```

#### 20 · My team

```text
SCREEN 20 — EAGLES My team (/my-team) for a manager. Module scheme:
People & time (Teal). Sidebar "My team" active.
Header: people chip, "My team", subtitle "Platform squad · 8 reports".
Right: "Open workload" pill.
Top: 3 KPI tiles — Open issues across team 64, Due this week 17, Blocked
4.
People grid of 8 person cards (24 px radius): large round avatar, name,
role, email, team chip, a mini load bar with %, "Open 9 · In review 2 ·
Blocked 1" pills, "View work" link.
Right rail: "Sub-teams" list (Mobile, Web) with managers.
Second artboard: list/table variant of the same people.
```

#### 21 · My timesheet (four states)

```text
SCREEN 21 — EAGLES My timesheet (/timesheets). Module scheme: People &
time (Teal). Sidebar "Timesheets" active. Top bar shows a running timer
pill "▶ Atlas Web App · ATL-142 · 00:42:18".
Header: "My timesheet", week navigation ‹ ›, pill "Mon 16 – Sun 22 Nov
2026", "This week" pill, state pill on the right.
Info row (20 px radius inset): Approvers "Rohit Mehra, Priya Sharma";
Deadline "Mon 23 Nov, 11:00 (due in 2 days)" amber.
Summary row: "Logged 25h 30m / 24h expected" with pill progress bar and
"106%" coral pill; Billable 18h 30m; Non-billable 6h.
Grid card: columns # | Work item (type icon, key + title, project ·
client, Billable/Non-billable chip) | Mon–Sun day columns | Total. Today
column tinted #EAF2FC; Thu = "Leave" and Fri = "Holiday" tinted green
with labels; weekend tinted; overtime cell "3h 30m" coral on coral tint;
a cell needing a note shows a coral-bordered pill with an icon; pinned
recurring rows (Daily stand-up, Planning & grooming) with a pin icon;
row "…" menu (Unpin recurring, Edit, Duplicate, Move up/down, Remove).
Footer: "+ Add row", "Copy last week", "Manage recurring", "Autosaved
just now ✓", blue pill "Submit timesheet".
Draw FOUR artboards:
1) Draft (amber pill) as above.
2) Submit blocked — right panel "Can't submit timesheet" listing
"Missing required note → Go to cell" and "Client is required → Go to
row", disabled "Fix issues to submit".
3) Approved & Locked — green "Approved" + umber "Locked" pills, approver
rows with timestamps "Approved · Tue 18 Nov 10:24", grid read-only,
"View approval history", disabled "Edit timesheet".
4) No HR integration — blue info banner "Leave & holidays aren't synced
from HR. Expected hours assume a 5-day week." with "Integrate HR →"; 40h
expected.
```

> Before sending 21: check every element against the shipped module (`37_timesheets.md`) — e.g. running timer,
> clients, recurring rows, HR integration — and drop anything the module doesn't support.

### Phase F — Configure

Settings screens use one pattern, Google Admin-style: a left section list (pill nav, 240 px) inside the page, and
stacked setting cards on the right, each with a title, a one-line explanation and its controls.

#### 22 · Project settings

```text
SCREEN 22 — EAGLES Project settings (/projects/pl/settings). Module
scheme: Work (Sky). View switcher on "Settings"; visible to Project Lead
and Org Admin.
Left section nav: General, Members, Statuses & workflow, Labels,
Components, Custom fields, Automations, Recurring work, Code.
General: name, key (read-only mono with reason), description, lead,
colour swatches, status Active/Archived; Danger zone card with coral
outline: Archive project, Delete project.
Second artboard — Members: table (avatar, name, email, role pill select
Lead/Member/Viewer, added date, remove), "+ Add member" pill with org-
user search.
Third — Statuses & workflow: list grouped by category (To do / In
progress / In review / Done) with drag grips, round colour swatch,
inline-editable name, category select, issue count, "Default" chip,
delete (asks where issues go); "+ Add status". Below: "Enforce
transitions" switch ON revealing a from→to matrix of rounded checkboxes
with dashes on the diagonal.
Fourth — Labels & Components: label chips with colour, usage count,
rename/recolor/delete; components table with lead and default assignee.
Fifth — Custom fields: two-column enable/disable list (Available |
Enabled with drag order), each field showing type icon and required
marker.
```

#### 23 · Automations, rule builder, recurring work

```text
SCREEN 23 — EAGLES Automations (Project settings › Automations). Module
scheme: Platform — accent Periwinkle #637AD5, text #4B5FBF, tint
#EEF0FB.
Rule list card: rows with name, plain-English summary "When status
changes → if type is Bug → assign to Priya", enable switch, last run
outcome pill (Success green / Skipped gray / Failed coral) and time; "+
New rule".
Second artboard — Rule builder: three stacked rounded sections WHEN / IF
/ THEN joined by a soft vertical connector line with round nodes; WHEN:
trigger pill select (Issue created, Status changed, Assignee changed,
Priority changed); IF: condition rows "Type is Bug" + "Priority is High
or Highest" with + Add condition; THEN: action rows "Assign to Priya
Sharma", "Add comment…", "Notify watchers" with + Add action. Right:
live sentence preview card. Footer Save / Cancel.
Third — Run log: newest first, one sentence per row, colour-coded
outcome pill, timestamp, link to issue.
Fourth — Recurring work: list with name, "Every Monday at 09:00 ·
Asia/Kolkata", next run, created count, pause switch; builder panel with
frequency pills, fields to stamp, end condition, and "Next 3 runs: Mon
16 Nov, Mon 23 Nov, Mon 30 Nov".
```

#### 24 · Admin: Organization, Users, Teams

```text
SCREEN 24 — EAGLES Admin console (/admin). Module scheme: Admin — accent
Lavender ink #5E5A73, tint #F1F0F4. Sidebar "Admin" active. Only Org
Admins see this.
Left section nav: Organization, Users, Teams, Custom fields, Feature
flags, Audit log, Code.
Organization: name, allowed email domain(s) as chips, working week (Mon–
Fri pills toggled), time zone, default sign-in methods (Google,
Microsoft, Email switches).
Second artboard — Users: header stats (148 active, 6 deactivated, 4
admins); search + Role and Status filter pills; table: avatar, name,
email, role pill (Admin lavender / Member gray), status (Active green /
Deactivated gray), last login, "…" (Change role, Deactivate/Reactivate;
hidden for the last admin with tooltip). "Invite user" blue pill opens a
dialog: emails as chips, role select, projects to add.
Third — Teams: tree list with parent/child indentation, manager avatar,
member count; side panel to edit (name, manager select, parent select,
add/remove members).
```

#### 25 · Admin: Custom fields, Feature flags, Audit log, Code

```text
SCREEN 25 — EAGLES Admin console, governance sections. Module scheme:
Admin (Lavender ink). Four artboards with the same left section nav.
1) Custom fields library: table name, type icon (Text, Number, Select,
Multi-select, Date, User), options preview chips, required, used in N
projects; type shown read-only after creation with an info tooltip; "+
New field" dialog.
2) Feature flags: rows with flag name (mono), description, owner,
effective state switch, "Overridden" chip, "Reset" link.
3) Audit log: filter pills (Actor, Action, Entity, Date range), table
newest first: time, actor avatar, sentence ("Arin Yadav changed role of
Rahul Mehta to Admin"), entity link, IP; pagination pills; row expands
to show a before/after diff in a 16 px-radius mono panel.
4) Code connections: GitHub/GitLab connection cards (provider logo,
status pill, connected repos count), webhook URL with copy, events
checklist, "On merge: move issue to Done" select, backfill panel with
progress bar.
```

#### 26 · Developer: API tokens and webhooks

```text
SCREEN 26 — EAGLES Developer (/developer). Module scheme: Platform
(Periwinkle); code surfaces are dark #16181D with 20 px radius.
Tabs (pills): API tokens | Webhooks | Docs.
Tokens: table name, scopes chips (issues:read, issues:write,
projects:read), last used, expiry, revoke. "Create token" dialog. Second
artboard: the one-time secret screen — big dark mono field with the
token, copy pill, coral-tinted note "You won't see this again. Store it
somewhere safe."
Webhooks: cards with URL (mono), subscribed event chips, active switch,
signing secret (shown once), auto-disabled reason in amber when disabled
("Disabled after 20 failed deliveries").
Deliveries panel for one webhook: rows with event, status pill
(Succeeded green / Failed coral / Pending gray), attempts, response
code, error message, time; a row expanded shows request/response JSON in
a dark code panel.
Right rail: quickstart card with a curl example in a dark code block and
a link to the OpenAPI spec.
```

#### 27 · Profile and preferences

```text
SCREEN 27 — EAGLES Profile (/profile). Module scheme: Personal — accent
Ink #353536, tint #EBEDF1 (monochrome).
Three stacked cards, max 760 px wide on the left with a summary card on
the right:
1) Identity: large round avatar with Upload / Replace / Remove pills,
Name input, Email read-only with lock icon, "Save changes" blue pill
disabled until the name changes.
2) Notifications: "In-app notifications" switch that saves on flip (show
a small "Saved" check), plus a per-type list (Assigned, Mentioned,
Status changes, Comments, Unblocked) for future granularity, shown
greyed with "Coming soon" only if not yet built.
3) Access (read-only): org role pill, list of project memberships with
project chip, role pill and a link to each project.
Theme row: Light (selected) / Dark / System pills; Density: Comfortable
/ Compact.
```

#### 28 · System states

```text
SCREEN 28 — EAGLES system states kit. Module scheme: Overview (Eagle
Blue). One board of artboards, all inside the normal shell:
1) 404 — friendly rounded illustration (soft blue shapes, no
characters), "This page flew away", "Go home" pill + search.
2) Error boundary — "Something went wrong loading this view", "Try
again" pill, collapsible technical details, request id.
3) Empty states set: no projects, empty backlog, no notifications, no
dashboard widgets, no search results — each icon in a 64 px round tint
chip, one-sentence title, one line of help, one action.
4) Loading skeletons: KPI strip, table, board columns, chart card —
rounded shimmer pills.
5) Toasts: success "Issue moved to Done · Undo", warning bulk-edit
result, error "Couldn't save — someone edited this issue. Reload", all
dark pill toasts bottom-centre with 28 px radius.
6) Permission state: "You have view access to Platform" banner and
disabled controls with tooltip.
7) Dark mode preview of Home using dark tokens (#0F1115 canvas, #14161B
cards, #5B9BEB primary) as the opt-in theme.
```
