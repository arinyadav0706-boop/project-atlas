---
version: 3
name: EAGLES
description: >-
  Visual rules for EAGLES, the work-management platform. White pages, white
  cards with a thin border, one blue for action, and a small set of bright
  colours for charts, icons and status.
colors:
  # Text
  ink: "#0B0D12"
  ink-soft: "#2E3440"
  ink-muted: "#5F6672"
  # Surfaces and lines
  page: "#FFFFFF"
  card: "#FFFFFF"
  sunken: "#F8F9FA"
  track: "#F1F3F5"
  border: "#E8EAED"
  border-strong: "#D2D6DB"
  # Blue
  brand: "#2F7EDA"
  accent: "#1F63B8"
  accent-tint: "#EAF3FD"
  button-from: "#2B74D1"
  button-to: "#2160B8"
  # Categories: bright / ink / tint
  blue: ["#2F7EDA", "#1F63B8", "#EAF3FD"]
  orange: ["#F76707", "#C2410C", "#FFF0E6"]
  violet: ["#7950F2", "#6741D9", "#F3F0FF"]
  green: ["#40C057", "#267A38", "#EBFBEE"]
  pink: ["#E64980", "#C2255C", "#FDEBF2"]
  cyan: ["#15AABF", "#0B7285", "#E3FAFC"]
  # Status
  warning: ["#E59A2F", "#A85600", "#FFF4E6"]
  danger: ["#E8706E", "#C92A2A", "#FDEDEC"]
typography:
  sans: Inter
  mono: JetBrains Mono
rounded:
  badge: 6px
  control: 8px
  field: 10px
  menu: 12px
  card: 14px
  dialog: 16px
  pill: 9999px
---

# EAGLES design rules

Version 3, 2026-12-14. This is the only place that states the visual rules.
They come from the 28 approved screens in
[docs/05_UI/stitch](docs/05_UI/stitch/README.md), and they replace version 2 of
this file (slate canvas, 24px cards, Google Sans Flex) and the token values in
the older UI docs.

The values live in `src/app/globals.css` and `tailwind.config.ts`. Change them
there and here together. `src/tests/design-tokens.test.ts` checks the contrast
of every text pair below, in both themes.

When sources disagree, the order is: this file, then the screen's `brief.md`,
then its image, then the Stitch HTML.

## The rules that matter most

1. **White page, white cards.** A card is separated by a 1px border and an
   almost invisible shadow, not by a tinted page. No card inside a card.
2. **One blue for action.** Links, the primary button, the selected item, focus.
   One primary button per view.
3. **Bright colours are for charts, icon tiles, issue types and status.** Never
   for card backgrounds.
4. **Words use the ink shade.** Bright orange, green, pink and cyan are too pale
   to read as text, so each has a darker ink for words.
5. **Colour never works alone.** It always comes with an icon, a label or a
   position.
6. **Numbers are the strongest thing on the page**, in tabular figures. At most
   one hero number per card.

## Colour

### Text and surfaces

| Token (Tailwind) | Light | Use |
|---|---|---|
| `foreground` | `#0B0D12` | Titles, numbers, primary text |
| `foreground-soft` | `#2E3440` | Body text, secondary values |
| `muted-foreground` | `#5F6672` | Labels, captions, dates, table headers |
| `background`, `surface`, `canvas` | `#FFFFFF` | Page, cards, menus |
| `surface-sunken` | `#F8F9FA` | Table header, hovered row, board column, search field |
| `muted` | `#F1F3F5` | Segmented control track, neutral pill, progress track |
| `border`, `line` | `#E8EAED` | Card, field and table lines |
| `border-subtle` | `#F1F3F5` | Lines between rows inside a card |
| `border-strong` | `#D2D6DB` | Hovered field, checkbox outline |

No other grey is used for text. Placeholder text is `muted-foreground`.

### Blue

| Token | Light | Use |
|---|---|---|
| `accent` (alias `primary`) | `#1F63B8` | Links, selected text, words on a blue tint |
| `accent-tint` | `#EAF3FD` | Selected item, active chip, icon tile |
| `brand` | `#2F7EDA` | Logo, icons, focus ring, underline, switches, progress, first chart series |
| `bg-action` | `#2B74D1` to `#2160B8` | Primary button |

`#2F7EDA` with white text is 4.1:1, which is too low, so it never carries words.

### Category colours

Charts use them in this order. A seventh series becomes "Other" in
`muted-foreground`.

| Order | Name | Bright | Ink (words) | Tint | Issue type |
|---|---|---|---|---|---|
| 1 | `blue` | `#2F7EDA` | `#1F63B8` | `#EAF3FD` | Task |
| 2 | `orange` | `#F76707` | `#C2410C` | `#FFF0E6` | |
| 3 | `violet` | `#7950F2` | `#6741D9` | `#F3F0FF` | Epic |
| 4 | `green` | `#40C057` | `#267A38` | `#EBFBEE` | Story |
| 5 | `pink` | `#E64980` | `#C2255C` | `#FDEBF2` | Bug |
| 6 | `cyan` | `#15AABF` | `#0B7285` | `#E3FAFC` | Subtask |

Classes are `cat-blue`, `cat-blue-ink`, `cat-blue-tint` and so on. Issue types
have their own names (`type-epic`, `type-story`, `type-task`, `type-bug`,
`type-subtask`), so a chart and an icon can't drift apart.

### Status

| Meaning | Pill: text on tint | Icon or bar |
|---|---|---|
| To do, planned, neutral | `#2E3440` on `#F1F3F5` | `#ADB5BD` |
| In progress, active | `#1F63B8` on `#EAF3FD` | `#2F7EDA` |
| In review | `#6741D9` on `#F3F0FF` | `#7950F2` |
| Done, approved, healthy | `#267A38` on `#EBFBEE` | `#40C057` |
| Warning, draft, near a limit | `#A85600` on `#FFF4E6` | `#E59A2F` |
| Blocked, overdue, failed, over capacity | `#C92A2A` on `#FDEDEC` | `#E8706E` |

Projects can rename and add statuses. The pill shows the project's own name and
takes its colour from the status category.

**Priority** is an icon plus a word in `foreground-soft`: Highest is a double
chevron up in `#C92A2A`, High a chevron up in `#F76707`, Medium an equals sign
in `#2F7EDA`, Low a chevron down and Lowest a double chevron down in `#5F6672`.

### Where the approved images were adjusted

Four pairs in the approved images are below the 4.5:1 minimum for text. The
build uses the nearest shade that passes.

| Where | In the image | In the build |
|---|---|---|
| Primary button, light end | white on `#3B8BEB` (3.5) | white on `#2B74D1` (4.6) |
| Done pill | `#2B8A3E` on `#EBFBEE` (4.1) | `#267A38` (5.0) |
| Warning pill | `#B35C00` on `#FFF4E6` (4.4) | `#A85600` (4.8) |
| Blocked pill | `#C2413F` on `#FDEDEC` (4.49) | `#C92A2A` (4.8) |

Images also contain 8 to 10px text. The build never goes below 11px.

### Header chip

The page icon next to the title may use its area's accent. Nothing else does.
Overview and Work use blue, Plan violet `#7A5CD6`, Insights umber `#845C58`,
People teal `#1A9C95`, Admin slate `#5E5A73`. Personal pages (Profile) use the
neutral pill colours, `foreground-soft` on `muted`.

### Sign in is the exception

Sign in is the one page people see before the product, and Arin approved its
design on its own ([01-sign-in](docs/05_UI/stitch/01-sign-in/notes.md)). Only
there:

- the brand panel has a second gradient, dark blue to almost white;
- fields and buttons are 44px pills, and the card has 28px corners;
- the cards in the brand panel use text under 11px. They are a drawing of the
  product, scaled to fit the window and hidden from screen readers.

The form itself uses the normal tokens, so it follows the dark theme.

## Type

Inter everywhere. JetBrains Mono for issue keys and code. Weights are 400, 500
and 600. Sentence case, except table headers.

| Role | Class | Size / line | Weight |
|---|---|---|---|
| Hero number | `text-kpi` | 28 / 34 | 600, tabular |
| Page title | `text-page-title` | 22 / 28 | 600 |
| Card title | `text-section` | 15 / 22 | 600 |
| Body | `text-body` | 14 / 20 | 400 |
| Table cell, control | `text-control` | 13 / 18 | 400 or 500 |
| Label, issue key | `text-label` | 12 / 16 | 500 |
| Caption | `text-meta` | 12 / 16 | 400 |
| Table header, pill, count | `text-micro` | 11 / 15 | 600 |

## Shape, depth and spacing

| What | Corner |
|---|---|
| Buttons, search, filters, avatars, role pills | pill |
| Status pills, badges, project key chips | 6px |
| Segments, menu items, table pager | 8px |
| Form fields | 10px |
| Menus, popovers, stat icon tiles | 12px |
| Cards, panels, board columns, toasts | 14px |
| Dialogs | 16px |

| Shadow | Value | Use |
|---|---|---|
| `shadow-card` | `0 1px 2px rgba(16,24,40,.04)` | Cards |
| `shadow-card-hover` | `0 4px 12px rgba(16,24,40,.06)` | A card you can click |
| `shadow-pop` | `0 8px 24px rgba(16,24,40,.10)` | Menus, popovers, toasts |
| `shadow-overlay` | `0 20px 48px rgba(11,13,18,.18)` | Dialogs, drawers, a dragged card |

Spacing uses a 4px step. Page padding is 24px, the gap between cards 16px, and
card padding 16px by 20px.

## Layout

- **Sidebar:** a 64px white strip of icons. It opens to 248px over the page on
  hover or keyboard focus, so the page never moves. Items are 40px. The active
  one is `accent` on `accent-tint`. Links follow the person's role. The settings
  gear shows only for org admins.
- **Top bar:** 56px, on every page: search, notifications and account. The
  approved images draw it only on Home, but the other pages can't lose those
  three things.
- **Page header:** title on the left, at most one primary button on the right,
  tabs below.
- **Width:** content fills the window at 1280, 1440 and 1920. Only forms and
  settings have a reading width. The page never scrolls sideways; a wide table
  scrolls inside its card.
- **Lists are bounded:** a card shows the top few and the true total, with "View
  all" going to a page of its own.

## Components

Shared components are in `src/shared/components`. Screens use these and don't
make their own.

| Component | Rule |
|---|---|
| Button | Pill, 36px; 32px in toolbars, 28px in rows, 40px for a page's only action. One primary per view. Secondary is white with a border. A primary button that can't be used yet is grey, not pale blue: white on pale blue is unreadable |
| Search | Pill on `surface-sunken`, 36px |
| Form field | 10px corners, 36px, or 40px in dialogs. A problem shows under the field in `danger-ink` with an icon |
| Filter chip | 32px pill. Active is `accent` on `accent-tint`, with a button to remove it |
| Tabs | 13px with a 2px `brand` underline |
| Segmented control | `muted` track, white active segment. Arrow keys move between segments |
| Status pill | 22px, project's own status name, colour from the category |
| Type icon | A 16px line glyph in the type colour, no box, and the type as its accessible name |
| Project key chip | White letters on the ink shade of a category colour. The same project always gets the same colour |
| Stat tile | 120px, 40px icon tile on a tint, label, hero number, one line of context. No trend unless it is calculated |
| Section card | Title, count, body, "View all" |
| Table | 40px header on `surface-sunken`, 44px rows (36px compact), lines between rows |
| Pager | "Showing 1–50 of 312", rows per page, Previous, the pages already visited, Next. Lists page by cursor, so there is no jump to a page not visited yet |
| Bulk bar | Floats at the bottom centre while rows are selected, with the count, the actions and Clear |
| Dialog | 16px corners, dimmed page behind. One primary action at the bottom right |
| Drawer | 640px from the right |
| Tooltip | `#0B0D12` with white 12px text, 8px corners |
| Avatar | Photo, or white initials on a colour that is always the same for that person |
| Hours and minutes | Two fields, never a decimal |
| Empty state | 56px tinted icon tile, one sentence, one line on what will fill it, at most one action |
| Skeleton | The shape of the real content with a light sweep every 1.2 seconds |
| Toast | White card at the bottom right, 3px status bar on the left, icon, close button. 4 seconds, 8 with Undo, 10 for warnings and errors |
| View only | Neutral pill in the page header, with a tooltip saying who can give access |

Which icon means what: [09_Icon_Map.md](docs/05_UI/09_Icon_Map.md).

## Charts

- Category colours in the order above. Issue types and statuses always use their
  own colours.
- Grid lines are `border-subtle` and axis text `muted-foreground`. Ideal lines
  and "to do" use `#ADB5BD`.
- Bars have rounded tops. Every chart has a legend or direct labels.
- The area under a main line may fade from `brand` at 18% to nothing. The only
  other gradient in the product is the primary button.
- More detail: [03_Data_Visualisation.md](docs/05_UI/03_Data_Visualisation.md).

## Motion

150 to 250ms, ease-out. Content is never held back by an animation. With reduced
motion on, skeletons stand still and toasts only fade.

## Dark theme

Opt-in, and designed as values only: every token has a dark value that passes
the same contrast checks, but there are no separate dark designs. The page is
`#0F1115`, cards `#14161B`, menus `#1C1F26`, text `#ECEEF2`, and blue `#7DB1F2`
with dark text on it.

## Don't

- Put a saturated colour behind small text.
- Put a card inside a card, or give a list row its own shadow.
- Show a trend, forecast or suggestion that isn't calculated from real data.
- Use text under 11px, a decimal for time, or a pie chart with more than five
  slices.
