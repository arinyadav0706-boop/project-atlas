# 25 — Dashboards

- **Status:** v2.2 — slices agree with their lists, `scope=all` cards, chart keyboard path (DSH-3, FILT-21, 2026-12-28); v2.1 — delivery cards (DSH-2, 2026-12-27); v2.0 V2 module (Stitch 17, 2026-12-16)
- **ADR:** `docs/11_ADR/0044-dashboards.md`, amended by `0072-dashboards-stitch-17.md`
  `0097-dashboard-delivery-widgets.md` and `0098-report-links-read-every-active-project.md`
- **Depends on:** 22_saved_views (cross-project query, sharing model),
  24_custom_fields (filter predicates), ADR-0036 (chart kit), 11_reports BR-10
  and ADR-0092 (the Delivery page, which the delivery cards reuse)

## 1. Overview

A page of widgets over the issue query. Anyone can build one; sharing is the
same two levels as saved views.

Scope: **three issue widget types** (stat, breakdown, list), **three
delivery widget types** (throughput, cycle time, status rollup — the Delivery
page on a card, v2.1), a 3-column grid with drag reordering, and org-wide or
private sharing. Not per-project report widgets (velocity, burndown: DSH-20),
not scheduled digests, not free pixel layout.

## 2. Business Rules

| # | Rule |
|---|---|
| BR-1 | Any active member may create, edit and delete their own dashboards. There is no admin capability for this (ADR-0044 §1). |
| BR-2 | Visibility is `PRIVATE` (owner only) or `SHARED` (all active org members, read-only). Only the owner — or an org admin — may edit or delete. |
| BR-3 | Every **issue** widget's results (`STAT`, `BREAKDOWN`, `LIST`) are scoped to the **viewer's** projects. A widget's `projectIds` narrows that set; it can never widen it (ADR-0040 §1). Two exceptions: the delivery widgets (BR-15), and an issue widget whose filter — its own, or its saved view's — carries `scope=all` (22_saved_views BR-2b, ADR-0098), which counts **every active project in the organization**, the set the list it opens reads (FILT-21, 2026-12-28); `projectIds` still narrows it, and the footer says "all N active projects". **A card's scope is the Issues list's, computed by the list's own code** (`SavedViewService.listScopes`, DSH-24, founder decision 2026-12-28 "cards match the list"): so a manager's card whose filter names someone they manage, or a team they manage, also reads the projects that person or team works in (22_saved_views BR-2a), exactly as the list it opens does; nobody else gains anything. A card filtered to a report writes the list's `MANAGEMENT_VIEW` row (surface `ISSUES`, once per viewer, person and UTC day, shared with the list; ADR-0096 §4), before the data is returned. |
| BR-4 | A widget carries either an inline `filter` or a `savedViewId`, never both. A `savedViewId` is read live, so editing the view updates the widget. The computed data returns the filter it used, and `Open` links with that filter, so the list always matches the number. |
| BR-5 | A widget referencing a saved view the viewer cannot see (someone else's `PRIVATE`) renders as unavailable, not as unfiltered. Falling back to "everything" would silently show a wider set than intended. The cards' views are read by id — only those the dashboard's cards name, and only if the viewer may open them (FILT-32, 2026-12-30) — not the viewer's whole list of views. |
| BR-6 | Widget types: `STAT`, `BREAKDOWN`, `LIST` (issue cards) and `THROUGHPUT`, `CYCLE_TIME`, `DELIVERY_ROLLUP` (delivery cards, BR-15). A `BREAKDOWN` groups by `status`, `priority`, `type` or `assignee` and draws as horizontal bars. Bars for every dimension, not a donut: a breakdown by assignee routinely has 13 slices, and a 13-segment donut is unreadable at card size (backlog DSH-5). |
| BR-7 | At most 12 widgets per dashboard. Beyond that it is a report, not a dashboard, and the batched load stops being one cheap request. |
| BR-8 | Layout is `position` (order) + `width` (`SMALL`/`MEDIUM`/`LARGE` = 1/2/3 of a 3-column grid). Reflows to one column below `lg`. |
| BR-9 | Dashboard names are unique per owner, trimmed, 1–80 characters. A duplicate is a 409. |
| BR-10 | `LIST` widgets return at most 10 rows; `BREAKDOWN` at most 12 groups, with the remainder collapsed into "Other" so a 200-assignee org does not render 200 bars. |
| BR-11 | Deleting is a soft delete, like everything else. |
| BR-12 | A stored widget filter that fails validation yields an empty filter and a visible warning on that widget — the dashboard still opens (same posture as ADR-0040 BR-8). |
| BR-13 | **A LIST card can choose its order** (ADR-0072 §1): any of the saved-view sorts, stored in `sort`; null is "Recently updated", the order before it existed. A LIST card on a saved view uses **the view's** sort, read live like its filter. `sort` on any other card is ignored and not stored. The footer names the order ("oldest first"). |
| BR-14 | **Every number opens its list** (audit A-12…A-14). A breakdown bar opens the Issues list under the card's filter narrowed to that value — status, priority, type, the assignee, or unassigned; "Other" names several values and has no link. The breakdown's total opens the card's whole list. A LIST card ends "10 of 87 · View all" for every viewer (not only in an editor's ⋯ menu); View all keeps the card's order, and a saved-view card opens as that view (`/issues?view=`). Type labels are words: "Subtask", never `SUBTASK`. **A bar's number is the opened list's total** (DSH-3, 2026-12-28): the link is the card's filter (scope included) plus the slice's value, opened flat (`group=none`), so the Issues header counts exactly what the bar does; a status slice replaces the card's open-only. Bars are links, so the keyboard reaches each one. **A manager's report bar** (DSH-24, 2026-12-28): in a breakdown by assignee, each bar is counted over the scope of the list it opens, so a report's bar also counts their work in projects the viewer isn't in (BR-3, 22_saved_views BR-2a). Only bars whose scope differs are recounted — at most the 12 named bars, all in one grouped count whose OR has one branch per bar, each exactly that bar's list's where (DSH-26, 2026-12-29); each person's reach is read once per dashboard — and the bars are re-ranked on the counts shown (an empty one is dropped). The total stays the card's whole list, so for a manager the bars can add up to more than it. A breakdown is a roll-up, so its bars write no audit row; the bar's list records the read when opened (ADR-0096 §4). |
| BR-15 | **Delivery cards** (ADR-0097): `THROUGHPUT` (issues finished per week, 12_Metrics §13), `CYCLE_TIME` (median and 85th percentile per week, §5) and `DELIVERY_ROLLUP` (open by status now + done in the range, by project or by team, §14). Their data is the Delivery page's (`DeliveryService.get` with the card's options), unchanged, so a card and the page agree for the same weeks, project, team and grouping. They read **every active project in the organization for every viewer** — Arin's decision for delivery (ADR-0092 §3) — an exception to BR-3. Anyone who can open the dashboard (BR-2) sees them; who may edit is unchanged. |
| BR-16 | **Delivery options** live in the widget's `filter` JSON: `weeks` 4, 12 or 26 (default 12), `projectId` and `teamId` (default null = all), and for the rollup `groupBy` `PROJECT` (default) or `TEAM`. One strict shape per type: an unknown key, a `groupBy` on a trend, an issue filter, saved view, breakdown or sort on a delivery card, or `options` on an issue card is a 422. The project must be an active project and the team a live team of the organization when set (422); a card left unchanged on a project archived since still saves, so it never blocks editing the cards beside it (it renders per BR-17). A stored option set that fails validation opens on the defaults with the BR-12 warning. |
| BR-17 | **A delivery card never widens.** If its project is archived or deleted, or its team deleted, the card renders "Unavailable" with the reason, never the whole organization (BR-5's posture). The rollup is not capped at BR-10's 12 rows — its rows and totals must equal the page's; the table scrolls inside the card. |
| BR-18 | **Delivery cards link as the Delivery page does** (ADR-0092 §4, via its `deliveryIssuesHref`): the headline number opens the range's finished issues, a bar or point its week, each rollup count its status, open or done list, a project row the project's Reports. "Delivery ›" opens the page with the card's filters. Cross-project links carry `scope=all`, so the list holds the number for every viewer (ADR-0098; RP-21 closed, no list-scope note). A trend chart is one tab stop: the arrow keys walk its weeks (the tooltip follows and each week is announced), Enter opens the week's list (05_UI/03 rule 11, DSH-3; DSH-22 closed). |

## 3. Database

```prisma
enum DashboardVisibility { PRIVATE SHARED }
enum DashboardWidgetType { STAT BREAKDOWN LIST THROUGHPUT CYCLE_TIME DELIVERY_ROLLUP }
enum DashboardWidgetWidth { SMALL MEDIUM LARGE }
enum DashboardBreakdownBy { STATUS PRIORITY TYPE ASSIGNEE }

model Dashboard {
  id             String   @id @default(cuid())
  organizationId String
  ownerId        String
  name           String
  visibility     DashboardVisibility @default(PRIVATE)
  widgets        DashboardWidget[]
  // audit + deletedAt
  @@unique([ownerId, name])
  @@index([organizationId, visibility, deletedAt])
}

model DashboardWidget {
  id          String @id @default(cuid())
  dashboardId String
  title       String
  type        DashboardWidgetType
  width       DashboardWidgetWidth @default(SMALL)
  position    Int
  /// Inline IssueFilter, validated on read. Ignored when savedViewId is set.
  /// On a delivery card: its options (BR-16), validated on read.
  filter      Json
  savedViewId String?
  breakdownBy DashboardBreakdownBy?
  /// LIST with an inline filter only (BR-13); null = recently updated.
  sort        SavedViewSort?
  @@index([dashboardId])
}
```

No new issue columns — a widget is a query, not a stored result.

Migration `20261216180000_dashboard_widget_sort` adds `sort` (ADR-0072).
Migration `20261227170000_dashboard_delivery_widgets` adds the three delivery
values to `DashboardWidgetType` (ADR-0097); no column — their options use
`filter`. List
rows carry the issue's `createdAt` for their age, and assignee slices and
owners carry `avatarUrl` — read from existing columns.

## 4. API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/dashboards` | The caller's dashboards plus everything shared. |
| `POST` | `/api/dashboards` | Create. |
| `GET` | `/api/dashboards/{id}` | One dashboard with its widgets (config only). |
| `PATCH` | `/api/dashboards/{id}` | Rename / re-share. |
| `DELETE` | `/api/dashboards/{id}` | Soft delete. |
| `PUT` | `/api/dashboards/{id}/widgets` | Replace the widget set and its order. A widget carrying an `id` this dashboard owns is updated in place, so ids survive a reorder; anything else is created, and anything absent is deleted. |
| `GET` | `/api/dashboards/{id}/data` | **Batched** data for every widget (ADR-0044 §5). |

Widget input (`PUT …/widgets`) is a union on `type` (ADR-0097): an issue card
sends `filter`, `savedViewId`, `breakdownBy`, `sort`; a delivery card sends
`options` (BR-16) and nothing else of an issue card's (empty values allowed).
`DashboardWidgetDto` carries `options` — null on issue cards — and `filter:
{}` on delivery cards. The data endpoint returns, per delivery card, kind
`throughput` (`weeks`, `throughput`), `cycleTime` (`weeks`, `cycleTime`) or
`rollup` (`groupBy`, `rows` = the report's `byProject` or `byTeam`, `totals`),
each with the report's `range`, `filters`, the filters' names (`scope`) and
`projectsCounted` (1 with a project filter, else every active project; replaced
`listScope`, ADR-0098). Cards with the same weeks, project and team share one report per
load.

## 5. UI

Route `/dashboards`, sidebar entry for everyone. Built to Stitch 17 and
17b–17e (ADR-0072; departures UI-64).

- **Rail** — a card: MY DASHBOARDS, then SHARED with the owner's avatar and
  name under each, then "+ New dashboard". `?d=<id>` is resolved server-side,
  so a dashboard is a link.
- **Header** — a tile icon, the name, "Shared with everyone" or "Private",
  "Owned by you" or "Owned by Name", and an **Edit** switch on the right
  (owners and org admins only).
- **Grid** — 3 columns, widgets reflowing to one below `lg`. Every row has the
  same fixed height (05_UI §Fixed-size panels); a list or breakdown longer
  than its card scrolls inside it, so one long widget never stretches its row.
- **Number card** — a tinted icon tile chosen from what the filter is about
  (a bug for type = Bug, a calendar for due dates, a person for assignee) and
  the number in large type.
- **Breakdown card** — the total top right ("217 issues"); per group a label
  and count above a bar, scaled to the largest group; status, priority and
  type read in their workflow order and take their colours; assignees run
  largest first, each row led by the avatar.
- **List card** — type icon, key, title and the issue's age ("41d").
- **Footer** — every card says what it counts and over how many projects
  ("type = Bug · not Done · 3 projects", "type = Bug · oldest first · 3
  projects"), or names its saved view — because a number without its
  definition is the thing that makes dashboards untrustworthy, and on a
  shared dashboard two people legitimately see different numbers.
- **Edit mode** — one switch, ClickUp's model. Off, the page is just the
  numbers; on, each card gets a dashed outline, a drag grip and a pencil,
  "+ Add card" joins the header, and a dashed bar above the grid explains
  dragging, counts "7 of 12 cards" and holds Rename or share and Delete
  dashboard. Reordering saves immediately and refetches nothing — widget ids
  survive a save, so the data already on screen stays correct.
- **Add / edit card** — one dialog: Number · Breakdown · List and, under
  "Delivery · every active project, the same for everyone", Throughput ·
  Cycle time · Rollup (one radio group of six). A delivery type shows Time
  range (4 · 12 · 26 weeks), Group by (rollup), Project (all active projects
  or one) and Team (all or one) instead of the source, sort and break-down
  fields. Then Title, Small ·
  Medium · Large ("Medium = 2 of 3 columns"), Break down by for a breakdown,
  Sort for a list with its own filter (BR-13), and the source as two cards —
  Build a filter, or Use a saved view ("Stays in sync when the view
  changes"). The saved view is picked from a searchable list ("Search
  views"), read from `GET /saved-views` when it opens: a first page of 50 by
  name with the card's own view named after it, searched on the server once
  the page was cut, "Type to find more" under a cut list (FILT-32,
  2026-12-30); the page no longer reads every view to draw the dialog.
  "7 of 12 cards on this dashboard". Remove card lives here.
  This dialog and the dashboard name/visibility dialog load apart from the
  page, when it is idle, and stay mounted from their first opening (PERF-21).
- **Empty dashboard** — an empty state with the add action, not a blank grid.
- **Delivery cards** (BR-15) — Throughput: the finished total (a link) and
  "avg n/wk", then the Delivery page's weekly bars (compact on a small card);
  Cycle time: the median (a link) and "85% within n d", the legend, then the
  page's median/85th lines; Rollup: the page's table — project or team, To do,
  In progress, In review, Open, Done, Total (a small card keeps Open and Done).
  Each has "Delivery ›" to the page under its filters, an empty sentence
  ("No issue reached Done in these 12 weeks."), and the footer "finished per
  week · last 12 weeks · all 14 active projects" (or the project's key, and
  "team Mobile"). The card body is its own chunk, loaded only when a
  delivery card is on the dashboard.
- **Read-only** — a shared dashboard someone else owns shows "Owned by Name"
  with their avatar and a "View only" mark in place of Edit, and no Add; `canEdit` comes from the server, and the service re-checks it anyway.
  A card whose saved view the viewer cannot see says "Unavailable" (BR-5).

## 6. Acceptance Criteria

1. A member sees only their projects' issues in every issue widget, even on
   a dashboard shared by someone with wider access (delivery widgets: AC 11).
2. A widget pointing at a saved view reflects an edit to that view without the
   widget being touched.
3. A widget pointing at someone else's private view renders "unavailable".
4. `BREAKDOWN` by assignee with 30 assignees renders 12 groups plus "Other".
5. A corrupt stored filter renders that widget with a warning; the rest load.
6. A 13th widget is a 422.
7. A non-owner cannot PATCH or DELETE a shared dashboard (403).
8. Reordering persists and survives a reload.
9. A LIST card set to "Oldest first" lists the oldest-created issues first and
   says so in its footer; on a saved view it follows the view's sort (BR-13).
10. A Throughput, Cycle time or Rollup card shows exactly the Delivery page's
    figures for the same weeks, project, team and grouping (BR-15).
11. Two viewers of a shared dashboard — one in every project, one in none —
    see the same delivery figures; the issue cards beside them still differ
    (BR-3, BR-15).
12. A delivery card with an unknown option key, a range other than 4/12/26, a
    `groupBy` on a trend, or a project outside the organization is a 422
    (BR-16).
13. Archiving a delivery card's project makes the card "Unavailable", not
    organization-wide (BR-17).
14. Every number on a delivery card opens the same list the Delivery page's
    number does (BR-18).
15. Every breakdown bar's number equals the total of the Issues list it opens,
    for a card over the viewer's projects and for a `scope=all` card (BR-14,
    DSH-3; `dashboards.integration.test.ts`).
16. A member's `scope=all` card — inline, or on a view saved from a report —
    counts every active project, as the list it opens does (BR-3, FILT-21).
17. On a delivery trend card, Tab reaches the chart, the arrow keys move week
    to week and Enter opens that week's finished issues (BR-18, DSH-3).

## 7. Validation

`createDashboardSchema` — name 1–80, visibility enum.
`widgetSchema` — title 1–60; type enum; width enum; `filter` the shared
`issueFilterSchema`; `savedViewId` optional; `breakdownBy` required when
type is `BREAKDOWN` and refused otherwise. `sort` optional, one of the saved-view sorts;
kept only for a `LIST` with an inline filter (BR-13).
The widget schema is a discriminated union on `type`: delivery types take
`options` — `deliveryTrendOptionsSchema` (`weeks` 4/12/26 default 12,
`projectId`, `teamId` nullable, default null) or `deliveryRollupOptionsSchema`
(the same plus `groupBy` `PROJECT`/`TEAM`, default `PROJECT`), both strict —
and accept `filter` only as `{}` and `savedViewId`/`breakdownBy`/`sort` only
as null. `parseStoredDeliveryOptions` re-validates on read (BR-16).

## 8. Future Scope

Per-project report widgets (velocity, burndown — each with its own sprint
config, DSH-20), scheduled email digests, per-widget refresh, free pixel layout, and
dashboards over entities other than issues.

## 9. Delivery widgets (DSH-2, ADR-0092 §6 → ADR-0097) — built 2026-12-27

Arin approved the enum change on 2026-12-27; the three types are built as
BR-15–BR-18 describe, so an exec can put the Delivery page's trends on one
dashboard (11_reports BR-10, the V2 plan's "one dashboard" test).

| Type | Draws | Options |
|---|---|---|
| `THROUGHPUT` | Issues finished per week, bars, dashed average (12_Metrics §13) | project (one or all), team (one or all), range 4/12/26 weeks |
| `CYCLE_TIME` | Median and 85th percentile per week (12_Metrics §5) | as above |
| `DELIVERY_ROLLUP` | Open by status + done in range, by project or by team (12_Metrics §14) | as above, plus group by project or team |

- **Scope exception to BR-3 (ADR-0044 §2):** every active project in the
  organization, for every viewer (BR-15); the footer says "all N active
  projects".
- **Data:** `DeliveryService.get` with the card's options; links follow
  ADR-0092 §4 through the page's own link builder (BR-18).
- **Schema:** three `ALTER TYPE … ADD VALUE` in
  `20261227170000_dashboard_delivery_widgets`; options in `filter` (BR-16).
- **Deferred:** per-project velocity/burndown cards (DSH-20), measuring the
  Dashboards first-load budget (DSH-21), a keyboard path to one week on a card
  (DSH-22, done 2026-12-28 with DSH-3), parallel delivery reads (DSH-23).
