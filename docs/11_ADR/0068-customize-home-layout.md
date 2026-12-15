# ADR-0068: Customize Home — a saved layout per person

**Status:** Proposed (2026-12-16). Built locally behind this ADR; the storage shape and the row model below wait for a founder's yes before anything is pushed.
**Date:** 2026-12-16
**Deciders:** Founders (customize Home is one of the approved database changes, `docs/05_UI/08_Implementation_Plan.md` §8 #3); the shape below is proposed by the build

## Context

Stitch 02 has a **Customize** button on Home and nothing behind it: no screen
shows what it opens. The plan (module 9b) asks for "show, hide and reorder
panels, with a reset", built after Home so the default layout is settled, and
says a saved layout must never reveal a team panel to someone who may not see
it (02_home BR-22).

Home (ADR-0067) is a grid of **rows**, most of them a wide panel beside a
narrow one: burn-up | My week, My work | attention, Projects | Upcoming,
Recent activity | approvals. The Summary cards are a row of their own, and
the donut shares its row with the team panels. Moving single panels freely
would break those pairs into holes, or let a narrow panel land in a wide slot
it was never designed for.

## Decision

### 1. People reorder rows and hide panels

- The **unit of order is the row**: `summary`, `sprint`, `work`, `team`,
  `projects`, `activity`. The header (greeting, period switch, Customize) is
  not part of the layout.
- The **unit of visibility is the panel**: `summary`, `burnUp`, `myWeek`,
  `myWork`, `attention`, `statusMix`, `completedByAssignee`,
  `teamTimesheets`, `projects`, `upcoming`, `activity`, `approvals`.
- When one panel of a pair is hidden, the other takes the whole row (the
  rule Home already follows when a team panel or approvals is absent). A row
  with every panel hidden disappears.
- Reordering is with **Move up / Move down** buttons, not drag and drop:
  keyboard and screen-reader users get the same control, and there are six
  rows. Drag can come later (backlog HOME-15).

### 2. A layout never widens what the server builds

The layout is a preference applied **after** the BR-22 check, never before
it. A hidden panel is not computed at all; a team panel listed as visible is
still built only for the people BR-22 allows. The Customize dialog lists only
the panels the viewer can have.

### 3. Storage: one row per person, a small JSON document

New table `home_layouts`:

| Column | Type | Notes |
|---|---|---|
| `id` | `String` cuid | |
| `userId` | `String` unique, FK `users` | one layout per person |
| `layout` | `Json` | `{ "rows": RowId[], "hidden": PanelId[] }` |
| `createdAt`, `updatedAt`, `createdBy`, `updatedBy`, `deletedAt` | | audit fields (CLAUDE.md rule 9) |

- **Read is forgiving, write is strict.** On read, unknown ids are dropped and
  rows missing from `rows` are put back in their default place, so adding or
  retiring a panel later needs no data migration. On write, Zod requires
  `rows` to be exactly the six row ids, each once, and `hidden` to be known
  panel ids without repeats.
- **Reset is a soft delete** (`deletedAt` set). Reading a deleted row gives
  the default; saving again clears `deletedAt`. No hard delete.
- No version column: one person edits their own layout, and the last save
  winning is the expected result.
- Not written to `audit_logs`: it is a personal display preference with no
  effect on anyone else's data.

Why a table and not a `User` column: `users` holds identity and access, read
on every request by the session; a display preference does not belong in that
read. Why JSON and not a row per panel: the layout is always read and written
whole, it has no query that filters inside it, and twelve rows per person
would buy nothing.

### 4. API

- `GET /api/home/layout` → `{ rows, hidden, customized }` (the default when
  none is saved; `customized` is false then).
- `PUT /api/home/layout` with `{ rows, hidden }` → the saved layout.
- `DELETE /api/home/layout` → 204, back to the default.

All three act on the signed-in person only; there is no way to read or write
someone else's layout.

## Consequences

- Home reads one more small row per request (by unique `userId`).
- New panels appear for everyone by default, in their default row, until
  someone hides them.
- The row model means nobody can put Upcoming next to My work. If people ask
  for that, it is a new ADR with its own grid rules, not a flag on this one.

## Alternatives considered

- **Free placement of single panels**: rejected, it breaks the paired rows
  into holes or squeezes wide panels into narrow slots (see Context).
- **Local storage in the browser**: rejected, the layout would not follow a
  person between machines, and the server could not skip hidden panels.
- **A column on `users`**: rejected, see §3.
