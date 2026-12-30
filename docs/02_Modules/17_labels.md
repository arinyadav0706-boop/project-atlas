# Module 17 — Labels

> Cross-cutting, org-wide tags applied to issues for grouping and filtering.
> Governance model and rationale: **ADR-0018**. Labels extend the Issues
> module conceptually but are documented and built as their own vertical slice
> (own repository/service/API/UI) for clarity and reuse.

## Overview

A **Label** is an org-scoped entity (`name`, `color`) that any member can
create and apply to issues. Many labels per issue (`IssueLabel` join). Labels
are the same across every project, so `frontend` means one thing org-wide and a
filter for it is reliable — the property free-text tags can't guarantee.

## Business Rules

- **BR-1 (create + apply)**: any org member may create a label and apply an
  existing label to an issue. *Applying* additionally requires MEMBER/LEAD on
  the issue's project (a VIEWER cannot change issues). Creation is deliberately
  frictionless (ADR-0018 §2).
- **BR-2 (manage)**: rename / recolor / soft-delete a label requires org
  **ADMIN** or **LEAD of at least one project**. Mutating a shared label
  changes it everywhere, so it is the guarded operation.
- **BR-3 (uniqueness)**: label names are unique per organization,
  **case-insensitive** (`Bug` == `bug`), enforced by a functional unique index
  over live rows. Reusing the name of a soft-deleted label is allowed.
- **BR-4 (validation)**: `name` 1–50 chars after trim; `color` a `#RRGGBB` hex.
  Validated server-side regardless of the client (Zod, one schema shared).
- **BR-5 (tenant scope, F-1)**: every read/write is scoped to the actor's
  organization; a label from another org is treated as absent (NotFound).
- **BR-6 (soft delete)**: deleting a label sets `deletedAt`; it drops out of
  lists, pickers, chips, and filters. `IssueLabel` rows are left intact as
  history (a future merge/cleanup tool reconciles — ADR-0018).
- **BR-7 (audit)**: create/rename/recolor/delete are recorded via
  `AuditLogService`.
- **BR-8 (settings list)**: a label's chip opens the issues that carry it —
  inside a project's settings that project's list
  (`/projects/{id}/issues?labelIds=<id>&group=none`), elsewhere the
  cross-project list (`/issues?labelIds=<id>`). Delete asks first ("It comes off
  every issue that has it, in every project"), since a label is org-wide. Every
  change refreshes the page so counts and pickers agree (2026-12-26, audit S-1, S-2, S-4).
- **BR-9 (pickers at scale — FILT-29, 2026-12-29)**: the label pickers (the
  issue page's and drawer's Labels menu, Create's Labels field) and the Board,
  Backlog and Issues Label filters read a **first page** of the organization's
  labels by name (50), with the chosen labels (a filter's) named after it.
  While that page holds every label, a picker filters it in place, exactly as
  before. When it was cut, the picker searches the server by name as you type
  (debounced, newest answer only, `%` and `_` literal — SEC-7) and shows "Type
  to find more" under a cut list; the Label filter menu, which had no search
  field, gains one above the list. A search always lists the label named
  exactly what was typed, so the pickers never offer to create a label that
  exists (BR-3). Enter acts only on a list that answers the words typed now
  (ADR-0101 §2); a label picked from a search stays named on its chip. The
  automation rule builder's "Has label" condition picks the same way
  (FILT-32, 2026-12-30): its "Add a label" menu reads the first page, with a
  "Find a label" field once it was cut, and the rule list and builder name a
  rule's labels from a by-id read of the labels the project's rules use
  (31_automations).
- **BR-10 (the Settings table pages on the server — FILT-32, 2026-12-30)**:
  Project Settings → Labels is a management table, so it stays a list of
  every label rather than a picker, but it reads one page at a time, as Admin
  → Users and Admin → Teams do: `?q=&page=&pageSize=` in the URL (10 per page
  by default; 10/25/50), "Showing 1–10 of N" from a count, and "Filter
  labels…" searches the server by name (debounced, `%` and `_` literal —
  SEC-7). A label added or renamed here stays on the page it was made on
  until the page or the search changes, so it never disappears into another
  page while you look at it. The settings nav's label count is a count query.

## Data

`labels` (existing): `id`, `organizationId`, `name`, `color`, audit,
`deletedAt`. `issue_labels` (existing join): `(issueId, labelId)`.
Migration `20260723..._labels_components` swaps the case-sensitive
`@@unique([organizationId, name])` for a case-insensitive functional unique
index over live rows.

## API

- `GET /api/labels?q=&take=&ids=` — a page of the org's live labels by name
  (for pickers + filters, BR-9): `{ items, hasMore, canCreate, canManage }`.
- `POST /api/labels` — create `{ name, color }` (BR-1).
- `PATCH /api/labels/{id}` — rename/recolor (BR-2).
- `DELETE /api/labels/{id}` — soft delete (BR-2).
- `PUT /api/issues/{issueId}/labels` — set the issue's labels to `{ labelIds }`
  (idempotent replace; MEMBER/LEAD). Chosen over per-label add/remove so the
  editor saves the whole set atomically.

## UI

- **Label picker** on the issue detail: current labels as removable chips + an
  "add label" combobox with autocomplete (steers toward existing labels) and
  inline create.
- **Chips** on issue detail, issue-list rows, board cards, backlog rows.
- **Filter** control (multi-select) in the Board and Backlog filter bars — the
  query side is already plumbed (`BoardFilter.labelIds`).
- **Management** in Project Settings → Labels (`/projects/{id}/settings/labels`,
  Stitch 22d, ADR-0078): a colour button, "New label name" and Add label for
  anyone (BR-1); "Filter labels…" above 5 (searched on the server, BR-10); a
  page of chips with "Showing 1–10 of N" under it (BR-10) (the colour at 12%,
  its dot, the name) with edit/delete gated by BR-2. Editing is inline: the name
  plus six swatches and a custom-colour picker, ✓ / ✕. (Moves to Admin when that
  module lands.)

## Acceptance Criteria

- A member creates `payments`; it appears in the picker and can be applied.
- Creating `Payments` when `payments` exists is rejected (BR-3) and the picker
  offers the existing one.
- A VIEWER sees chips/filters but no add/remove or management controls.
- A non-LEAD member cannot rename or delete a label (403).
- Filtering the board by a label shows only issues carrying it.
- Given an organization with more than 50 labels, when a label picker or the
  Label filter opens, then it lists the first 50 by name with "Type to find
  more", and typing a later label's name finds it; given a filter already set
  to that label, then its chip names it. Given fewer labels, then the pickers
  look and behave as before (BR-9).
- Given more than 10 labels, Settings → Labels shows the first 10 by name and
  "Showing 1–10 of N"; the next page and "Filter labels…" read the server; a
  label just added shows on the page it was added from (BR-10).
- Given more than 50 labels, the automation builder's "Add a label" menu finds
  a later label by typing, and a saved rule's sentence names it (BR-9).

## Validation

`LabelListQuery` (`GET /api/labels`, BR-9): `q` (optional, trimmed, at most
50 characters, no NUL), `take` (1–100, default 50), `ids` (optional,
comma-separated, at most 50, duplicates ignored); anything else is a 422.
`LabelTableQuery` (the Settings page's URL, BR-10): `q` (as above), `page`
(≥ 1, past the last reads the last), `pageSize` (10, 25 or 50); a value that
fails reads the default rather than an error page.

## Future Scope (deferred — ADR-0018, backlog)

Creation-lockdown toggle (Phase 2), label merge, usage counts, label
groups/scoping, per-project label sets, label analytics in Reports.
