# ADR-0073: The Stitch 18–19 Workload — a team filter for "View unestimated", the people page by band

**Status:** Accepted (2026-12-16, under the approved plan: module 14)
**Date:** 2026-12-16
**Deciders:** Founders (Stitch 18, 18b–18e, 19, 19b–19d approved 2026-12-13; plan row 14 names the team filter)
**Amends:** ADR-0034 (workload), ADR-0040 (saved views' filter), UI-6

## Context

Workload (21_workload, ADR-0034/0035) works: tiles, the estimate banner, team
mix, people at a glance, weeks queued, project balance, Overloaded and Has
room, the By week grid, and the two detail routes. Its look is pre-Stitch,
and two things disagree with the design or with themselves:

- **"View unestimated" opens the wrong set.** The banner counts one team's
  open unestimated issues ("6 of these 25"); its link opens
  `/issues?hasEstimate=false&openOnly=true`, every unestimated issue the
  viewer can see, in every team. The issue filter has no way to say "this
  team's".
- **All people is a flat list with band tabs.** Stitch 19 — and the module
  doc — group people under band headings, with the drill-in as a table.

## Decision

### 1. The issue filter gains `teamId`

`teamId` matches issues whose assignee is a **direct member** of that team
(`team_memberships`, the same membership Workload reads, BR-7). It narrows
like every other term: the caller's project scope is resolved first and
never widened (ADR-0040 §1). A team id from another organization matches
nobody, because no assignee in the caller's scope belongs to it, so it
leaks nothing and needs no lookup.

It is a filter term like `sprintId` or `epicId`: it arrives by link (or in
a saved view made from one), shows as a "One team" chip, and comes off like
any chip. The Issues page offers no team picker; that is a filter people
would want only if teams were a working unit on that page, and nothing says
they are yet.

The banner link becomes
`/issues?teamId=…&hasEstimate=false&openOnly=true`. It can still show
**fewer** than the banner says, never more: Workload counts across every
project (BR-1), and the Issues page shows only projects the viewer belongs
to. An org admin sees the same number.

### 2. Overview (18) follows the design

- Header: chip, title and subtitle; the team picker and By person · By week
  on the right of the same row.
- Tiles with a tinted icon left of label and number; Overloaded in coral
  only when non-zero.
- Weeks queued drawn in HTML, not on a canvas: one track per person, the bar
  in its band colour with "2.6 wk" inside it, "104h · 9 issues" at the
  right, dashed lines at 0.5 (green) and 2 (coral) weeks, a 0–N week axis.
  Drawn in the DOM, a bar can carry its own label and the reader can select
  the text.
- Project balance: a key chip, the name, a bar segmented by person in band
  colours, and "146h · 3 people · 12 issues · ~1.2 wk per person"; the
  note and "View project detail →" in a footer.
- Overloaded and Has room side by side under Project balance, so the move
  "from one to the other" reads left to right.
- The basis footnote under the page.

### 3. All people (19) groups by band

Band headings Overloaded → Balanced → Has room → No open work, each with a
count, collapsible. Within a band, most remaining first, ties by name
(BR-10). A row: chevron, avatar, name, band dot and label, weeks over
"104h · 9 issues". The drill-in is a table — KEY · TITLE · PROJECT · STATUS
· PRIORITY · REMAINING — with a footer summing it by project ("PL 64h · BA
40h · 2 unestimated"). 25 people a page; search narrows before paging.

### 4. Project balance (19b), By week (18b), empty and edge states

- **Project balance route (19b)** is a table, not the overview card at full
  length: PROJECT · REMAINING · WHO CARRIES IT · PEOPLE · ISSUES · WEEKS PER
  PERSON, a band legend and the "spread, not a forecast" note in a footer,
  25 a page. Each person's segment names them and their hours on hover and
  on focus. Bars share one scale across pages.
- **By week (18b)** sits in a "Demand by week" card with its legend at the
  top right. Cells are one blue ramp of percent-of-week; over 100% adds a
  coral outline and red figures. A **Total** column and a **Total** row are
  added; they are sums of what the cells already show, so BR-14 still holds.
  **Overdue cells take the same blue ramp as the weeks** — the column header
  says Overdue, and over 100% still turns red. Before, overdue had its own
  red tint (03_Data_Visualisation §6 "overdue → danger"); Stitch 18b drops
  that, and the screen wins (backlog UI-65 d).
- **Empty and edge states (18c–e, 19c–d)** as designed, with the existing
  rules.

## Consequences

- No migration. The filter grows by one optional term: the Zod schema, the
  query string, the where builder, the chip list and openapi.
- A saved view can now hold a `teamId`. A deleted team's id simply matches
  nobody.
- No canvas is left on the page: weeks queued is HTML, and the Team mix
  donut is an SVG ring (round caps, a gap between bands), so it can match
  Stitch's stroke exactly.

## Alternatives considered

- **`assigneeIds` in the link** — the team's member ids spelled out. A
  17-person team makes a 500-character URL, and it goes stale the day
  someone joins the team.
- **Drop the link** — the banner's caveat is the page's most important
  line (21_workload §5); "show me which" is the obvious next step.
