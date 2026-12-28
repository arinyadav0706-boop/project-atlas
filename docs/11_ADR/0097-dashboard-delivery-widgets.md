# ADR-0097: Delivery cards on dashboards — three widget types over `DeliveryService`

**Status:** Accepted
**Date:** 2026-12-27
**Deciders:** Founders (Arin, 2026-12-27: approved the `DashboardWidgetType`
enum change; the delivery view is for everyone over all active projects)
**Implements:** ADR-0092 §6 (which this makes Accepted), backlog DSH-2, the
CEO's success test "an exec sees delivery trends (throughput, cycle time)
across teams on one dashboard" (`00_Product/05_V2_Management_Visibility_Layer.md` §7).
**Amends:** 25_dashboards (v2.1: BR-3, BR-6, new BR-15–BR-18, §3, §4, §5, §6,
§7, §9), ADR-0044 §2 (an exception for these three types), 03_Database §2.30,
`openapi.yaml` (dashboard widget input, DTO and data), 12_Metrics §5, §13, §14
("where shown"), 11_reports future scope.

## Context

The Delivery page (`/reports/delivery`, ADR-0092, 11_reports BR-10) answers
"how is the organization delivering" for every member across every active
project: weekly throughput, a weekly cycle-time trend, and a status rollup
by project or by the assignee's team. The CEO asked for those numbers "on one
dashboard". Dashboards (ADR-0044, 25_dashboards) can only hold issue-query
cards (`STAT`, `BREAKDOWN`, `LIST`) scoped to the viewer's projects.

ADR-0092 §6 designed three widget types and stopped, because
`DashboardWidget.type` is the Postgres enum `DashboardWidgetType`, so a new
type is a migration. Arin approved that change on 2026-12-27.

The constraints were: no new table or column; a card's numbers must equal
the Delivery page's for the same weeks and grouping; the card links where the
page links (RP-21 may change that, so the card must not copy the link rules);
and the Dashboards page's first-load JS must not take the chart code.

## Decision

### 1. Three enum values, one migration

`DashboardWidgetType` gains `THROUGHPUT`, `CYCLE_TIME` and `DELIVERY_ROLLUP`
in `20261227170000_dashboard_delivery_widgets` (three `ALTER TYPE … ADD
VALUE`, additive; existing rows are untouched).

### 2. Options in the existing `filter` column, one strict shape per type

A delivery card's options are the Delivery page's own filters, stored in
`dashboard_widgets.filter`:

| Type | Options |
|---|---|
| `THROUGHPUT`, `CYCLE_TIME` | `{ weeks: 4 \| 12 \| 26 = 12, projectId: string \| null = null, teamId: string \| null = null }` |
| `DELIVERY_ROLLUP` | the above plus `groupBy: "PROJECT" \| "TEAM" = "PROJECT"` |

- **API shape.** The widget input is a Zod discriminated union on `type`. An
  issue card sends `filter` (an IssueFilter) as before; a delivery card sends
  `options`, and may send `filter`, `savedViewId`, `breakdownBy`, `sort` only
  empty (`{}` / `null`). The options objects are **strict**: a key the type
  does not define (`groupBy` on a trend, an issue filter on a delivery card,
  a typo) is a 422, never a setting silently dropped. `options` on an issue
  card is a 422 too.
- **Why a separate `options` key in the API but the `filter` column in the
  database.** The column is a JSON blob whose meaning the type already
  decides; adding a column for it would be schema for no gain. In the API,
  though, `filter` is an IssueFilter everywhere (links, footers, the filter
  bar), so overloading it would make every reader check the type first.
  `DashboardWidgetDto` therefore carries `options` (null on issue cards) and
  `filter: {}` on delivery cards.
- **Read.** The stored options are re-validated on every read with the type's
  schema. A row that no longer parses opens on the defaults with
  `filterCorrupt: true`, the BR-12 posture for issue filters.
- **Write.** A delivery card's `projectId` must be an active project and its
  `teamId` a live team of the caller's organization when it is set (422
  otherwise). The Delivery report ignores an unknown id ("filters are
  lenses"); on a stored card that would quietly read as "every project". Only
  a value the save changes is checked: a card left as it was on a project
  archived since still saves, so a reorder or an edit of the cards beside it
  is never blocked (the card itself renders unavailable, §3).

### 3. The data is `DeliveryService.get`, unchanged

`DashboardService.data` calls `DeliveryService.get(actor, { weeks, projectId,
teamId }, now)` for each delivery card and maps the report into the card's
payload without arithmetic (`dashboards/lib/delivery-widget.ts`):

- `throughput` → the report's `weeks` and `throughput`;
- `cycleTime` → `weeks` and `cycleTime`;
- `rollup` → `byProject` or `byTeam` (by `groupBy`) and `totals`.

Each carries the report's `range`, `filters` and `listScope`, plus the
filters' names for the footer. *(ADR-0098: `listScope` is replaced by
`projectsCounted`, and the cards' cross-project links open every active
project.)* Cards asking the same question (same weeks,
project and team) share one report per dashboard load, all at one `now`, so a
throughput card and a cycle-time card over the same weeks are one read and
cannot straddle a week boundary. `DeliveryService.choices(actor)` (every
active project and live team, no figures) was added for the card dialog's
pickers and the save-time check, so the card offers exactly what the page
offers. An integration test compares each card's payload with both
`DeliveryService.get` and `GET /api/reports/delivery` for the same options.

When the report drops a card's project (archived or deleted) or team
(deleted), the card renders **unavailable** with a reason instead of the
whole organization — BR-5's rule that a wider set than intended is the worst
silent failure.

The rollup is **not** capped at BR-10's 12 groups: its rows and totals must
equal the page's, and the card's table scrolls inside its fixed-height card,
as long lists already do. `byProject` holds only projects with any work.

### 4. Scope: every active project, for everyone who can open the dashboard

These three types follow ADR-0092 §3 (Arin's decision), not ADR-0044 §2 /
BR-3: every viewer of a shared dashboard sees the **same** delivery numbers
over every active project of the organization, while the issue cards beside
them stay scoped to each viewer's projects. RBAC is unchanged otherwise and
stays in the service: reading the data requires being able to open the
dashboard (`DashboardService.get`: owner, or shared); editing stays the
owner's or an org admin's. Tenant scope (F-1) comes from the actor's
organization, never the request. Each card's footer says "all N active
projects" (or the project's key) so the difference from the issue cards is
visible.

### 5. Links: whatever the Delivery page links

The card builds every link with the page's own `deliveryIssuesHref(filters,
question, row)` from the report's `filters`: the headline number opens the
range's finished issues, a bar or point opens its week, each rollup count
opens its status/open/done list, a project row opens the project's Reports.
When RP-21 changes how the page links, the cards change with it. Like the
page, a card shows the list-scope note when the viewer's Issues list holds
fewer projects than were counted. *(Superseded by ADR-0098: the links carry
`scope=all` and the note is gone, on the page and the cards alike.)* A "Delivery ›" link opens the page with the
card's filters, where the weeks table gives keyboard users every week.

### 6. UI and performance

The card dialog's Type control is one radio group of six: Number · Breakdown
· List, then "Delivery · every active project" Throughput · Cycle time ·
Rollup. A delivery type replaces Source/Sort/Break down by with Time range
(4/12/26 weeks), Group by (rollup), Project and Team. The card draws with the
Delivery page's chart builders (`throughputOption` — compact on a small card
— and `cycleTrendOption`) through the shared `Chart`, and the rollup as the
page's table (status columns dropped on a small card). The card body is a
separate chunk (`next/dynamic`), loaded only when a dashboard holds a
delivery card; ECharts itself was already lazy. Empty, unavailable, loading
and corrupt states follow the existing cards.

## Alternatives Considered

| Option | Rejected because |
|---|---|
| One `DELIVERY` type with a `view` option | One enum value instead of three, but every reader would branch on a JSON field to know what a card is; the type is the card's identity everywhere else (BR-6). |
| A new `options Json?` column | Schema for a blob the type already disambiguates; the brief and ADR-0092 §6 both put the options in `filter`. |
| Overload `filter` in the API too | `filter` is an IssueFilter to every reader (links, footers, filter bar); a union there pushes a type check into each. |
| Embed the whole `DeliveryDto` per card | Carries the 2,000-project picker list and both rollups for every card; the mapped payload is the report's numbers without the parts the card doesn't draw. |
| Re-implement the aggregation in the dashboards repository | Two definitions of throughput and cycle time (12_Metrics rule 2); the numbers would drift. |
| Membership scope, like the issue cards | Contradicts Arin's decision for delivery numbers; an exec on a few projects would see a partial organization without knowing it. |
| Cap the rollup at 12 rows + "Other" | The card would no longer equal the page, and "Other" has no list to open. |
| Silently fall back to all projects when a card's project is archived | A wider set than intended, shown as if it were the narrow one (BR-5). |

## Consequences

- Positive: the CEO's "one dashboard" test is met with the Delivery page's
  own numbers and links; no table or column was added; the per-type schemas
  make a malformed card a 422 instead of a confusing render.
- Negative / trade-offs accepted:
  - Shared dashboards now mix two scopes: delivery cards (same for all) and
    issue cards (per viewer). The footers say which.
  - A dashboard's delivery cards with different questions are computed one
    after another, like DSH-4's issue cards (DSH-23).
  - The Dashboards route's first-load JS was not re-measured in this change
    (no production build in the agent run); the card body is lazy, and the
    dialog's new fields load with the page (DSH-21).
- Follow-up actions required: DSH-20 (per-project velocity and burndown
  cards, the rest of the original DSH-2); DSH-21 (measure the Dashboards
  budget); DSH-22 (keyboard path to a single week on the card); DSH-23
  (parallel delivery reads); RP-21 carries over unchanged.

## Amendment 2026-12-28 — a keyboard path to one week (DSH-3, DSH-22)

The shared `Chart` takes an optional `selectLabels` (one sentence per datum).
With it, and only then, the chart is one tab stop: the arrow keys, Home and
End move a cursor across the data, the axis tooltip follows it, a polite live
region reads the sentence ("Week of 3 Nov: 12 finished"), Enter or Space calls
`onSelect`, Escape or leaving clears it. The Throughput and Cycle time cards
pass it, so a single week opens from the keyboard without a weeks list on the
fixed-height card. Every other chart is unchanged (no `selectLabels`, no tab
stop). Re-verified: every cross-project link on a delivery card carries
`scope=all` through `deliveryIssuesHref`; inside one project it opens that
project's Issues page.
