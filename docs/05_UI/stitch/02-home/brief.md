# 02 — Home · design brief (v7 onward)

This is my design brief for Home. Stitch versions are judged against it, and Stitch gets corrected until a version matches it.

## 1. What went wrong in v1–v6
- **The "nursery" look in v6:** five KPI cards, each filled with a different pastel. When every card has its own hue, nothing stands out and the page reads as a toy.
- **One flat navy for everything (v1–v3):** cards, chips and charts were all the same blue, so there was no hierarchy.
- **Too many equal-weight widgets:** ten cards of the same size in long stacks, all shouting at the same volume.
- **Cramped details:** issue keys and status chips wrapping onto two lines, heavy left borders on cards, faint grey text.

## 2. What the references actually do
I studied the mockups themselves, not just the hex codes.

**Shopeers dashboard (Dribbble), the main reference for EAGLES:**
- Light cool-grey page with white cards.
- KPI cards are **white** and compact. Each has the label at top left, a small blue icon at top right, a big number, a small green or red delta pill next to it, and a muted "vs. last period" line.
- The page uses **one brand colour (blue)**, plus green and red for up and down, and greys.
- Charts follow the rule **"highlight one, grey the rest"**. In "Most Day Active", all bars are grey and only today's bar is blue, with its value printed above it.
- The chart card has a hero number on the left ($446.7K and its delta) and the line chart on the right. An inset row underneath splits the total into three parts, each marked with a thin coloured underline bar.
- The header has the page title on the left. On the right: a date-range pill, a period dropdown, "Add widget", and one primary blue "Export" button.
- There's a segmented gauge for a single rate ("68% · on track for 80% target").
- The table is clean: ID, name with a thumbnail, numbers right-aligned, and coloured text for values. There are no heavy chips.

**Data Visualizations (Octet):**
- Every card follows one pattern: a title, a muted subtitle with the date range ("Data from 1–12 Apr"), and a small outlined "View report" button at top right.
- Hero numbers are large but regular weight, with a small green "↑2.1% vs last week".
- Colour lives **only inside the charts**: thin rounded bars, segmented dash progress bars, and tinted bubbles with saturated labels.
- Icon tiles are small tinted circles.

**Dashboard KPIs (Octet):**
- Only one or two hero cards get a tinted fill, all from **one colour family**. Everything else is white.
- Status in tables is a coloured dot plus a word, never a filled block.
- I'm taking the restraint from this one, not the purple.

## 3. Decisions for EAGLES Home

### Navigation (applies to every app screen)
- **Fixed left rail**, 72px wide, icons only. The rail stays put and only the content area scrolls.
- **On hover** it expands to 248px as an overlay (it doesn't push the page), with a soft shadow. Icon and label slide in over 180ms with an ease-out curve.
- **Active item:** a blue-tint pill (#EAF2FC) with a blue icon (#1B5FB8). In the collapsed state it shows as the tinted circle behind the icon.
- **Groups** are separated by thin dividers. The user avatar sits at the bottom.

### Colour roles
Pastel card fills, dark sections and gradient banners are not allowed.

| Role | Value |
|---|---|
| Canvas | #F4F6F9 |
| Card | #FFFFFF, 20px radius, 1px #EBEEF3 border, shadow 0 1px 2px rgba(16,24,40,.04) |
| Ink | #16181D |
| Secondary text | #5B6373 |
| Muted text | #8A93A6 |
| Brand | #276ECA. The gradient #2F7EDA→#1B5FB8 is only for the primary button and the highlighted bar or series. |
| Up | text #157F4A on #E7F6EE |
| Down | text #C2413F on #FDECEE |
| Warning | #B26A00 on #FDF3E3 |
| Categories (breakdowns only, max 4) | blue #276ECA, green #4BC58F, orange #F78555, violet #9A85B8 |
| Non-highlighted bars | #E7EAF0 |

### Typography (Google Sans Flex, tabular numbers)

| Element | Style |
|---|---|
| Page title | 24px semibold |
| Card title | 15px semibold |
| Subtitle | 12px muted |
| KPI number | 28px semibold |
| Hero number | 36px semibold |
| Label | 13px medium |
| Table text | 13px |
| Keys | monospace 12px, blue |

### Layout (1440px wide, content area 1368px, 24px gutters)
1. **Header:** "Good morning, Arin" (24px) with the subtitle "Sprint 24 · ends Tue 17 Nov". On the right: date pill "9–15 Nov", period select "This sprint", outlined "Customize", and the primary gradient button "+ Create issue".
2. **KPI row, 4 white cards:**

   | Card | Number | Delta | Caption |
   |---|---|---|---|
   | Open issues | 12 | ▼3 (green pill) | vs. 15 last week |
   | Due this week | 5 | 2 today (amber pill) | 1 overdue |
   | In review | 4 | — | avg turnaround 3.2h |
   | Blocked | 2 | ▲1 (red pill) | waiting on DevOps |

   Each card has a blue line icon at top right.
3. **Sprint 24 progress** (8 columns):
   - **Left:** hero "42 / 62 pts" with a green pill "▲ 12 vs Sprint 23".
   - **Right:** burn-up chart. Actual is a blue 2.5px line with a soft area, Sprint 23 is a grey dashed line, and today is marked.
   - **Inset row "Work mix":** Stories 24 pts (blue underline), Tasks 12 pts (green), Bugs 6 pts (orange).
4. **My week** (4 columns): "34h 30m / 40h" with an amber "Draft" pill. Seven bars Mon–Sun: all grey except Friday (today) in the blue gradient, with "3h 30m" above it. Footer: Billable 26h · Non-billable 8h 30m · "Open timesheet ›".
5. **My work table** (8 columns):
   - Tabs: Assigned / Created / Mentioned.
   - Columns: KEY · TITLE · PROJECT · STATUS (dot + word) · PRIORITY (icon) · PTS (right-aligned).
   - Six rows of 48px each, plus a "View all 12" footer.
6. **Right column** (4 columns):
   - A **Sprint share** gauge card: segmented ticks, 69%, "18 of 26 pts · on track".
   - A **Needs attention** card with 3 rows. Each row has a small coloured status dot, key, title, and reason.
7. **Today's agenda** (4 columns) and **Recent activity** (8 columns), simple lists with no left accent bars.

Every card uses the same header: title, muted subtitle, and an optional outlined "View report" or "⋯" button at top right.

## 4. v8: denser, ordered by priority (user feedback on v7: "better", but wants more information and more visual appeal)

| Priority | Section | Content |
|---|---|---|
| 1 · Act now | Header, focus strip, 6 KPIs | Strip: 2 blocked · 1 overdue · 2 reviews · 3 timesheets to approve. KPIs: open, due, in review, sprint %, velocity, hours. |
| 2 · This sprint | Burn-up (8 cols) + My week (4 cols) | Burn-up adds scope change, days left, forecast and a stacked work-mix bar. |
| 3 · My work and team | My work table (7 rows, with Due column) + Team workload (capacity bars, overload in orange) | |
| 4 · Delivery health | Projects health table + 14-day milestone timeline | One milestone highlighted in blue. |
| 5 · Context | Approvals, Today's agenda, Recent activity | |

Density: 16px card padding and gaps, 40px table rows, 13px body text. Every card has the same header anatomy, and colour appears only in data marks.

## 5. v11: readability and one colour system
User feedback: v10 rated 4.5/10. The palette doesn't hang together (coral, green and blue mixed), and the text "blends", which is a contrast problem, not a size problem. The current production Home (screenshot, 14 Nov) reads well and is used as inspiration.

**Why v10 strained the eyes:** grey text (#5B6373 / #8A93A6) on white cards over a grey canvas (#F4F6F9), with barely visible borders (#EBEEF3). Everything sat at low luminance contrast, and the many hues competed with each other.

**Contrast rules:**
- Text uses only three colours: #101828, #344054 and #667085, never lighter. No grey text on grey.
- Card borders are #E4E7EC, so they're visible. Canvas #F7F8FA.

**One colour system:**
- Brand blue #1D63C9, tint #EBF2FD.
- Charts use only a blue ramp (#1D63C9 / #6FA3E8 / #9DC1F0 / #B9D3F5) plus grey. Coral, mint and violet are gone.
- Status colours are text on a 10% tint, small labels only:

  | Status | Text | Background |
  |---|---|---|
  | Danger | #B42318 | #FEF3F2 |
  | Warning | #B54708 | #FFFAEB |
  | Success | #067647 | #ECFDF3 |
  | Neutral | #344054 | #F2F4F7 |

- KPI icon circles are all blue tint, except Blocked, which is red tint.

**Taken from production Home:**
- Right rail: Your focus (checklist), Upcoming, Continue working.
- KPI cards with a round icon on the left.
- "Needs your attention" with reasons.
- Projects with progress, Workload, Recent activity tabs.

**Kept from v10:** sprint burn-up, the My week timesheet, team workload, approvals (moved to the right rail), and the hover-expand navigation rail.

## 6. v13: ClickUp-style dashboard (14 Nov)
- **Layout:**
  - White page. A uniform 3-column grid where every row has a fixed height, so cards can't overlap or leave holes.
  - No sticky or absolute positioning. Every widget has a title and a ⋯ menu; tabs sit under the title.
- **Colours:**
  - Vivid validated palette in a fixed order: #2F7EDA, #F76707, #7950F2, #40C057, #E64980, #15AABF.
  - Brand azure #2F7EDA. Golden star #F5B400.
  - Text #0B0D12 / #2E3440 / #5F6672. Near-zero grey fills.
- **Top bar:** compact pill search on the right, next to Create.
- **Widgets, top to bottom:**
  - 5 KPIs with sparklines.
  - Burn-up (2 cols) + My week.
  - My work (2 cols) + Needs your attention.
  - Workload donut, Completed by assignee, Team timesheets.
  - Projects (2 cols) + Upcoming.
  - Recent activity (2 cols) + Timesheet approvals.
