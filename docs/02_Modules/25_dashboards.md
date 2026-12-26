# 25 — Dashboards

- **Status:** v2.0 — V2 module (Stitch 17, 2026-12-16)
- **ADR:** `docs/11_ADR/0044-dashboards.md`, amended by `0072-dashboards-stitch-17.md`
- **Depends on:** 22_saved_views (cross-project query, sharing model),
  24_custom_fields (filter predicates), ADR-0036 (chart kit)

## 1. Overview

A page of widgets over the issue query. Anyone can build one; sharing is the
same two levels as saved views.

Scope: **three widget types** (stat, breakdown, list), a 3-column grid with
drag reordering, and org-wide or private sharing. Not report widgets, not
scheduled digests, not free pixel layout.

## 2. Business Rules

| # | Rule |
|---|---|
| BR-1 | Any active member may create, edit and delete their own dashboards. There is no admin capability for this (ADR-0044 §1). |
| BR-2 | Visibility is `PRIVATE` (owner only) or `SHARED` (all active org members, read-only). Only the owner — or an org admin — may edit or delete. |
| BR-3 | Every widget's results are scoped to the **viewer's** projects. A widget's `projectIds` narrows that set; it can never widen it (ADR-0040 §1). |
| BR-4 | A widget carries either an inline `filter` or a `savedViewId`, never both. A `savedViewId` is read live, so editing the view updates the widget. The computed data returns the filter it used, and `Open` links with that filter, so the list always matches the number. |
| BR-5 | A widget referencing a saved view the viewer cannot see (someone else's `PRIVATE`) renders as unavailable, not as unfiltered. Falling back to "everything" would silently show a wider set than intended. |
| BR-6 | Widget types: `STAT`, `BREAKDOWN`, `LIST`. A `BREAKDOWN` groups by `status`, `priority`, `type` or `assignee` and draws as horizontal bars. Bars for every dimension, not a donut: a breakdown by assignee routinely has 13 slices, and a 13-segment donut is unreadable at card size (backlog DSH-5). |
| BR-7 | At most 12 widgets per dashboard. Beyond that it is a report, not a dashboard, and the batched load stops being one cheap request. |
| BR-8 | Layout is `position` (order) + `width` (`SMALL`/`MEDIUM`/`LARGE` = 1/2/3 of a 3-column grid). Reflows to one column below `lg`. |
| BR-9 | Dashboard names are unique per owner, trimmed, 1–80 characters. A duplicate is a 409. |
| BR-10 | `LIST` widgets return at most 10 rows; `BREAKDOWN` at most 12 groups, with the remainder collapsed into "Other" so a 200-assignee org does not render 200 bars. |
| BR-11 | Deleting is a soft delete, like everything else. |
| BR-12 | A stored widget filter that fails validation yields an empty filter and a visible warning on that widget — the dashboard still opens (same posture as ADR-0040 BR-8). |
| BR-13 | **A LIST card can choose its order** (ADR-0072 §1): any of the saved-view sorts, stored in `sort`; null is "Recently updated", the order before it existed. A LIST card on a saved view uses **the view's** sort, read live like its filter. `sort` on any other card is ignored and not stored. The footer names the order ("oldest first"). |
| BR-14 | **Every number opens its list** (audit A-12…A-14). A breakdown bar opens the Issues list under the card's filter narrowed to that value — status, priority, type, the assignee, or unassigned; "Other" names several values and has no link. The breakdown's total opens the card's whole list. A LIST card ends "10 of 87 · View all" for every viewer (not only in an editor's ⋯ menu); View all keeps the card's order, and a saved-view card opens as that view (`/issues?view=`). Type labels are words: "Subtask", never `SUBTASK`. |

## 3. Database

```prisma
enum DashboardVisibility { PRIVATE SHARED }
enum DashboardWidgetType { STAT BREAKDOWN LIST }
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
  filter      Json
  savedViewId String?
  breakdownBy DashboardBreakdownBy?
  /// LIST with an inline filter only (BR-13); null = recently updated.
  sort        SavedViewSort?
  @@index([dashboardId])
}
```

No new issue columns — a widget is a query, not a stored result.

Migration `20261216180000_dashboard_widget_sort` adds `sort` (ADR-0072). List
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
- **Add / edit card** — one dialog: Number · Breakdown · List, Title, Small ·
  Medium · Large ("Medium = 2 of 3 columns"), Break down by for a breakdown,
  Sort for a list with its own filter (BR-13), and the source as two cards —
  Build a filter, or Use a saved view ("Stays in sync when the view
  changes"). "7 of 12 cards on this dashboard". Remove card lives here.
- **Empty dashboard** — an empty state with the add action, not a blank grid.
- **Read-only** — a shared dashboard someone else owns shows "Owned by Name"
  with their avatar and a "View only" mark in place of Edit, and no Add; `canEdit` comes from the server, and the service re-checks it anyway.
  A card whose saved view the viewer cannot see says "Unavailable" (BR-5).

## 6. Acceptance Criteria

1. A member sees only their projects' issues in every widget, even on a
   dashboard shared by someone with wider access.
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

## 7. Validation

`createDashboardSchema` — name 1–80, visibility enum.
`widgetSchema` — title 1–60; type enum; width enum; `filter` the shared
`issueFilterSchema`; `savedViewId` optional; `breakdownBy` required when
type is `BREAKDOWN` and refused otherwise. `sort` optional, one of the saved-view sorts;
kept only for a `LIST` with an inline filter (BR-13).

## 8. Future Scope

Report widgets (velocity, burndown, cycle time — per-project, each with its own
config), drill-through from a chart segment into `/issues` with that filter
applied, scheduled email digests, per-widget refresh, free pixel layout, and
dashboards over entities other than issues.

## 9. Proposed: delivery widgets (DSH-2, ADR-0092 §6) — not built

**Status: proposed, awaiting approval of a schema change.** Nothing in this
section exists in code.

Three widget types so an exec can put the Delivery page's trends on one
dashboard (11_reports BR-10):

| Type | Draws | Options |
|---|---|---|
| `THROUGHPUT` | Issues finished per week, bars, dashed average (12_Metrics §13) | project (one or all), team, range 4/12/26 weeks |
| `CYCLE_TIME` | Median and 85th percentile per week (12_Metrics §5) | as above |
| `DELIVERY_ROLLUP` | Open by status + done in range, by project or by team (12_Metrics §14) | as above, plus group by project or team |

- **Scope exception to BR-3 (ADR-0044 §2).** These three read **every active
  project in the organization**, for every viewer, as the Delivery page does
  (Arin, 2026-12-27; ADR-0092 §3), not the viewer's member projects. The
  generic `STAT`/`BREAKDOWN`/`LIST` cards keep BR-3. A card's footer would
  say "all active projects" so two viewers of a shared dashboard know they see
  the same delivery numbers but possibly different issue cards.
- **Data:** each widget calls `DeliveryService` with its options, so a widget
  and the Delivery page cannot disagree; links follow ADR-0092 §4.
- **Schema change needed:** `DashboardWidgetType` is a Postgres enum, so the
  three values are a migration (`ALTER TYPE … ADD VALUE`). The options would
  live in the existing `filter` JSON under their own validated shape (no new
  column). Proposed in ADR-0092 §6; DSH-2 stays open until it is approved.
