# ADR-0072: The Stitch 17 Dashboards — list sort, issue age, avatars

**Status:** Accepted (2026-12-16, under the approved plan: module 13)
**Date:** 2026-12-16
**Deciders:** Founders (Stitch 17 and 17b–17e approved 2026-12-13; plan §8 approved the "oldest first" migration)
**Amends:** ADR-0044 (dashboards)

## Context

Dashboards (25_dashboards, ADR-0044) work: a rail of mine and shared, a
3-column grid of STAT, BREAKDOWN and LIST cards, edit mode with drag and a
pencil, one add/edit dialog, batched data. Its look is pre-Stitch.

Stitch 17 shows things the data cannot supply:

- **"Oldest open bugs"**, a list card whose footer says "oldest first". A
  LIST card always sorts by most recently updated; there is nowhere to store
  another order.
- **Age on each list row** ("41d"). The list rows carry no created date.
- **Avatars** beside each bar of a breakdown by assignee, and beside the
  owner of a shared dashboard in the rail.

The plan (08_Implementation_Plan §8) approved the sort as a migration.
`e2e/dashboards.spec.ts` already covers the page, so no tests are needed
before the restyle.

## Decision

### 1. A LIST card can choose its sort

`dashboard_widgets` gains a nullable `sort` column of the existing
`SavedViewSort` enum, the same ten orders a saved view offers. It is used
only by a LIST card with its own filter; null means "Recently updated", the
order every list card has today, so existing cards do not change.

A LIST card that points at a saved view uses **the view's** sort, read live
like its filter (BR-4): the view is the source, and a second order beside it
would be a second answer to "which ten". A `sort` sent for any other card is
ignored and not stored, the same posture as `filter` beside a `savedViewId`.

The dialog offers Sort for a list card with its own filter; the card footer
names it ("oldest first").

### 2. Rows carry their created date

The issue rows in a list card gain `createdAt`, so the card can show age
("41d"). The same row type serves the Issues workspace, which selects it too
at no extra cost.

### 3. Avatars

Breakdown slices by assignee carry the person's `avatarUrl`; dashboard
owners (rail and header) carry theirs.

### 4. The page follows the design

- The rail as a card: MY DASHBOARDS, SHARED with the owner's avatar and name
  under each, "+ New dashboard".
- Header: a tile icon, the name, "Shared with everyone" or "Private", "Owned
  by you" or "Owned by Name", and an **Edit** switch on the right.
- Number cards: a tinted icon tile chosen from the filter (a bug for type =
  Bug, a calendar for due dates, a person for assignee) and the number large.
- Breakdowns: a label and count above each bar; bars by status and priority
  take those colours; assignee rows lead with the avatar.
- List cards: type icon, key, title and an age pill.
- Every footer says what it counts: "type = Bug · not Done · 3 projects", or
  "saved view: Platform squad work".
- Edit mode (17b): dashed outlines, a grip and pencil on each card, "+ Add
  card" in the header, and a dashed bar with "7 of 12 cards", Rename or
  share and Delete dashboard.
- The dialog (17c): Number · Breakdown · List, Title, Small · Medium · Large
  with "Medium = 2 of 3 columns", Break down by, Source as two cards (Build a
  filter / Use a saved view), "7 of 12 cards", Remove card, Cancel, Save card.
- Read-only (17d) and empty (17e) states.

## Consequences

- One migration: an added nullable column. Old rows read as before.
- The widget input and DTO grow by `sort`; list rows by `createdAt`; slices
  and owners by `avatarUrl`.

## Alternatives considered

- **A fixed "oldest first" flag.** It answers one card in the design and
  none of the next ("due soonest", "highest priority"); the saved-view enum
  already names every order a list offers.
- **Use the view's sort only, and give inline cards none.** Then the
  design's own "Oldest open bugs" card would need a saved view made just for
  it.
